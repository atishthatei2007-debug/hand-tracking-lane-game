# Apex Hand Drive

Real-time 3-lane car steering powered by **Google MediaPipe Hand Landmarker** (`@mediapipe/tasks-vision`) and **Three.js**.

## Run in Your Own Browser (Webcam Enabled)

Browsers require `http://localhost` (or `https://`) for webcam access.

### Option A: Zero-install (using the prebuilt `dist/` folder)

If you have Python 3 installed:

```bash
cd dist
python3 -m http.server 8000
```

Then open **http://localhost:8000** in Chrome, Edge, or Safari and click **Enable Camera**.

*(You can also drag-and-drop the `dist/` folder onto [Netlify Drop](https://app.netlify.com/drop) to get an instant `https://` link you can open on any laptop or phone.)*

### Option B: Dev server (Node.js 18+)

```bash
npm install
npm run dev
```

Then open the `http://localhost:5173` URL printed in your terminal and click **Enable Camera**.

## Controls

- Show **one hand** to your webcam and point your **index finger (landmark ID 8)**.
- Camera X coordinate is mirrored horizontally for natural steering:
  - `0.00 – 0.35`: **LEFT** lane
  - `0.35 – 0.65`: **CENTRE** lane
  - `0.65 – 1.00`: **RIGHT** lane
- Remove your hand from view to test lost-hand behaviour: the car preserves its last selected lane and never resets to `CENTRE` automatically.
- Click **Tuning** to adjust smoothing, boundary dead zone, stability delay, max vision rate, and road speed.
