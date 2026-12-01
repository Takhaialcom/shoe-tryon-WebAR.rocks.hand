/* global THREE */
// Studio-style image-based lighting + optional light estimation from the camera feed.
// Single responsibility: everything that makes the shoe look lit like the real scene.

export class Lighting {
  constructor(renderer, scene, { exposure = 1.0 } = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.baseExposure = exposure;

    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = exposure;
    renderer.physicallyCorrectLights = true;

    // Soft studio environment -> realistic reflections on leather / rubber / plastic
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = buildStudioScene();
    this.envMap = pmrem.fromScene(envScene, 0.04).texture;
    scene.environment = this.envMap;
    pmrem.dispose();

    // A little directional "key" from above-front + hemisphere ambient we can tint
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
    this.key = new THREE.DirectionalLight(0xffffff, 1.2);
    this.key.position.set(0.3, 1, 0.8);
    scene.add(this.hemi, this.key);

    this._targetExposure = exposure;
    this._targetTint = new THREE.Color(1, 1, 1);
  }

  // Called with the average camera colour (linear-ish 0..1 rgb) a few times per second.
  setCameraEstimate(r, g, b) {
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // Dark room -> lower exposure so the shoe does not glow; bright -> slightly higher.
    this._targetExposure = this.baseExposure * THREE.MathUtils.clamp(0.55 + lum * 1.1, 0.55, 1.35);
    // Tint ambient toward the scene colour (normalised so it doesn't darken)
    const m = Math.max(r, g, b, 1e-3);
    this._targetTint.setRGB(
      THREE.MathUtils.lerp(1, r / m, 0.35),
      THREE.MathUtils.lerp(1, g / m, 0.35),
      THREE.MathUtils.lerp(1, b / m, 0.35)
    );
  }

  // Smoothly move toward the estimate every rendered frame.
  update() {
    const r = this.renderer;
    r.toneMappingExposure += (this._targetExposure - r.toneMappingExposure) * 0.08;
    this.hemi.color.lerp(this._targetTint, 0.08);
    this.key.color.lerp(this._targetTint, 0.08);
  }
}

// Minimal "RoomEnvironment": a grey box with a few bright softboxes.
function buildStudioScene() {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(10, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x5a5a5a, side: THREE.BackSide })
  );
  scene.add(room);

  const softbox = (x, y, z, sx, sy, intensity) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(sx, sy),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(intensity), side: THREE.DoubleSide })
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  softbox(0, 4.9, 0, 6, 6, 4);      // ceiling
  softbox(-4.9, 1.5, 2, 3, 4, 2.5); // left
  softbox(4.9, 1.5, -1, 3, 4, 2);   // right
  softbox(0, 1, 4.9, 5, 2, 1.5);    // front
  // dark floor so the bottom of the shoe isn't over-lit
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 10),
    new THREE.MeshBasicMaterial({ color: 0x202020 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4.9;
  scene.add(floor);
  return scene;
}
