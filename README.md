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
- `?owncam` – open the camera ourselves instead of the library (may zoom on multi-lens phones)
- `?dpr=1.5` – render resolution multiplier (default 1)
- `?nolight` – turn off light estimation
- `?debug` – calibration panel, landmarks, stats
- `?shoe=ballerina` – open a given shoe
- `?range=close|normal|any` – how far the feet may be from the camera (default `close`, as in the first version)
- `?nn=29` – lighter network: ~2x FPS but weaker detection (default NN_FOOT_31)
- `?posefilter` – enable WebAR.rocks PoseFlipFilter (experimental)
- `?stable` – extra pose smoothing (js/PoseStabilizer.js): depth lock, dead-zone, adaptive follow, pose-flip rejection,
  coasting through missed frames, grace counted in frames at low FPS
- `?feet=1` – track one foot only, 1 network run per frame (~2x FPS)
- `?detects=N` – force network runs per frame (library default: adaptive 2..8)
- `?video=sd` – 960x540 camera instead of 1280x720
- `?anyangle` – also detect feet rotated in the image (slower first detection)

## Detection baseline
The default detection settings are the FIRST version's (= original WebAR.rocks footVTO): NN_FOOT_31,
threshold 0.9, scan range `close`, One-Euro beta 5, camera 1280x720. Everything else is opt-in via URL params,
so experiments never degrade the default.

## Performance & stability notes
- No Web Worker: WebAR.rocks runs its network on the GPU through WebGL, and the shipped "NoDOM" build is a
  WeChat shim (forces WebGL1). A worker would only add a frame copy + latency; the GPU work stays the same.
- `?nn=29`: half-width hidden layers vs NN_FOOT_31, 3.8 MB instead of 19.6 MB. Faster, but detects worse.
- The network is downloaded and parsed while the camera permission prompt is shown.
- `?posefilter`: WebAR.rocks PoseFlipFilter (from the barefoot demo), off by default.
- Shoes stay visible 220 ms after a missed detection instead of blinking.
- One foot is enough; the second is picked up when it enters the frame. `maxFeet: 1` in config.js is faster.
- `?range=any`: windows from 20% to 100% of the frame width so feet are found from further away; slower search.
- Canvases render at 1x device pixel ratio (`?dpr=1.5` for sharper); the performance governor turns off light
  estimation if FPS stays under 24.
- Light estimation reads the camera image only every 1.5 s; the camera loop pauses when the tab is hidden;
  the thumbnail renderer's extra WebGL context is released after use.
- Camera flicker under room lights (LED/fluorescent on 50 Hz mains) comes from the sensor, not the app;
  continuous focus/exposure is requested where the browser supports it.

## Project layout
```
index.html                 page + script order
css/style.css              UI
js/config.js               all tunables (threshold, camera, lighting, debug)
js/FootTracker.js          WebAR.rocks.hand setup for feet (NN_FOOT_31, 1-2 feet, flicker-free hide)
js/ShoeLoader.js           GLB -> fitted shoe (autoFit, left->right mirror, contact shadow)
js/Lighting.js             studio environment map, ACES tone mapping, light estimation
js/FrameSampler.js         reads camera pixels (light estimation + photo capture)
js/CatalogUI.js            bottom shoe carousel
js/ThumbnailRenderer.js    auto thumbnails when none is given
js/CalibrationPanel.js     ?debug sliders to fit a new shoe, "Copy JSON"
js/CameraSource.js         camera stream (frame-rate cap, focus mode, stop when hidden)
js/NeuralNetPreloader.js   downloads the network during the camera prompt
js/PerformanceGovernor.js  lowers quality automatically on slow phones
js/PoseStabilizer.js       optional extra smoothing after the library pose (?stable)
js/app.js                  wires the modules together
models/shoes.json          the catalog
models/shoes/*.glb         shoe models
models/occluder/           invisible leg/ankle mesh that hides the shoe opening behind the leg
neuralNets/NN_FOOT_31.json foot detection network (default), NN_FOOT_29.json (?nn=29)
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
