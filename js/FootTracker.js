/* global HandTrackerThreeHelper, WEBARROCKSHAND */
// Thin wrapper around WebAR.rocks HandTrackerThreeHelper configured for FEET.
// Single responsibility: camera + tracking + placing objects on the feet.
// Exposes: init(), setShoe(object3D), onFrame(cb), resize(), pause(bool).

export class FootTracker {
  constructor({ videoCanvas, arCanvas, config }) {
    this.videoCanvas = videoCanvas;
    this.arCanvas = arCanvas;
    this.cfg = config;
    this.three = null;
    this._frameCbs = [];
    this._lastSeen = [];
    this.feetVisible = 0;
  }

  init() {
    this._sizeCanvases();
    const cfg = this.cfg;

    return HandTrackerThreeHelper.init({
      // 9 pose keypoints learned by NN_FOOT_* (order matters for the PnP solve)
      poseLandmarksLabels: [
        'ankleBack', 'ankleOut', 'ankleIn', 'ankleFront',
        'heelBackOut', 'heelBackIn',
        'pinkyToeBaseTop', 'middleToeBaseTop', 'bigToeBaseTop'
      ],
      enableFlipObject: true,   // right shoe model is mirrored automatically for the left foot
      cameraZoom: 1,
      freeZRot: false,
      threshold: cfg.threshold,
      scanSettings: {
        // values tuned by WebAR.rocks for feet - keep them
        multiDetectionSearchSlotsRate: 0.5,
        multiDetectionMaxOverlap: 0.3,
        multiDetectionOverlapScaleXY: [0.5, 1],
        multiDetectionEqualizeSearchSlotScale: true,
        multiDetectionForceSearchOnOtherSide: true,
        multiDetectionForceChirality: 1,
        disableIsRightHandNNEval: true,
        overlapFactors: [1.0, 1.0, 1.0],
        translationScalingFactors: [0.3, 0.3, 1],
        nScaleLevels: 2,
        scale0Factor: 0.5
      },
      videoSettings: cfg.video,
      VTOCanvas: this.arCanvas,
      handTrackerCanvas: this.videoCanvas,
      debugDisplayLandmarks: cfg.debug,
      NNsPaths: [cfg.neuralNetPath],
      maxHandsDetected: cfg.maxFeet,
      stabilizationSettings: {
        NNSwitchMask: { isRightHand: false, isFlipped: false }
      },
      landmarksStabilizerSpec: cfg.stabilizer,
      hideTrackerIfDetectionLost: false, // we hide ourselves after a grace period (no flicker)
      callbackTrack: (states) => this._onTrack(states)
    }).then((three) => {
      this.three = three;
      this.videoCanvas.style.zIndex = 1; // iOS 15 Safari layering fix from the original demo
      this._lastSeen = new Array(cfg.maxFeet).fill(0);
      three.trackersParent.forEach((t) => { t.visible = false; });
      return three;
    });
  }

  _onTrack(statesArg) {
    const states = Array.isArray(statesArg) ? statesArg : [statesArg];
    const now = performance.now();
    let visible = 0;
    states.forEach((st, i) => {
      const parent = this.three && this.three.trackersParent[i];
      if (!parent) return;
      if (st.isDetected) {
        this._lastSeen[i] = now;
      } else if (parent.visible && now - this._lastSeen[i] > this.cfg.lostGraceMs) {
        parent.visible = false;
      }
      if (parent.visible) visible++;
    });
    this.feetVisible = visible;
    this._frameCbs.forEach((cb) => cb(now, states));
  }

  onFrame(cb) { this._frameCbs.push(cb); }

  // Replace the current shoe (keeps the leg occluder).
  setShoe(object3D) {
    HandTrackerThreeHelper.clear_threeObjects(false);
    if (object3D) HandTrackerThreeHelper.add_threeObject(object3D);
  }

  addOccluder(mesh) {
    HandTrackerThreeHelper.add_threeOccluder(mesh);
  }

  resize() {
    if (!this.three) return;
    const { w, h } = this._canvasSize();
    HandTrackerThreeHelper.resize(w, h);
  }

  pause(isPaused) {
    if (window.WEBARROCKSHAND) WEBARROCKSHAND.toggle_pause(isPaused);
  }

  _canvasSize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.cfg.maxPixelRatio);
    return {
      w: Math.round(window.innerWidth * dpr),
      h: Math.round(window.innerHeight * dpr)
    };
  }

  _sizeCanvases() {
    const { w, h } = this._canvasSize();
    [this.videoCanvas, this.arCanvas].forEach((c) => { c.width = w; c.height = h; });
  }
}
