// Global settings for the try-on. Tweak here, not inside the modules.
const params = new URLSearchParams(window.location.search);

export const CONFIG = {
  // --- Tracking (WebAR.rocks.hand foot neural net) ---
  neuralNetPath: 'neuralNets/NN_FOOT_31.json', // 31 is the best foot NN shipped with the lib
  threshold: 0.9,          // detection sensitivity 0..1 (lower = detects easier, more false positives)
  maxFeet: 2,              // track both feet
  lostGraceMs: 220,        // keep the shoe visible this long after a missed detection (kills flicker)

  // Landmarks stabilizer (One-Euro). Lower beta = smoother but laggier.
  stabilizer: { minCutOff: 0.001, beta: 5 },

  // --- Camera ---
  video: {
    facingMode: 'environment',
    idealWidth: 1280, idealHeight: 720,
    minWidth: 480, maxWidth: 1920,
    minHeight: 480, maxHeight: 1920
  },
  maxPixelRatio: 2,        // render resolution cap (1.5 if you need more FPS on low-end phones)

  // --- Rendering ---
  occluderPath: 'models/occluder/occluder.glb',
  catalogPath: 'models/shoes.json',
  toneMappingExposure: 1.0,
  contactShadow: true,
  shadowOpacity: 0.55,
  lightEstimation: true,   // adapt exposure + ambient tint to the camera image
  lightEstimationIntervalMs: 400,

  // --- Debug ---
  debug: params.has('debug'),          // ?debug  -> calibration panel + landmarks
  startShoeId: params.get('shoe')      // ?shoe=<id> -> open a given shoe first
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
