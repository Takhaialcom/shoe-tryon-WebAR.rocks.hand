# Shoe Try-On (WebAR.rocks.hand foot tracking + three.js)

DeepAR-style virtual shoe try-on that runs in the mobile browser. Plain JavaScript, no build step.

## Run locally
```bash
cd shoe-tryon
python3 -m http.server 8000        # or: npx serve .
```
Open http://localhost:8000 on desktop. On a phone you need **HTTPS** (camera rule): deploy to
GitHub Pages / Netlify / Vercel, or tunnel with `npx localtunnel --port 8000` / ngrok.

URL options (combine with `&`):
- `?stats` – overlay: FPS · network · video size · canvas size · feet tracked
- `?preset=demo` – exactly the original WebAR.rocks footVTO settings (baseline for comparison)
- `?owncam` – open the camera ourselves instead of the library (may zoom on multi-lens phones)
- `?dpr=1.5` – render resolution multiplier (default 1)
- `?nolight` – turn off light estimation
- `?debug` – calibration panel, landmarks, stats
- `?shoe=ballerina` – open a given shoe
- `?nn=29` / `?nn=31` – force the fast (3.8 MB) or quality (19.6 MB) foot network (default: 29 on phones, 31 on strong devices)
- `?range=close|normal|any` – how far the feet may be from the camera (default `any`)
- `?anyangle` – also detect feet rotated in the image (slower first detection)

## Performance & stability (what was done and why)
- No Web Worker: WebAR.rocks runs its network on the GPU through WebGL, and the shipped "NoDOM" build is a
  WeChat shim (forces WebGL1). A worker would only add a frame copy + latency; the GPU work stays the same.
- Fast network `NN_FOOT_29` on phones (same architecture as 31, half-width hidden layers, 5x smaller download).
- The network is downloaded and parsed while the camera permission prompt is shown.
- `PoseFlipFilter` (from the WebAR.rocks barefoot demo) blocks 3D pose flips/shaking when the foot is still.
- Shoes stay visible 250 ms after a missed detection instead of blinking.
- One foot is enough; the second is picked up when it enters the frame. `maxFeet: 1` in config.js is faster.
- Detection range `any`: windows from 20% to 100% of the frame width, 960x720 camera, so the foot can be
  detected from sitting up to standing height.
- Canvases render at 1.25–1.5x instead of full device pixel ratio; the performance governor drops to 1x and
  then turns off light estimation if FPS stays under 24.
- Light estimation samples the `<video>` (no WebGL read-back stalls); camera is stopped when the tab is hidden;
  the thumbnail renderer's extra WebGL context is released after use.
- Camera flicker under room lights (LED/fluorescent on 50 Hz mains) comes from the sensor, not the app;
  continuous focus/exposure is requested where the browser supports it.

## Project layout
```
index.html                 page + script order
css/style.css              UI
js/config.js               all tunables (threshold, camera, lighting, debug)
js/FootTracker.js          WebAR.rocks.hand setup for feet (NN_FOOT_31, 2 feet, flicker-free hide)
js/ShoeLoader.js           GLB -> fitted shoe (autoFit, left->right mirror, contact shadow)
js/Lighting.js             studio environment map, ACES tone mapping, light estimation
js/FrameSampler.js         reads camera pixels (light estimation + photo capture)
js/CatalogUI.js            bottom shoe carousel
js/ThumbnailRenderer.js    auto thumbnails when none is given
js/CalibrationPanel.js     ?debug sliders to fit a new shoe, "Copy JSON"
js/CameraSource.js         camera stream (frame-rate cap, focus mode, stop when hidden)
js/NeuralNetPreloader.js   downloads the network during the camera prompt
js/PerformanceGovernor.js  lowers quality automatically on slow phones
js/app.js                  wires the modules together
models/shoes.json          the catalog
models/shoes/*.glb         shoe models
models/occluder/           invisible leg/ankle mesh that hides the shoe opening behind the leg
neuralNets/NN_FOOT_31.json foot detection network
lib/                       WebAR.rocks.hand (MIT, see LICENSE.txt) + three.js r131
```

## Adding your own shoe
1. Export a **single right shoe** as `.glb` (if you only have a left shoe, set `"side": "left"` —
   it is mirrored automatically; the tracker then mirrors it again for the left foot).
   Keep it light: < 3 MB, textures 1024–2048 px. `npx @gltf-transform/cli optimize in.glb out.glb --compress false --texture-compress webp`
   (Draco/meshopt are not wired in, so keep `--compress false`).
2. Add an entry to `models/shoes.json`:
   ```json
   { "id": "runner-x1", "name": "Runner X1", "price": "$120",
     "model": "models/shoes/runner-x1.glb",
     "side": "right",
     "autoFit": { "forward": "+z", "up": "+y" },
     "scale": 1, "offset": [0,0,0], "rotation": [0,0,0] }
   ```
   `autoFit` tells which axis of *your* model points to the toes and which points up
   (Blender's default glTF export: toes usually `-y` or `+z`, up `+y`). The shoe is then rotated,
   scaled to the reference foot length and its heel/sole snapped to the tracked foot.
3. Open `?debug&shoe=runner-x1` on the phone, point at your feet, fine-tune with the sliders
   (Scale, Offset Y = heel/toe, Offset Z = height, Pitch), press **Copy JSON**, paste into `shoes.json`.

Lighting options per shoe: `"bakedLighting": true` for models whose lighting is baked into the
emissive texture (like the demo converse), otherwise PBR with `"envIntensity"` (default 1).

## Quality tips (what makes it look like DeepAR)
- Good per-model calibration (step 3) matters more than anything else.
- Real PBR textures (baseColor + normal + roughness/metallic) with the built-in environment map.
- Users: waist-height phone, decent light, contrasting floor, both feet in view.
- Faster/smoother: lower `pixelRatio` to 1.0; smoother but laggier: lower `stabilizer.beta`;
  fewer false detections: raise `threshold` (0.92–0.95).
