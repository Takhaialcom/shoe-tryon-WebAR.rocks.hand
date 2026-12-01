/* global THREE */
// Auto-generates a product thumbnail for shoes that have no "thumbnail" in shoes.json.
// Uses one small offscreen renderer, created lazily and reused.

export class ThumbnailRenderer {
  constructor(size = 160) {
    this.size = size;
    this.renderer = null;
  }

  _ensure() {
    if (this.renderer) return;
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setSize(this.size, this.size, false);
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 1.4));
    const d = new THREE.DirectionalLight(0xffffff, 1.2);
    d.position.set(1, 1, 2);
    this.scene.add(d);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
  }

  // object3D is in the foot frame (Z up, Y toes). Returns a data URL.
  render(object3D) {
    try {
      this._ensure();
      const obj = object3D.clone(true);
      obj.traverse((o) => { if (o.name === 'contactShadow') o.visible = false; });
      const holder = new THREE.Group();
      holder.add(obj);
      holder.rotation.set(-Math.PI / 2, 0, 0); // Z-up -> Y-up
      holder.rotateZ(-Math.PI / 2);            // toes to the right, side view
      this.scene.add(holder);

      const box = new THREE.Box3().setFromObject(holder);
      const c = box.getCenter(new THREE.Vector3());
      const r = box.getSize(new THREE.Vector3()).length() * 0.5;
      const dist = r / Math.sin(THREE.MathUtils.degToRad(15));
      this.camera.position.set(c.x + dist * 0.25, c.y + dist * 0.35, c.z + dist * 0.9);
      this.camera.lookAt(c);
      this.renderer.render(this.scene, this.camera);
      const url = this.renderer.domElement.toDataURL('image/png');
      this.scene.remove(holder);
      return url;
    } catch (e) {
      console.warn('Thumbnail render failed', e);
      return null;
    }
  }

  // Free the extra WebGL context once the catalog thumbnails are done (phones limit contexts).
  dispose() {
    if (!this.renderer) return;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer = null;
  }
}
