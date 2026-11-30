/* global THREE */
// Loads a shoe GLB and returns a Group already placed in the tracker foot frame.
// Single responsibility: model -> fitted Object3D. Knows nothing about tracking or UI.
import { FOOT_FRAME } from './config.js';

const AXES = {
  '+x': [1, 0, 0], '-x': [-1, 0, 0],
  '+y': [0, 1, 0], '-y': [0, -1, 0],
  '+z': [0, 0, 1], '-z': [0, 0, -1]
};

export class ShoeLoader {
  constructor({ shadow = true, shadowOpacity = 0.55 } = {}) {
    this.loader = new THREE.GLTFLoader();
    this.cache = new Map();      // url -> Promise<THREE.Object3D (raw scene)>
    this.shadow = shadow;
    this.shadowOpacity = shadowOpacity;
    this.shadowTexture = shadow ? makeShadowTexture() : null;
  }

  // Raw download, cached so switching back to a shoe is instant.
  loadRaw(url) {
    if (!this.cache.has(url)) {
      this.cache.set(url, new Promise((resolve, reject) => {
        this.loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
      }));
    }
    return this.cache.get(url);
  }

  // Build a ready-to-track object from a catalog entry.
  async build(entry) {
    const raw = await this.loadRaw(entry.model);
    const model = raw.clone(true);

    prepareMaterials(model, entry);

    // 1) orient + mirror into the foot frame (baked, so the tracker's own L/R mirroring stays correct)
    const fitted = new THREE.Group();
    fitted.add(model);
    if (entry.autoFit) {
      orientToFootFrame(model, entry.autoFit.forward || '+z', entry.autoFit.up || '+y');
    }
    if (entry.side === 'left') {
      bakeMirrorX(fitted);
    }
    if (entry.autoFit) {
      fitBoundingBox(fitted);
    }

    // 2) soft contact shadow under the sole (computed before the manual transform,
    //    so it inherits it and always stays under the shoe)
    const pivot = new THREE.Group();
    pivot.name = 'shoePivot:' + entry.id;
    pivot.add(fitted);
    if (this.shadow) {
      pivot.add(this.makeContactShadow(fitted));
    }

    // 3) manual fine-tuning from the catalog (what the calibration panel edits)
    applyManualTransform(pivot, entry);

    pivot.traverse((o) => { o.frustumCulled = false; });
    return pivot;
  }

  makeContactShadow(fitted) {
    fitted.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(fitted);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const mat = new THREE.MeshBasicMaterial({
      map: this.shadowTexture,
      color: 0x000000,
      transparent: true,
      opacity: this.shadowOpacity,
      depthWrite: false,
      toneMapped: false
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); // XY plane = floor (Z up)
    mesh.name = 'contactShadow';
    mesh.scale.set(size.x * 1.35, size.y * 1.12, 1);
    mesh.position.set(center.x, center.y, box.min.z + 0.004);
    mesh.renderOrder = 1;
    return mesh;
  }
}

// ---------- helpers ----------

function prepareMaterials(root, entry) {
  // bakedLighting: the GLB carries its lighting in the emissive texture (like the
  // WebAR.rocks converse model) -> kill the PBR part so only the bake shows.
  const baked = !!entry.bakedLighting;
  const envIntensity = baked ? 0 : (entry.envIntensity ?? 1.0);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if ('envMapIntensity' in m) m.envMapIntensity = envIntensity;
      if (baked && m.color) m.color.setScalar(0);
      if (m.map) m.map.anisotropy = 4;
      // Transparent shoe parts (mesh, laces) look wrong with depthWrite off against the occluder
      if (m.transparent && m.opacity === 1) m.transparent = false;
      m.needsUpdate = true;
    });
  });
}

// Rotate so the model's forward -> +Y and up -> +Z.
function orientToFootFrame(model, forwardKey, upKey) {
  const f = new THREE.Vector3().fromArray(AXES[forwardKey.toLowerCase()]);
  const u = new THREE.Vector3().fromArray(AXES[upKey.toLowerCase()]);
  if (!f || !u || Math.abs(f.dot(u)) > 0.01) {
    console.warn('ShoeLoader: invalid autoFit axes', forwardKey, upKey);
    return;
  }
  const r = new THREE.Vector3().crossVectors(f, u); // right-hand side in model space
  // basis that maps model (r,f,u) -> frame (X,Y,Z)
  const m = new THREE.Matrix4().makeBasis(r, f, u).invert();
  model.applyMatrix4(m);
}

// Scale + translate the whole group so its bounding box matches the foot frame targets.
function fitBoundingBox(group) {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  if (size.y <= 0) return;
  const s = FOOT_FRAME.length / size.y;
  const inner = group.children[0];
  inner.scale.multiplyScalar(s);
  inner.position.multiplyScalar(s);
  group.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(group);
  inner.position.x += FOOT_FRAME.centerX - (b2.min.x + b2.max.x) / 2;
  inner.position.y += FOOT_FRAME.heelY - b2.min.y;
  inner.position.z += FOOT_FRAME.soleZ - b2.min.z;
}

function applyManualTransform(pivot, entry) {
  const s = entry.scale ?? 1;
  const off = entry.offset || [0, 0, 0];
  const rot = entry.rotation || [0, 0, 0]; // degrees, around foot-frame X (pitch), Y (roll), Z (yaw)
  pivot.scale.setScalar(s);
  pivot.position.fromArray(off);
  pivot.rotation.set(
    THREE.MathUtils.degToRad(rot[0]),
    THREE.MathUtils.degToRad(rot[1]),
    THREE.MathUtils.degToRad(rot[2])
  );
}

// Mirror geometry along X (left shoe -> right shoe) without negative scales.
function bakeMirrorX(root) {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const S = new THREE.Matrix4().makeScale(-1, 1, 1);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const M = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld);
    const K = new THREE.Matrix4().copy(M).invert().multiply(S).multiply(M);
    o.geometry = o.geometry.clone();
    o.geometry.applyMatrix4(K);
    flipWinding(o.geometry);
  });
}

function flipWinding(geom) {
  if (geom.index) {
    const a = geom.index.array;
    for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 2]; a[i + 2] = t; }
    geom.index.needsUpdate = true;
  } else {
    Object.values(geom.attributes).forEach((attr) => {
      const n = attr.itemSize, arr = attr.array;
      for (let i = 0; i < attr.count; i += 3) {
        for (let k = 0; k < n; ++k) {
          const t = arr[i * n + k]; arr[i * n + k] = arr[(i + 2) * n + k]; arr[(i + 2) * n + k] = t;
        }
      }
      attr.needsUpdate = true;
    });
  }
}

function makeShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}
