# Apex Hand Drive (`hand-tracking-lane-game`)

Real-time 3-lane 3D car steering demo powered by **Google MediaPipe Hand Landmarker** (`@mediapipe/tasks-vision`) and **Three.js**, built with **Vite**.

> **Project Scope Note:** This repository currently implements the real-time hand-tracking and 3-lane steering experience (3D highway, smooth spring-damper lane transitions, turn signals, live mirrored hand skeleton overlay, lost-hand lane hold, and steering tuning controls). Gameplay systems such as **incoming obstacles, collision detection, scoring, game over, and progressive difficulty** are not yet implemented in this codebase.

---

## Tech Stack

- **Frontend / Rendering:** HTML5, CSS3, ES Modules, [Three.js](https://threejs.org/) (`^0.188.0`)
- **Hand Tracking:** [Google MediaPipe Tasks Vision](https://developers.google.com/mediapipe/solutions/vision/hand_landmarker) (`@mediapipe/tasks-vision` `^1.5.0`) using local `hand_landmarker.task` and WASM runtime files (with automatic CDN fallback)
- **Bundler / Dev Server:** [Vite](https://vite.dev/) (`^8.4.6`)
- **Backend:** None (fully client-side)
- **Android Folder:** `android/` currently contains incomplete Gradle scaffolding only (no `AndroidManifest.xml`, Java/Kotlin sources, Gradle wrapper, or bundled web assets).

---

## Prerequisites

- **Node.js 18+** (includes `npm`) — verify with:
  ```bash
  node --version
  npm --version
  ```
- **Git** — verify with:
  ```bash
  git --version
  ```
- A modern desktop or mobile browser with WebGL support (**Chrome**, **Edge**, **Firefox**, or **Safari**)
- A **webcam** (optional for inspecting the 3D scene; required for hand steering)
- > **Windows PowerShell tip:** If `npm` fails with *"running scripts is disabled on this system"*, run `npm.cmd` instead of `npm` (e.g., `npm.cmd install`, `npm.cmd run dev`, `npm.cmd run build`).

---

## Installation & Running Locally

### 1. Clone the Repository

```bash
git clone https://github.com/atishthatei2007-debug/hand-tracking-lane-game.git
cd hand-tracking-lane-game
```

### 2. Install Dependencies

```bash
npm install
```

*(On Windows PowerShell if script execution is restricted: `npm.cmd install`.)*

### 3. Start the Development Server

```bash
npm run dev
```

Open the local URL printed in your terminal (typically **http://localhost:5173**).

### 4. Production Build & Local Preview

```bash
npm run build
npm run preview
```

Open the preview URL printed in your terminal (typically **http://localhost:4173**).

You can also serve the generated `dist/` folder with any static HTTP server, for example Python 3:

```bash
npm run build
cd dist
python3 -m http.server 8000
```

Then open **http://localhost:8000**.

---

## Running from a Separate GitHub Account

If another developer is using a separate GitHub account:

1. Ensure the repository is public (or that the account has collaborator read/write access).
2. Clone using HTTPS (no authentication needed for public repos to read/run):
   ```bash
   git clone https://github.com/atishthatei2007-debug/hand-tracking-lane-game.git
   cd hand-tracking-lane-game
   ```
   *(If you plan to push your own changes without collaborator access, click **Fork** on GitHub first and clone your fork URL instead: `git clone https://github.com/<your-username>/hand-tracking-lane-game.git`.)*
3. Install dependencies and start:
   ```bash
   npm install
   npm run dev
   ```
4. Open **http://localhost:5173** in Chrome, Edge, or Safari and click **Enable Camera**.

---

## Camera Permissions & Requirements

Browsers restrict webcam access (`navigator.mediaDevices.getUserMedia`) to **secure contexts**:

- `http://localhost` or `http://127.0.0.1`
- `https://` origins (for example, deploying the built `dist/` folder to Netlify, Vercel, or GitHub Pages)

Opening `index.html` directly via `file://` or visiting an `http://` LAN IP (like `http://192.168.x.x:5173`) will block camera access with a security-context error.

When prompted by your browser, click **Allow** to grant webcam permission. If you previously denied permission:

- **Chrome / Edge:** Click the tune/lock icon in the address bar → **Site settings** → **Camera** → **Allow**, then reload.
- **Safari:** **Safari** → **Settings for This Website** → **Camera** → **Allow**, then reload.
- **Firefox:** Click the camera/lock icon in the address bar → clear the blocked Camera permission, then reload.

---

## Controls & How to Play

1. Click **Enable Camera**. Wait briefly for the MediaPipe model to load (the first frame initializes the GPU/CPU inference delegate and may momentarily pause rendering for a few seconds before stabilizing).
2. Hold **one hand** in front of the webcam and point your **index finger** (MediaPipe landmark ID `8`).
3. Horizontal coordinates are **mirrored** so steering feels natural:
   - `0.00 – 0.35`: **LEFT** lane
   - `0.35 – 0.65`: **CENTRE** lane
   - `0.65 – 1.00`: **RIGHT** lane
4. **Lost-hand behavior:** Removing your hand from view preserves the last selected lane and issues no steering commands (it never resets to `CENTRE` automatically).
5. Click **Stop Camera** to release the webcam while keeping the MediaPipe model warm for quick restart.
6. Click **Pause Road** / **Resume Road** to freeze or resume highway scrolling.
7. Click **Tuning** (press `Escape` or `×` to close) to adjust:
   - **Position Smoothing** (`10%–90%`, default `68%`)
   - **Boundary Dead Zone** (`±0.000–±0.070`, default `±0.025`)
   - **Stability Delay** (`0–500 ms`, default `180 ms`)
   - **Max Vision Rate** (`12–60 Hz`, default `30 Hz`)
   - **Road Speed** (`0–60 m/s`, default `34 m/s`)
   - **Manual Reset to Centre** button

> **Note:** On `16:9` or other non-`4:3` webcams, the preview canvas crops the edges symmetrically to fill the `4:3` frame. Zone boundaries, dead-zone ribbons, the tracking guide, and the hand skeleton all project onto the same cropped coordinate space so visual overlays stay aligned with your fingertip.

---

## Project Structure

```text
hand-tracking-lane-game/
├── index.html                    # HUD markup and entry HTML
├── package.json                  # Dependencies and Vite scripts
├── package-lock.json             # Locked dependency versions
├── vite.config.js                # Vite build/server configuration (base: './')
├── public/
│   ├── mediapipe/wasm/           # Local MediaPipe Tasks Vision WASM runtime
│   └── models/hand_landmarker.task # Local MediaPipe Hand Landmarker float16 model
├── src/
│   ├── config.js                 # Lanes, boundaries, steering & vision defaults
│   ├── handTracker.js            # MediaPipe HandLandmarker + webcam lifecycle
│   ├── laneSteering.js           # Mirroring, EMA smoothing, hysteresis & dwell logic
│   ├── main.js                   # App wiring, HUD updates, sliders & buttons
│   ├── previewRenderer.js        # Mirrored webcam feed + hand skeleton + zone overlay
│   ├── scene3d.js                # Three.js twilight highway, car physics & camera
│   └── style.css                 # HUD layout, dark glass theme & responsive rules
└── android/                      # Incomplete Android Gradle scaffolding (WIP)
```

---

## Troubleshooting

- **Camera permission denied (`NotAllowedError`):** Enable Camera in browser site settings and reload the page.
- **No webcam found (`NotFoundError`):** Connect a webcam or close virtual camera utilities blocking device discovery.
- **Camera busy (`NotReadableError`):** Close other apps using the webcam (Zoom, Teams, OBS, DroidCam, etc.) and click **Enable Camera** again.
- **Insecure origin error:** Make sure you open `http://localhost:5173` (or `https://`), not a LAN IP over `http://` or a `file://` URL.
- **Slow initial frame when enabling the camera:** The first `detectForVideo()` call compiles shaders and warms up the GPU delegate; latency drops immediately afterward.
- **Offline model loading:** Local WASM and model files live in `public/mediapipe/wasm/` and `public/models/hand_landmarker.task`. If any local asset fails to load, the tracker automatically falls back to Google Cloud Storage / jsDelivr CDN URLs (requires internet access). Fonts (`Space Grotesk`, `JetBrains Mono`) gracefully fall back to system fonts when offline.
- **`npm` blocked on Windows PowerShell:** Run `npm.cmd` instead of `npm`.
- **Vite build chunk size warning (>500 kB):** Expected warning because Three.js and MediaPipe Tasks Vision are bundled together in the main chunk; the build succeeds cleanly.
