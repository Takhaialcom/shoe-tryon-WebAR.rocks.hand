// Owns the camera stream and the <video> element.
// Why: we can cap the frame rate, sample light from the video cheaply (no WebGL read-back),
// and stop the camera when the page is hidden. The tracker just receives the <video>.

export class CameraSource {
  constructor(settings) {
    this.settings = settings;
    this.stream = null;
    this.video = document.createElement('video');
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('muted', '');
    this.video.muted = true;
    this.video.autoplay = true;
  }

  async start() {
    const s = this.settings;
    const portrait = window.innerHeight > window.innerWidth;
    // Most mobile browsers expect landscape numbers and rotate themselves; some want them swapped.
    const attempts = [
      { width: { ideal: s.width }, height: { ideal: s.height } },
      { width: { ideal: s.height }, height: { ideal: s.width } },
      {}
    ];
    if (portrait) attempts.unshift(attempts.splice(1, 1)[0]);

    let lastErr = null;
    for (const size of attempts) {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: Object.assign({
            facingMode: { ideal: s.facingMode },
            frameRate: { ideal: s.frameRate, max: s.frameRate }
          }, size)
        });
        break;
      } catch (err) {
        lastErr = err;
        if (err.name === 'NotAllowedError' || err.name === 'SecurityError') break; // don't retry a "no"
      }
    }
    if (!this.stream) throw lastErr || new Error('NO_CAMERA');

    this._tuneTrack();
    this.video.srcObject = this.stream;
    await new Promise((resolve) => {
      if (this.video.readyState >= 1) resolve();
      else this.video.onloadedmetadata = () => resolve();
    });
    await this.video.play();
    return this.video;
  }

  // Continuous auto-focus helps a lot when the user moves the phone up and down.
  _tuneTrack() {
    const track = this.stream.getVideoTracks()[0];
    if (!track || !track.getCapabilities) return;
    const caps = track.getCapabilities();
    const adv = {};
    if (caps.focusMode && caps.focusMode.includes('continuous')) adv.focusMode = 'continuous';
    if (caps.exposureMode && caps.exposureMode.includes('continuous')) adv.exposureMode = 'continuous';
    if (Object.keys(adv).length) track.applyConstraints({ advanced: [adv] }).catch(() => {});
  }

  // Pause = stop delivering frames (saves battery + heat while the tab is hidden).
  setEnabled(isEnabled) {
    if (!this.stream) return;
    this.stream.getVideoTracks().forEach((t) => { t.enabled = isEnabled; });
    if (isEnabled) this.video.play().catch(() => {});
  }

  static explain(err) {
    const name = err && (err.name || err.message || String(err));
    if (/NotAllowed|Security|WEBCAM_UNAVAILABLE/.test(name)) return 'Allow camera access in your browser settings, then try again.';
    if (/NotFound|Overconstrained|NO_CAMERA/.test(name)) return 'No suitable camera was found on this device.';
    if (/NotReadable/.test(name)) return 'The camera is being used by another app. Close it and try again.';
    if (/GL_INCOMPATIBLE/.test(name)) return 'Your browser does not support the required WebGL features.';
    return 'Error: ' + name;
  }
}
