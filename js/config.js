// Global settings for the try-on. Tweak here, not inside the modules.
const params = new URLSearchParams(window.location.search);

// Rough device class: phones/tablets with few cores or little RAM get the fast setup.
const isLowEnd = (navigator.hardwareConcurrency || 4) <= 6 || (navigator.deviceMemory || 4) <= 4;

// How far the feet can be from the camera.
// Detection window = scale0Factor .. 1.0 x the smaller video side, split into nScaleLevels steps.
// Smaller windows = feet can be further away, but the first detection takes a bit longer.
export const DETECTION_RANGES = {
  close:  { nScaleLevels: 2, scale0Factor: 0.5 },  // sitting / phone near the feet (original demo)
  normal: { nScaleLevels: 3, scale0Factor: 0.3 },  // phone at knee-waist height
  any:    { nScaleLevels: 4, scale0Factor: 0.2 }   // from sitting up to standing, phone at chest
};

export const NEURAL_NETS = {
  fast: 'neuralNets/NN_FOOT_29.json',    // 3.8 MB, half-width hidden layers -> faster on phones
  quality: 'neuralNets/NN_FOOT_31.json'  // 19.6 MB, best accuracy
};

// ?preset=demo -> exactly the original WebAR.rocks footVTO settings, as a baseline to compare against.
const isDemoPreset = params.get('preset') === 'demo';

function pickNN() {
  if (isDemoPreset) return NEURAL_NETS.quality;
  const p = params.get('nn');                       // ?nn=29 or ?nn=31 to A/B test
  if (p === '29') return NEURAL_NETS.fast;
  if (p === '31') return NEURAL_NETS.quality;
  return isLowEnd ? NEURAL_NETS.fast : NEURAL_NETS.quality;
}

export const CONFIG = {
  // --- Tracking (WebAR.rocks.hand foot neural net) ---
  neuralNetPath: pickNN(),
  threshold: isDemoPreset ? 0.9 : 0.88,         // detection sensitivity 0..1 (lower = detects easier, more false positives)
  maxFeet: 2,              // up to 2 feet; ONE foot is enough for the try-on to work. 1 = faster
  lostGraceMs: 250,        // keep the shoe visible this long after a missed detection (kills flicker)
  detectionRange: DETECTION_RANGES[params.get('range')] || (isDemoPreset ? DETECTION_RANGES.close : DETECTION_RANGES.any), // ?range=close|normal|any
  freeZRot: params.has('anyangle'), // ?anyangle: also detect feet rotated in the image (slower search)
  poseFilter: !isDemoPreset,        // WebAR.rocks PoseFlipFilter: stops 3D pose flips / shaking when the foot is still
  cameraFov: 33,           // helper's camera FoV for the smaller video side (degrees). Tune if shoes look too big/small

  // Landmarks stabilizer (One-Euro). Lower beta = smoother but laggier.
  stabilizer: { minCutOff: 0.001, beta: isDemoPreset ? 5 : 4 },

  // --- Camera ---
  // Default: the WebAR.rocks library opens the camera itself (proven: handles portrait + picks the main lens).
  // ?owncam -> our CameraSource instead (frame-rate cap, cheaper light sampling) - may zoom on some phones.
  ownCamera: params.has('owncam'),
  libraryVideo: {
    facingMode: 'environment',
    idealWidth: 800, idealHeight: 600,   // library defaults; 0.2 x 600 = 120 px window for far feet
    minWidth: 480, maxWidth: 1280,
    minHeight: 480, maxHeight: 1280
  },
  camera: {
    facingMode: 'environment',
    width: 960, height: 720,   // 0.2 x 720 = 144 px detection window >= NN input (128 px)
    frameRate: 30
  },
  // canvas resolution multiplier (both canvases share it). 1 = same as the original demo. ?dpr=1.5 to test
  pixelRatio: parseFloat(params.get('dpr')) || 1.0,
  minPixelRatio: 1.0,                // the performance governor may drop to this

  // --- Rendering ---
  occluderPath: 'models/occluder/occluder.glb',
  catalogPath: 'models/shoes.json',
  toneMappingExposure: 1.0,
  contactShadow: true,
  shadowOpacity: 0.55,
  lightEstimation: !isDemoPreset && !params.has('nolight'), // adapt exposure + tint to the camera (?nolight = off)
  lightEstimationIntervalMs: 1500,   // read-back of the camera image is not free - keep it rare

  // --- Performance governor ---
  targetFps: 24,                     // below this for a few seconds -> lower resolution, then drop light estimation

  // --- Debug ---
  debug: params.has('debug'),          // ?debug  -> calibration panel + landmarks + stats
  showStats: params.has('debug') || params.has('stats'), // ?stats -> FPS / video / canvas overlay only
  startShoeId: params.get('shoe'),     // ?shoe=<id> -> open a given shoe first
  isLowEnd,
  isDemoPreset
};

// Reference frame of the tracker (same as the WebAR.rocks converse demo):
// +Y = toe direction, +Z = up (sole -> ankle), X = lateral. Units are "tracker units".
// AutoFit maps any model's bounding box onto these targets.
export const FOOT_FRAME = {
  length: 1.437,     // heel -> toe length of a well-fitted shoe
  heelY: -0.605,     // Y of the back of the heel
  soleZ: -0.289,     // Z of the sole
  centerX: -0.014    // lateral centre
};
