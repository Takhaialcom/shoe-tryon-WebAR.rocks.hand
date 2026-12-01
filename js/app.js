/* global THREE */
// Orchestrator: wires the independent modules together. No tracking/render logic lives here.
import { CONFIG } from './config.js';
import { FootTracker } from './FootTracker.js';
import { ShoeLoader } from './ShoeLoader.js';
import { Lighting } from './Lighting.js';
import { FrameSampler } from './FrameSampler.js';
import { CatalogUI } from './CatalogUI.js';
import { CalibrationPanel } from './CalibrationPanel.js';
import { ThumbnailRenderer } from './ThumbnailRenderer.js';
import { CameraSource } from './CameraSource.js';
import { preloadNeuralNet } from './NeuralNetPreloader.js';
import { PerformanceGovernor } from './PerformanceGovernor.js';
import { PoseStabilizer } from './PoseStabilizer.js';

const $ = (id) => document.getElementById(id);

const state = {
  shoes: [],
  currentId: null,
  switchToken: 0
};

async function main() {
  if (!window.isSecureContext) {
    return fail('Camera needs HTTPS', 'Open this page over https:// (or http://localhost while developing).');
  }

  // start the big download right away, in parallel with the camera prompt
  const nnPromise = preloadNeuralNet(CONFIG.neuralNetPath);
  nnPromise.catch(() => {});

  const videoCanvas = $('videoCanvas');
  const arCanvas = $('arCanvas');

  // 1) catalog
  let catalog;
  try {
    catalog = await fetch(CONFIG.catalogPath, { cache: 'no-cache' }).then((r) => r.json());
  } catch (e) {
    return fail('Catalog not found', `Could not load ${CONFIG.catalogPath}.`);
  }
  state.shoes = catalog.shoes || [];
  if (!state.shoes.length) return fail('No shoes', 'Add at least one entry to models/shoes.json.');

  // 2) camera (only if we own it - by default the library opens it), then tracker
  setLoading('Starting camera…');
  const camera = CONFIG.ownCamera ? new CameraSource(CONFIG.camera) : null;
  let video = null;
  if (camera) {
    try {
      video = await camera.start();
    } catch (err) {
      return fail('Camera unavailable', CameraSource.explain(err));
    }
  }

  setLoading('Loading foot tracking…');
  let nn;
  try {
    nn = await nnPromise;
  } catch (err) {
    return fail('Download failed', 'Could not load the foot tracking model. Check your connection.');
  }

  const tracker = new FootTracker({ videoCanvas, arCanvas, config: CONFIG });
  let three;
  try {
    three = await tracker.init(video, nn);
  } catch (err) {
    return fail(String(err).includes('WEBCAM') ? 'Camera unavailable' : 'Could not start', CameraSource.explain(err));
  }
  nn = null; // let the parsed JSON be garbage collected

  // 3) rendering look
  const lighting = new Lighting(three.renderer, three.scene, { exposure: CONFIG.toneMappingExposure });
  const sampler = new FrameSampler(videoCanvas, video);
  const shoeLoader = new ShoeLoader({ shadow: CONFIG.contactShadow, shadowOpacity: CONFIG.shadowOpacity });
  const thumbs = new ThumbnailRenderer();

  // leg/ankle occluder: hides the parts of the shoe that are behind the leg
  setLoading('Loading 3D models…');
  try {
    const occ = await shoeLoader.loadRaw(CONFIG.occluderPath);
    const occluderMesh = occ.children[0].clone();
    // same transform as the reference shoe calibration (scale 0.95, y -0.02)
    occluderMesh.scale.multiplyScalar(0.95);
    occluderMesh.position.add(new THREE.Vector3(0, -0.02, 0));
    tracker.addOccluder(occluderMesh);
  } catch (e) {
    console.warn('Occluder failed to load - shoes will render over the leg', e);
  }

  if (CONFIG.debug) window.__tryon = { three, tracker, shoeLoader, lighting }; // console access

  // quality steps the governor may apply, in order, if FPS stays low
  let lightEstimationOn = CONFIG.lightEstimation;
  const fpsEl = CONFIG.showStats ? $('fps') : null;
  const governor = new PerformanceGovernor({
    targetFps: CONFIG.targetFps,
    steps: [
      () => { lightEstimationOn = false; console.info('[perf] light estimation off'); },
      () => { if (tracker.pixelRatio > CONFIG.minPixelRatio) tracker.setPixelRatio(CONFIG.minPixelRatio); }
    ],
    onFps: fpsEl ? (fps) => {
      const st = tracker.getStats();
      fpsEl.textContent = `${fps.toFixed(0)} fps · NN ${CONFIG.neuralNetPath.match(/\d+/)[0]} · video ${st.video} · canvas ${st.canvas}` +
        ` · feet ${tracker.feetVisible}/${CONFIG.maxFeet}${CONFIG.stable ? ' · STABLE' : ''}`;
    } : null
  });

  // optional extra smoothing between the library pose and the render (?stable)
  const poseStabilizer = CONFIG.stable ? new PoseStabilizer(CONFIG.stableSettings) : null;

  // 4) per-frame work
  const hint = $('hint');
  let hintShown = true;
  tracker.onFrame((now, states) => {
    if (poseStabilizer) poseStabilizer.apply(now, states, three.trackersParent);
    governor.tick(now);
    sampler.onFrame();
    if (lightEstimationOn) {
      const avg = sampler.sampleAverage(now, CONFIG.lightEstimationIntervalMs);
      if (avg) lighting.setCameraEstimate(avg[0], avg[1], avg[2]);
      lighting.update();
    }
    const showHint = tracker.feetVisible === 0;
    if (showHint !== hintShown) {
      hintShown = showHint;
      hint.classList.toggle('hidden', !showHint);
    }
  });

  // 5) catalog UI + shoe switching
  const calib = CONFIG.debug ? new CalibrationPanel(document.body, (edited) => applyShoe(edited, true)) : null;

  async function applyShoe(entry, fromCalibration = false) {
    const token = ++state.switchToken;
    state.currentId = entry.id;
    ui.setSelected(entry.id);
    ui.setLoading(entry.id, true);
    try {
      const obj = await shoeLoader.build(entry);
      if (token !== state.switchToken) return; // user already picked another shoe
      tracker.setShoe(obj);
      if (!entry.thumbnail && !fromCalibration) {
        const url = thumbs.render(obj);
        if (url) ui.setThumbnail(entry.id, url);
      }
      if (calib && !fromCalibration) calib.setEntry(entry);
      if (calib) calib.setStatus(`${entry.id}: ok`);
    } catch (e) {
      console.error(e);
      toast(`Could not load “${entry.name}”`);
    } finally {
      ui.setLoading(entry.id, false);
    }
  }

  const ui = new CatalogUI($('catalog'), state.shoes, (id) => {
    const entry = state.shoes.find((s) => s.id === id);
    if (entry && id !== state.currentId) applyShoe(entry);
  });

  const first = state.shoes.find((s) => s.id === CONFIG.startShoeId) || state.shoes[0];
  await applyShoe(first);
  hideLoading();

  // Warm the cache + thumbnails for the rest of the catalog in the background
  prefetchRest(shoeLoader, thumbs, ui, first.id).then(() => thumbs.dispose());

  // 6) capture
  $('captureBtn').addEventListener('click', async () => {
    flash();
    const blob = await sampler.requestCapture(arCanvas);
    if (blob) showPhoto(blob);
  });

  // 7) lifecycle: resize, background pause
  let resizeTimer = 0;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => tracker.resize(), 150);
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  document.addEventListener('visibilitychange', () => {
    tracker.pause(document.hidden);
    if (camera) camera.setEnabled(!document.hidden);
  });
}

async function prefetchRest(shoeLoader, thumbs, ui, skipId) {
  for (const entry of state.shoes) {
    if (entry.id === skipId) continue;
    await idle(); // don't parse/clone models in the middle of a busy tracking frame
    try {
      const obj = await shoeLoader.build(entry);
      if (!entry.thumbnail) {
        const url = thumbs.render(obj);
        if (url) ui.setThumbnail(entry.id, url);
      }
    } catch (e) { /* shown when the user taps it */ }
  }
}

function idle() {
  return new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 1500 }) : setTimeout(r, 300)));
}

// ---------- small UI helpers ----------

function setLoading(text) { $('loadingText').textContent = text; }

function hideLoading() {
  const el = $('loading');
  el.classList.add('fade');
  setTimeout(() => el.remove(), 600);
}

function fail(title, msg) {
  const el = $('loading');
  el.classList.add('error');
  el.innerHTML = `<div class="box"><h2>${title}</h2><p>${msg}</p><button onclick="location.reload()">Try again</button></div>`;
}

function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2500);
}

function flash() {
  const f = $('flash');
  f.classList.remove('go');
  void f.offsetWidth; // restart animation
  f.classList.add('go');
}

function showPhoto(blob) {
  const url = URL.createObjectURL(blob);
  const modal = $('photo');
  modal.querySelector('img').src = url;
  modal.classList.add('show');

  const file = new File([blob], 'shoe-tryon.jpg', { type: 'image/jpeg' });
  const shareBtn = $('shareBtn');
  shareBtn.hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
  shareBtn.onclick = () => navigator.share({ files: [file], title: 'My try-on' }).catch(() => {});
  $('saveBtn').onclick = () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = 'shoe-tryon.jpg';
    a.click();
  };
  $('closePhoto').onclick = () => {
    modal.classList.remove('show');
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };
}

window.addEventListener('load', main);
