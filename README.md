# Renos

A static, no-database home refresh sketchpad for a phone or desktop browser. Open the GitHub Pages site over HTTPS, allow the camera, and use the live canvas to adjust brightness and color. Tap three or more corners to sketch a paint overlay, then select **Fill surface**. The shape stays fixed on the screen: clear and redraw it after moving the camera. This is a 2D concept preview, not realistic, surface-tracked AR; it does not detect walls, preserve occlusion or lighting, or place products in 3D.

Use **Start recording** and **Stop & save** to download the processed video and a separate JSON sidecar containing timestamped preview settings and normalized surface points. Allow multiple downloads if the browser asks. The browser chooses the supported video format; recording may not be available on every device. No audio is captured. Files are not automatically saved, uploaded, or recoverable by the site. The room selector filters example links locally and resets on reload.

To try the controls without a camera, choose **Try an online demo**. This plays the [Guildhall interior walkthrough](https://commons.wikimedia.org/wiki/File:Guildhall_City_of_London_England_interior_walkaround_video.webm) by [Acabashi](https://commons.wikimedia.org/wiki/User:Acabashi), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). It shows a public building, not a home. The original is large (about 141 MB): loading it contacts Wikimedia and can use significant data. Playback requires network access, cross-origin access, and browser support for WebM. Alternatively, choose a video file from your device; only use videos you have permission to use. Your file stays on the device.

If you share a recording made from the online demo, follow the source license, including attribution, indicating changes, and sharing adaptations under the same license. The separate JSON file includes attribution and the recorded settings; keep that information with any shared recording. Recordings omit the source audio. The overlay still does not track surfaces, including on iPhone.

## Experimental single-wall glowup

Open **Try a post-capture single-wall glowup**, select a local video of at most 15 seconds, and mark four corners in order around one wall on the first frame. Choose a paint color and strength, then render. The optional **Sunlit city** style adds an original warm, saturated game-like color grade, not borrowed game textures. Use a slow, well-lit clip with a distinct texture on the wall that remains visible. Processing happens locally after selection, but encoding currently plays the clip at its normal speed and requires the page to remain visible. Successful rendering downloads a silent, at-most-320-pixel video and a JSON sidecar with the selected corners, style, color, and per-frame offsets. Allow both downloads.

This is **not SLAM**: a single image patch follows approximate 2D translation, not camera pose, wall edges, rotation, perspective, depth, occlusion, or a house layout. Similar textures, moving objects, and light changes can still cause incorrect tracking; inspect every output. The renderer discards the output on detected loss or skipped frames, but this is not a guarantee of accuracy. Textureless walls will be rejected. Browser video codec and recording support vary, and iPhone Chrome has not been validated.

### On-device tracker verification

From the single-wall page, select **Run on-device tracker checks**, then **Run checks**. The browser generates synthetic frames and verifies known translations, textureless walls, lost texture, and ambiguous patterns. Each check reports pass or fail; failures mean the tracker should not be relied on. No camera, uploaded video, server-side computation, or result storage is involved. Once the page and scripts have loaded, the checks make no network requests. Loading the hosted page initially needs a connection, and the site does not guarantee offline caching; alternatively, open the local `verify.html` with its accompanying `verify.js`, `wall-tracker.js`, and `style.css` files in a browser that supports local files.

These are deterministic implementation checks, not a measured confidence score for a particular clip. They cannot establish real-world tracking, perspective, occlusion, video playback, or iPhone Chrome support. Inspect actual rendered footage and test on the target device before relying on it.

### Remixing the tracker

The site and tracker are client-side JavaScript; no API key or server is needed. `wall.html` defines the selection and glowup controls, `wall.js` handles local video decoding, rendering and downloads, and `wall-tracker.js` selects a textured patch and searches nearby pixels for a translation. Coordinates and offsets in the sidecar are in the downscaled canvas's pixels. To experiment, change the patch radius, search range, texture and match thresholds in `wall-tracker.js`, then run `npm run check` and `npm test`. Add deterministic motion and tracking-loss tests before changing the algorithm; exercise the complete upload and download flow on a real phone as well. A future perspective-aware approach needs multiple independent features and a robust homography with outlier rejection; mapping an entire room requires substantially more than this tracker. Preserve on-device processing and make any new network requests explicit.

### Local kitchen training workflow

Generate a deterministic synthetic kitchen sequence and benchmark the current translation tracker with:

```text
npm run train:kitchen
```

The command writes PPM frames and `manifest.json` under `training/kitchen`. The scene includes a wall, window, cabinets, counter, sink, and oven so changes to texture selection and motion rejection can be measured without committing camera footage. Customize the output with `--frames`, `--width`, `--height`, or `--output-dir`; the generated files are local training artifacts and should not be committed. This workflow tests translation-only tracking and blank-frame rejection; it is not a substitute for perspective-aware SLAM, depth, occlusion, or physical-device validation.

Run the unattended layout/material training loop with:

```text
npm run train:kitchen:loop
```

The loop cycles through five deterministic kitchen scenes with smaller windows and cabinets plus changed paint colors and cabinet material textures. It runs 25 sessions (five sessions per scene), writes each session's frames and manifest below `training/kitchen-loop`, and fails unless all 25 sessions track every motion frame and reject the blank frame. No manual labels or user-provided annotations are used; these are synthetic tracker-training proxies, not physically accurate simulator ground truth.

Generate three five-second synthetic camera trajectories through the same kitchen with:

```text
npm run train:kitchen:video
```

The videos use a 10 FPS camera proxy at 1.4-1.6 meters above the floor and vary a cropped viewport's position and yaw across a wide room sweep, a counter pass, and a return sweep. Each frame is rendered synchronously before FFmpeg encodes the completed frame sequence. `manifest.json` describes the camera poses and labeled wall, window, cabinet, counter, and floor surfaces for map-building experiments. These clips are deterministic training proxies; they do not contain real depth, perspective, inertial data, or metric SLAM ground truth, so real camera captures remain necessary for AR validation.

### Independent SLAM/AR logic

`slam-ar.js` is an independent multi-feature planar tracker for experimentation. It detects high-variance wall features, matches local mean-centered patches across frames, rejects ambiguous matches, and estimates a robust 2D similarity pose from the inliers. It is intentionally separate from `wall-tracker.js`; it does not claim full 3D SLAM, depth, loop closure, or camera-inertial fusion. Use `npm test` to run its deterministic translation, lighting-shift, and tracking-loss checks before connecting it to the renderer.

Open `slam-ar-demo.html` over localhost or HTTPS to load a kitchen clip, mark the window corners, and see a green tracked overlay with calibrated width and height in meters. Enter the window's known dimensions first; RGB video alone cannot recover metric scale.

The same demo can download `window-wireframe-pointcloud.json`. This versioned JavaScript metadata contains calibrated 3D-in-plane points in meters, wireframe edges, the window surface definition, and per-frame tracker observations. Pass it to the private pseudo-label pipeline with `--wireframe path\to\window-wireframe-pointcloud.json`; the ML annotations and local registry will retain the geometry for object-to-surface alignment.

The demo also includes `local-file-log.js`, a browser-only metadata logger. It stores session, wireframe, tracking, and export events in local browser storage and can download them as JSONL with **Download local training log**. It never uploads frames, masks, point clouds, or coaching events; browser storage and download behavior depend on the user's browser settings.

### Automatic household-object pseudo-labeling

`tools/pseudo_label_home.py` runs Grounding DINO and SAM without manual labels. Grounding DINO proposes household-object boxes from text prompts, and the public SAM ViT checkpoint converts those boxes into masks. Install the CUDA dependencies from `requirements-slam.txt`, then run:

```text
python tools/pseudo_label_home.py --input-dir training/kitchen-video
```

The output is `training/pseudo-labels/annotations.json`. It is intended for automatic coaching of the SLAM/AR map; inspect confidence scores before using labels for supervised fine-tuning. SAM 3 remains an optional higher-capability replacement via `--sam-model facebook/sam3`, but its Hugging Face checkpoint is gated and requires approved access/token authentication.

Each run also creates `training/private-coaching/skill.json` if it does not exist. This local-only coaching skill stores the household prompt set, confidence/mask quality gates, and privacy rules used to accept pseudo-labels. Its generated `coaching-run.json` metrics stay beside the local annotations; the entire private coaching directory is ignored by Git and is never sent to GitHub.

The same directory contains a private `registry.json`. It records the coaching skill, detector/segmenter model identifiers, every labeling run, and any future `.pt`, `.pth`, `.onnx`, `.safetensors`, or `.bin` artifacts discovered under the local output tree. This makes future local model discovery deterministic without uploading models or training data.

#### Fork, experiment, and contribute

1. Fork the repository on GitHub, create a branch in your fork, and install the test dependencies using the commands below. To publish your own version, enable Pages in your fork's settings and select your branch and root directory.
2. Change the tracker or renderer in your fork. Add synthetic, reproducible cases in `tests/wall-tracker.test.js` and browser coverage in `tests/wall.spec.js`, including tracking loss and cases where an incorrect overlay must not be saved. Run `npm run check` and `npm test`; describe accuracy, performance, and known failure cases, including physical iPhone Chrome results when available.
3. If you want to share an improvement, open a pull request from your fork to the original repository. Improvements remain in your fork until reviewed and merged; forks do not automatically exchange code, tracking results, or videos.

Do not commit home videos, generated glowups, personal metadata, or credentials to a public fork. Use synthetic fixtures or media you have permission to share, with any required attribution. Renos code and documentation are available under the [MIT License](LICENSE); preserve its copyright and permission notice when redistributing. Third-party media retains its own license.

## Run and publish

No build or database is required to run the site. Serve this directory over HTTPS, or locally with `python3 -m http.server 8000` and visit `http://localhost:8000`. Camera access requires a secure context and user permission. On GitHub, enable Pages in repository settings, choose **Deploy from a branch**, and select the desired branch and root directory. The site uses relative paths and works under a GitHub Pages project URL.

## Testing and merge expectations

With Node.js 24 and Python 3 installed, run `npm ci`, `npx playwright install chromium`, `npm run check`, and `npm test`. Playwright starts a local server on port 4173; the port must be free. Linux may also need `npx playwright install --with-deps chromium` to install browser system dependencies.

The **Browser tests / Chromium playback** pull-request check runs syntax and browser tests. Tests generate a small video in the browser and intercept the online demo request, so they check decoding, rendering, recording and metadata without relying on Wikimedia availability. They also cover local-file playback, a simulated camera, permission denial, and a failed demo request. A repository administrator can make this check required in branch protection or a ruleset; the workflow alone does not enforce merge protection.

Passing this check is not proof of real camera, network, codec, or surface-tracked AR support on an iPhone. Before a trial release, also test the online demo, recording downloads and camera permissions in Chrome on a physical iPhone over HTTPS. Surface-tracked AR is not implemented yet and cannot pass an AR acceptance test.

## Privacy and integration options

- The camera and canvas processing stay in the browser. Downloading, sharing, or opening an external product link is a user action; the destination may collect data under its own policies. Example links are not paid placements, and there is no ad network or affiliate tracking in this prototype.
- The site does **not** access Facebook search history or likes. A static site cannot legitimately retrieve a person's general Facebook browsing or search history. Meta's [Graph API](https://developers.facebook.com/docs/graph-api/) exposes only permitted data under its current permissions, consent, app review, and platform rules; do not assume likes are available. An explicit, local preference questionnaire or a user-supplied export is a more practical starting point. Never embed app secrets or access tokens in a Pages site.
- For actual surface-aware AR in Chrome on iPhone without a native app, evaluate a browser-based world-tracking engine such as [8th Wall's distributed engine](https://8thwall.org/docs/engine/overview). Its SLAM binary has [separate license terms](https://8thwall.org/docs/engine/license); verify those terms, privacy behavior, device support, and on-device performance before integrating it. Standard [WebXR hit testing](https://developer.mozilla.org/en-US/docs/Web/API/XRHitTestResult) is not supported by iOS Safari according to MDN, so it is not an adequate iPhone fallback. World tracking alone does not provide realistic wall segmentation, occlusion, or materials. This prototype does not implement surface-tracked AR and has not been validated on an iPhone.
- For product discovery, evaluate retailer or manufacturer product feeds and approved affiliate programs (for example, [Kohler](https://www.kohler.com/) and [GE Appliances](https://www.geappliances.com/)), subject to their access terms, asset licenses, and inventory coverage. A curated static catalog can work without a database; dynamic feeds may need a secure backend or build-time publishing.
- For monetization, evaluate [Google AdSense](https://www.google.com/adsense/start/) or approved affiliate links. Ad networks can introduce third-party requests, cookies, consent requirements, and targeting restrictions; disclose sponsored placements and obtain any required consent before loading them. Never send camera frames, edit metadata, or sensitive in-home information to an ad provider. Server-side integrations and secret-bearing APIs require infrastructure beyond GitHub Pages.
