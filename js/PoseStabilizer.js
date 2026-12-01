/* global THREE */
// Extra pose smoothing applied AFTER the WebAR.rocks helper computed each foot pose, BEFORE rendering.
// Does not touch the library. One instance handles all feet. Enabled with ?stable (see config.js).
//
// What it does, per foot:
//  1. Depth lock    - the distance camera->shoe is smoothed much harder than its 2D position.
//                     PnP depth is the noisiest value and causes the "shoe breathing" (growing/shrinking).
//  2. Dead-zone     - tiny moves/rotations (sensor noise while the foot is still) are held completely.
//  3. Adaptive lerp - bigger real moves follow quickly, so there is no lag when the foot moves.
//  4. Glitch reject - a single-frame jump far bigger than normal (pose flip) is ignored for a few frames.
//  5. Coasting      - when a fast move makes the library miss the foot, the shoe keeps the foot's last
//                     screen motion (slowing down) during the grace period instead of freezing behind.
// All rates are time based, so it behaves the same at 5 FPS or 30 FPS.

export class PoseStabilizer {
  constructor(settings) {
    this.s = settings;
    this.feet = [];
    this._pos = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._scale = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._prevDir = new THREE.Vector3();
    this._v = new THREE.Vector3();
  }

  // trackersParent: helper's per-foot Object3D (matrixAutoUpdate = false). states: detect states.
  apply(now, states, trackersParent) {
    for (let i = 0; i < trackersParent.length; ++i) {
      const parent = trackersParent[i];
      const st = states[i];
      const foot = this.feet[i] || (this.feet[i] = makeFoot());

      if (!parent.visible) { foot.ready = false; continue; }
      if (!st || !st.isDetected) {          // grace period: coast along the last motion
        if (foot.ready) this._coast(foot, parent, now);
        continue;
      }

      parent.matrix.decompose(this._pos, this._quat, this._scale);
      const dist = this._pos.length();
      if (!isFinite(dist) || dist === 0) continue;
      this._dir.copy(this._pos).divideScalar(dist);

      if (!foot.ready) {                    // first frame after (re)detection: take it as is
        foot.dir.copy(this._dir); foot.dist = dist; foot.quat.copy(this._quat);
        foot.ready = true; foot.lastT = now; foot.rejects = 0; foot.vel.set(0, 0, 0);
        this._write(foot, parent);
        continue;
      }

      const dt = Math.min(0.25, Math.max(0.001, (now - foot.lastT) / 1000));
      foot.lastT = now;

      // --- measure the change ---
      const dAngle = this._quat.angleTo(foot.quat);                 // radians
      const dDirAngle = this._dir.angleTo(foot.dir);                // radians (2D position on screen)
      const dDistRel = Math.abs(dist - foot.dist) / foot.dist;      // relative depth change

      // --- 4. glitch reject (pose flip): huge rotation jump while the foot barely moved on screen ---
      if (dAngle > this.s.flipAngleRad && dDirAngle < this.s.flipMaxScreenMoveRad && foot.rejects < this.s.maxRejectFrames) {
        foot.rejects++;
        parent.matrix.copy(foot.out);
        continue;
      }
      foot.rejects = 0;

      // --- 2 + 3. dead-zone + adaptive follow speed ---
      const kDir = followFactor(dDirAngle, this.s.posDeadZoneRad, this.s.posFullSpeedRad, this.s.posSpeed, dt);
      const kRot = followFactor(dAngle, this.s.rotDeadZoneRad, this.s.rotFullSpeedRad, this.s.rotSpeed, dt);
      // --- 1. depth lock: much slower, its own dead-zone ---
      const kDist = followFactor(dDistRel, this.s.depthDeadZone, this.s.depthFullSpeed, this.s.depthSpeed, dt);

      this._prevDir.copy(foot.dir);
      foot.dir.lerp(this._dir, kDir).normalize();
      // screen-motion velocity (per second), lightly smoothed, used for coasting
      this._v.subVectors(foot.dir, this._prevDir).divideScalar(dt);
      foot.vel.lerp(this._v, 0.5);
      foot.dist += (dist - foot.dist) * kDist;
      foot.quat.slerp(this._quat, kRot);
      this._write(foot, parent);
    }
  }

  _coast(foot, parent, now) {
    const dt = Math.min(0.25, Math.max(0.001, (now - foot.lastT) / 1000));
    foot.lastT = now;
    foot.dir.addScaledVector(foot.vel, dt).normalize();
    foot.vel.multiplyScalar(Math.exp(-this.s.coastDamping * dt));
    this._write(foot, parent);
  }

  reset() { this.feet.forEach((f) => { f.ready = false; }); }

  _write(foot, parent) {
    this._pos.copy(foot.dir).multiplyScalar(foot.dist);
    foot.out.compose(this._pos, foot.quat, this._scale.set(1, 1, 1));
    parent.matrix.copy(foot.out);
  }
}

function makeFoot() {
  return {
    ready: false, lastT: 0, rejects: 0,
    dir: new THREE.Vector3(), vel: new THREE.Vector3(), dist: 1, quat: new THREE.Quaternion(), out: new THREE.Matrix4()
  };
}

// 0 inside the dead-zone, then ramps to `speed` (per second, exponential) when the change reaches fullAt.
function followFactor(change, deadZone, fullAt, speed, dt) {
  if (change <= deadZone) return 0;
  const t = Math.min(1, (change - deadZone) / Math.max(1e-6, fullAt - deadZone));
  const rate = speed * (0.15 + 0.85 * t);   // slow creep for small changes, fast for big ones
  return 1 - Math.exp(-rate * dt);
}
