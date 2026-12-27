# Hand Tracking Lane Game (`Apex Hand Drive`)

Cross-platform **web + Android** 3-lane 3D car steering game powered by **Google MediaPipe Hand Landmarker** (`@mediapipe/tasks-vision`), **Three.js**, **Vite**, and **Capacitor 7**.

The **web app source (`index.html`, `src/`, `public/`) is the single source of truth** — both browser builds and the Android APK compile directly from the same codebase.

> **Project Scope Note:** This repository currently implements real-time hand tracking and 3-lane highway steering (3D twilight scene, smooth spring-damper lane transitions, turn signals, live mirrored hand skeleton overlay, lost-hand lane hold, pause/resume, and steering tuning controls). Gameplay systems such as **incoming obstacles, collision detection, scoring, game over, and progressive difficulty** are not yet implemented in this codebase.

---

## Tech Stack

- **Web / Game Engine:** HTML5, CSS3, ES Modules, [Three.js](https://threejs.org/) (`^0.188.0`)
- **Hand Tracking:** [Google MediaPipe Tasks Vision](https://developers.google.com/mediapipe/solutions/vision/hand_landmarker) (`@mediapipe/tasks-vision` `^1.5.0`) using local `hand_landmarker.task` and WASM runtime files (with automatic CDN fallback)
- **Bundler / Dev Server:** [Vite](https://vite.dev/) (`^8.4.6`)
- **Cross-Platform Android Wrapper:** [Capacitor 7](https://capacitorjs.com/) (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capacitor/splash-screen`, `@capacitor/status-bar`)
- **Android Native Features:** `android.permission.CAMERA` (runtime-requested inside WebView via `BridgeWebChromeClient`), `FLAG_KEEP_SCREEN_ON`, immersive fullscreen edge-to-edge bars, portrait + landscape support, Android back-button handling, automatic camera release on background/exit, uncompressed `.wasm`/`.task` assets, adaptive launcher icons, and splash screens
- **Backend:** None (fully client-side; camera frames stay on-device)

---

## Prerequisites

### Web Development
- **Node.js 20+** (includes `npm`) — verify with `node --version` and `npm --version`
- **Git**
- Modern browser with WebGL support (**Chrome**, **Edge**, **Firefox**, or **Safari**)
- Webcam (optional to view the 3D scene; required for hand steering)
- > **Windows PowerShell tip:** If `npm` fails with *"running scripts is disabled on this system"*, use `npm.cmd` and `npx.cmd` instead of `npm` and `npx`.

### Android APK Development
- **JDK 17 or 21** (with `JAVA_HOME` pointing to a valid JDK directory)
- **Android SDK** (API 35, Build-Tools 35.0.0, Platform-Tools `adb`) — either via Android Studio or command-line SDK tools (`ANDROID_HOME`)
- Optional: An **Android phone (Android 6.0+ / API 23+)** with a front camera and **USB Debugging** enabled

---

## Quick Start — Web

```bash
git clone https://github.com/atishthatei2007-debug/hand-tracking-lane-game.git
cd hand-tracking-lane-game
npm install
npm run dev
```

Open **http://localhost:5173** and click **Enable Camera**.

Production build and local preview:

```bash
npm run build
npm run preview
```

Open **http://localhost:4173**.

---

## Continuous Web → Android Workflow

Every change you make in `index.html`, `src/`, or `public/` is automatically pulled into the Android app when you rebuild and sync:

| Command | What It Does |
|---|---|
| `npm run build` | Builds the web app into `dist/` |
| `npx cap sync android` | Copies `dist/` and syncs Capacitor plugins into `android/` |
| `npx cap open android` | Opens `android/` in Android Studio |
| `npm run android:sync` | Runs `npm run build && npx cap sync android` |
| `npm run android:apk` | Builds web → syncs Android → builds debug APK → copies to `dist/android/HandTrackingLaneGame.apk` |
| `npm run android:install` | Same as `android:apk`, then installs & launches on a connected USB-debugging device via `adb` |

> `scripts/build-android.mjs` automatically detects `JAVA_HOME` (including portable JDKs in `D:\jdk-21`) and `ANDROID_HOME` (including `%LOCALAPPDATA%\Android\Sdk`), writes the gitignored `android/local.properties`, and outputs the APK at `dist/android/HandTrackingLaneGame.apk`.

---

## Installing & Testing on an Android Phone (USB Debugging)

### 1. Enable Developer Options & USB Debugging
1. On your Android phone, open **Settings → About phone**.
2. Tap **Build number** 7 times until Developer Mode is enabled.
3. Go to **Settings → System → Developer options** (or **Settings → Additional settings → Developer options**).
4. Enable **USB debugging**.
5. Connect your phone via a data-capable USB cable and tap **Allow** on the *"Allow USB debugging?"* prompt.

### 2. Verify ADB Detects Your Phone
```bash
adb devices
```
You should see your device serial followed by `device` (not `unauthorized` or `offline`).

### 3. Build, Install, and Launch
```bash
npm run android:install
```
Or manually using ADB after building:
```bash
npm run android:apk
adb install -r dist/android/HandTrackingLaneGame.apk
adb shell am start -n com.apexhanddrive.app/.MainActivity
```

### 4. Inspect Live Android Logs
```bash
adb logcat | grep -iE "capacitor|chromium|mediapipe|camera|apexhanddrive"
```
*(PowerShell: `adb logcat | Select-String -Pattern "capacitor|chromium|mediapipe|camera|apexhanddrive"`)*

### Manual APK Installation (Without USB Debugging)
1. Copy `dist/android/HandTrackingLaneGame.apk` to your phone (USB file transfer, Google Drive, etc.).
2. Open the `.apk` file on your phone.
3. If prompted, allow your file manager/browser to **Install unknown apps**.
4. Tap **Install**, then launch **Hand Tracking Lane Game** and tap **Enable Camera** → **While using the app**.

---

## Running from a Separate GitHub Account

1. Clone the repository:
   ```bash
   git clone https://github.com/atishthatei2007-debug/hand-tracking-lane-game.git
   cd hand-tracking-lane-game
   ```
   *(Fork first if you want to push changes without collaborator access.)*
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the web app (`npm run dev`) or build the Android APK (`npm run android:apk`).

---

## Camera Permissions & Controls

- **Web secure-context rule:** Browsers require `http://localhost` or `https://` for webcam access (not `file://` or `http://` LAN IPs).
- **Android WebView:** Capacitor serves the bundled app from `https://localhost`, so `navigator.mediaDevices.getUserMedia` runs in a secure context with local offline assets.
- **Permissions requested:** Only `CAMERA` (runtime-prompted when tapping **Enable Camera**) and `INTERNET` (optional fallback for CDN/fonts). No microphone, storage, or location permissions are requested.
- **Steering controls:**
  - Show **one hand** and point your **index finger** (landmark ID `8`).
  - Mirrored X coordinate zones:
    - `0.00 – 0.35`: **LEFT** lane
    - `0.35 – 0.65`: **CENTRE** lane
    - `0.65 – 1.00`: **RIGHT** lane
  - **Lost-hand hold:** Removing your hand preserves the last selected lane.
  - **Background / Back button:** Minimizing the app or pressing Back closes the Tuning drawer first, then releases the camera cleanly before exiting.
  - **Tuning:** Open **Tuning** to adjust Position Smoothing (`10%–90%`), Boundary Dead Zone (`±0.000–±0.070`), Stability Delay (`0–500 ms`), Max Vision Rate (`12–60 Hz`), Road Speed (`0–60 m/s`), and **Manual Reset to Centre**.

---

## Regenerating App Icon & Splash Assets

```bash
python scripts/generate-android-assets.py
```
Requires Python 3 with Pillow (`pip install pillow`). Outputs master icon `assets/icon-1024.png` plus all Android mipmap icons (legacy, round, adaptive foreground/background) and portrait/landscape splash screens under `android/app/src/main/res/`.

---

## Project Structure

```text
hand-tracking-lane-game/
├── index.html                        # App entry HTML + boot loader
├── capacitor.config.json             # Capacitor 7 config (appId, appName, https scheme)
├── package.json                      # Dependencies & web/Android workflow scripts
├── package-lock.json                 # Locked dependency versions
├── vite.config.js                    # Vite build config (base: './')
├── assets/
│   └── icon-1024.png                 # Master launcher icon
├── scripts/
│   ├── build-android.mjs             # Build web -> cap sync -> assembleDebug -> copy/install APK
│   └── generate-android-assets.py    # Generates mipmap icons & splash screens
├── public/
│   ├── mediapipe/wasm/               # Local MediaPipe WASM runtime (bundled uncompressed)
│   └── models/hand_landmarker.task   # Local MediaPipe Hand Landmarker float16 model
├── src/
│   ├── config.js                     # Lanes, boundaries, steering & vision defaults
│   ├── handTracker.js                # MediaPipe HandLandmarker + webcam lifecycle
│   ├── laneSteering.js               # Mirroring, EMA smoothing, hysteresis & dwell logic
│   ├── main.js                       # HUD wiring + Capacitor lifecycle/back-button hooks
│   ├── previewRenderer.js            # Mirrored camera preview + skeleton + zone overlay
│   ├── scene3d.js                    # Three.js twilight highway, car physics & camera
│   └── style.css                     # Glass HUD, safe-area insets, portrait & landscape rules
└── android/                          # Native Capacitor 7 Android project
```

---

## Troubleshooting

- **Camera permission denied (`NotAllowedError`):** On web, allow Camera in site settings and reload. On Android, open **App info → Permissions → Camera → Allow**.
- **No webcam found / Camera busy:** Close apps using the camera (Zoom, Teams, OBS, DroidCam) and tap **Enable Camera** again.
- **`adb devices` shows nothing:** Check the USB cable (must support data), switch USB mode to File Transfer/MTP, re-enable USB debugging, or install the APK manually from `dist/android/HandTrackingLaneGame.apk`.
- **`adb devices` shows `unauthorized`:** Unlock your phone and accept the *"Allow USB debugging?"* prompt.
- **First frame pause after tapping Enable Camera:** MediaPipe compiles GPU shaders during the first `detectForVideo()` call; latency stabilizes immediately afterward.
- **`npm` blocked on Windows PowerShell:** Run `npm.cmd` / `npx.cmd`.
- **Vite >500 kB chunk warning:** Expected because Three.js and MediaPipe are bundled in the main chunk; the build succeeds cleanly.
- **Dev-only `npm audit` advisory (`tar`):** `npm audit --omit=dev` reports **0 production vulnerabilities**; the `tar` advisory originates only from the dev dependency `@capacitor/cli`.
