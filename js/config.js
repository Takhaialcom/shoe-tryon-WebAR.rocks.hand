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

// Foot network. Default = NN_FOOT_31 (the first, most stable version). ?nn=29 = lighter/faster but weaker detection.
const NEURAL_NET_PATH = params.get('nn') === '29' ? 'neuralNets/NN_FOOT_29.json' : 'neuralNets/NN_FOOT_31.json';

export const CONFIG = {
  // --- Tracking (WebAR.rocks.hand foot neural net) ---
  neuralNetPath: NEURAL_NET_PATH,
  threshold: 0.9,         // detection sensitivity 0..1 (lower = detects easier, more false positives)
  maxFeet: params.get('feet') === '1' ? 1 : 2, // ?feet=1 -> track one foot only: ~2x faster             // up to 2 feet; ONE foot is enough for the try-on to work. 1 = faster
  lostGraceMs: 220,        // keep the shoe visible this long after a missed detection (kills flicker)
  detectionRange: DETECTION_RANGES[params.get('range')] || DETECTION_RANGES.close, // ?range=close|normal|any
  // Network runs per frame. 0 = library adaptive (2..8, never below 2). With ?feet=1 we use 1: one run per frame
  // for the single foot -> ~2x FPS. ?detects=N to force a value.
  detectsPerLoop: parseInt(params.get('detects'), 10) || (params.get('feet') === '1' ? 1 : 0),
  freeZRot: params.has('anyangle'), // ?anyangle: also detect feet rotated in the image (slower search)
  poseFilter: params.has('posefilter'),        // WebAR.rocks PoseFlipFilter: stops 3D pose flips / shaking when the foot is still
  cameraFov: 33,           // helper's camera FoV for the smaller video side (degrees). Tune if shoes look too big/small

  // Landmarks stabilizer (One-Euro). Lower beta = smoother but laggier.
  stabilizer: { minCutOff: 0.001, beta: 5 },

  // --- Extra pose smoothing after the library (PoseStabilizer.js). ?stable to enable ---
  stable: params.has('stable'),
  lostGraceFrames: 2.5,    // with ?stable: grace is at least this many tracking frames (500 ms at 5 FPS)
  stableSettings: {
    posDeadZoneRad: 0.0012,  posFullSpeedRad: 0.015, posSpeed: 22,  // screen position: ~1 px dead-zone
    rotDeadZoneRad: 0.02,    rotFullSpeedRad: 0.2,   rotSpeed: 16,  // rotation: ~1.2 deg dead-zone
    depthDeadZone: 0.015,    depthFullSpeed: 0.15,   depthSpeed: 4, // distance: 1.5% dead-zone, slow
    flipAngleRad: 0.9,       flipMaxScreenMoveRad: 0.03, maxRejectFrames: 3, // pose-flip rejection
    coastDamping: 5          // after a miss, the shoe keeps the foot's last motion, slowing down at this rate (1/s)
  },

  // --- Camera ---
  // Default: the WebAR.rocks library opens the camera itself (proven: handles portrait + picks the main lens).
  // ?owncam -> our CameraSource instead (frame-rate cap, cheaper light sampling) - may zoom on some phones.
  ownCamera: params.has('owncam'),
  libraryVideo: {
    facingMode: 'environment',
    // same as the first version; ?video=sd -> 960x540 (less to upload to the GPU each frame)
    idealWidth: params.get('video') === 'sd' ? 960 : 1280,
    idealHeight: params.get('video') === 'sd' ? 540 : 720,
    minWidth: 480, maxWidth: 1920,
    minHeight: 480, maxHeight: 1920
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
  lightEstimation: !params.has('nolight'), // adapt exposure + tint to the camera (?nolight = off)
  lightEstimationIntervalMs: 1500,   // read-back of the camera image is not free - keep it rare

  // --- Performance governor ---
  targetFps: 24,                     // below this for a few seconds -> lower resolution, then drop light estimation

  // --- Debug ---
  debug: params.has('debug'),          // ?debug  -> calibration panel + landmarks + stats
  showStats: params.has('debug') || params.has('stats'), // ?stats -> FPS / video / canvas overlay only
  startShoeId: params.get('shoe'),     // ?shoe=<id> -> open a given shoe first
  isLowEnd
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
