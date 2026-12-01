// Reads camera pixels for light estimation (from the <video>: cheap, no WebGL read-back)
// and for photo capture (from the tracker canvas, right after the library drew the video).
// Knows nothing about three.js.

export class FrameSampler {
  constructor(videoCanvas, videoElement) {
    this.videoCanvas = videoCanvas;
    this.videoElement = videoElement;
    this.tiny = document.createElement('canvas');
    this.tiny.width = this.tiny.height = 8;
    this.tinyCtx = this.tiny.getContext('2d', { willReadFrequently: true });
    this._lastSample = 0;
    this._pendingCapture = null; // { stage, canvas, resolve }
  }

  // Average colour of the frame, 0..1 per channel. Throttled.
  sampleAverage(now, intervalMs) {
    if (now - this._lastSample < intervalMs) return null;
    this._lastSample = now;
    try {
      this.tinyCtx.drawImage(this.videoElement || this.videoCanvas, 0, 0, 8, 8);
      const d = this.tinyCtx.getImageData(0, 0, 8, 8).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4 * 255;
      return [r / n, g / n, b / n];
    } catch (e) {
      return null;
    }
  }

  // Request a composited photo (video + AR layer). Resolves with a Blob.
  requestCapture(arCanvas) {
    return new Promise((resolve) => {
      this._pendingCapture = { stage: 0, arCanvas, resolve, canvas: null };
    });
  }

  // Must be called from callbackTrack every frame.
  onFrame() {
    const p = this._pendingCapture;
    if (!p) return;
    if (p.stage === 0) {
      // 1st frame: grab the video while it's still in the drawing buffer
      const c = document.createElement('canvas');
      c.width = this.videoCanvas.width;
      c.height = this.videoCanvas.height;
      c.getContext('2d').drawImage(this.videoCanvas, 0, 0);
      p.canvas = c;
      p.stage = 1;
    } else {
      // 2nd frame: the AR canvas now holds the render that matches that video frame
      const ctx = p.canvas.getContext('2d');
      ctx.drawImage(p.arCanvas, 0, 0, p.canvas.width, p.canvas.height);
      this._pendingCapture = null;
      p.canvas.toBlob((blob) => p.resolve(blob), 'image/jpeg', 0.92);
    }
  }
}
