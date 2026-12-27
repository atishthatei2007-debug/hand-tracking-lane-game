import * as THREE from 'three';
import {
  DEFAULT_DRIVE_CONFIG,
  LANES,
  LANE_WORLD_X,
} from './config.js';

const ROAD_WIDTH = 11.4;
const ROAD_LENGTH = 260;
const LOOP_Z = 180;
const CAR_Z = 0;

function createAsphaltTextures() {
  const width = 1024;
  const height = 1024;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const ctx = colorCanvas.getContext('2d');

  // Deep matte asphalt base
  ctx.fillStyle = '#1f232b';
  ctx.fillRect(0, 0, width, height);

  // Subtle aggregate grain
  for (let i = 0; i < 42000; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const shade = 26 + Math.floor(Math.random() * 26);
    const alpha = 0.08 + Math.random() * 0.14;
    ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 6}, ${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle darker tire-wear tracks in all 3 lanes
  const laneCenters = [
    width * (0.5 - 3.4 / ROAD_WIDTH),
    width * 0.5,
    width * (0.5 + 3.4 / ROAD_WIDTH),
  ];
  for (const cx of laneCenters) {
    for (const offset of [-0.82, 0.82]) {
      const tx = cx + (offset / ROAD_WIDTH) * width;
      const grad = ctx.createLinearGradient(tx - 26, 0, tx + 26, 0);
      grad.addColorStop(0, 'rgba(12, 14, 18, 0)');
      grad.addColorStop(0.5, 'rgba(10, 12, 16, 0.24)');
      grad.addColorStop(1, 'rgba(12, 14, 18, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(tx - 26, 0, 52, height);
    }
  }

  // Crisp outer shoulder lines (amber on inner left/right edge for twilight pop)
  const shoulderMargin = width * (0.65 / ROAD_WIDTH);
  ctx.fillStyle = 'rgba(243, 244, 246, 0.88)';
  ctx.fillRect(shoulderMargin - 7, 0, 14, height);
  ctx.fillRect(width - shoulderMargin - 7, 0, 14, height);

  // Dashed white lane dividers between LEFT / CENTRE and CENTRE / RIGHT
  const divPositions = [
    width * (0.5 - 1.7 / ROAD_WIDTH),
    width * (0.5 + 1.7 / ROAD_WIDTH),
  ];
  const dashCount = 4;
  const period = height / dashCount;
  const dashLen = period * 0.44;
  ctx.fillStyle = 'rgba(243, 244, 246, 0.78)';
  for (const dx of divPositions) {
    for (let i = 0; i < dashCount; i++) {
      ctx.fillRect(dx - 5.5, i * period + period * 0.14, 11, dashLen);
    }
  }

  // Roughness canvas: slightly smoother on tire tracks, rougher on aggregate
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = '#efefef';
  rctx.fillRect(0, 0, 512, 512);
  for (const cx of laneCenters) {
    const rx = (cx / width) * 512;
    for (const offset of [-0.82, 0.82]) {
      const tx = rx + (offset / ROAD_WIDTH) * 512;
      const g = rctx.createLinearGradient(tx - 16, 0, tx + 16, 0);
      g.addColorStop(0, 'rgba(205, 205, 205, 0)');
      g.addColorStop(0.5, 'rgba(205, 205, 205, 0.45)');
      g.addColorStop(1, 'rgba(205, 205, 205, 0)');
      rctx.fillStyle = g;
      rctx.fillRect(tx - 16, 0, 32, 512);
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.ClampToEdgeWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(1, ROAD_LENGTH / 26);
  colorMap.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1, ROAD_LENGTH / 26);

  return { colorMap, roughnessMap };
}

function createCurbTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const stripes = 4;
  const sh = canvas.height / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#dc4a3a' : '#e5e7eb';
    ctx.fillRect(0, i * sh, 64, sh);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, ROAD_LENGTH / 14);
  tex.anisotropy = 4;
  return tex;
}

function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 256, 20, 128, 256, 220);
  grad.addColorStop(0, 'rgba(4, 6, 10, 0.72)');
  grad.addColorStop(0.55, 'rgba(4, 6, 10, 0.34)');
  grad.addColorStop(1, 'rgba(4, 6, 10, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);
  return new THREE.CanvasTexture(canvas);
}

function createHeadlightPoolTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 512, 0, 0);
  grad.addColorStop(0, 'rgba(255, 244, 214, 0.38)');
  grad.addColorStop(0.55, 'rgba(255, 232, 185, 0.14)');
  grad.addColorStop(1, 'rgba(255, 232, 185, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(96, 512);
  ctx.lineTo(160, 512);
  ctx.lineTo(248, 0);
  ctx.lineTo(8, 0);
  ctx.closePath();
  ctx.fill();
  return new THREE.CanvasTexture(canvas);
}

/**
 * Twilight alpine expressway rendered in Three.js.
 * Runs its own `requestAnimationFrame` loop completely independent from
 * MediaPipe hand inference.
 */
export class HighwayScene3D {
  constructor(container) {
    this.container = container;
    this.roadSpeed = DEFAULT_DRIVE_CONFIG.roadSpeed;
    this.isPaused = false;

    this.targetLane = LANES.CENTRE;
    this.pendingLane = null;
    this.pendingProgress = 0;

    // Smooth critically-damped lateral car physics
    this.carX = LANE_WORLD_X[LANES.CENTRE];
    this.carVelX = 0;
    this.carRoll = 0;
    this.carYaw = 0;
    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.distance = 0;

    this.cameraX = 0;
    this.cameraBank = 0;
    this.rafHandle = null;
    this.lastFrameTime = 0;
    this.elapsedTime = 0;

    // Rolling FPS telemetry
    this._fpsFrames = 0;
    this._fpsWindowStart = performance.now();
    this.renderFps = 0;

    this._onBeforeFrame = null;
    this._scrollingProps = [];
    this._lampPosts = [];
    this._trees = [];
    this._frontWheelPivots = [];
    this._wheelSpinMeshes = [];
    this._leftSignals = [];
    this._rightSignals = [];

    this._initRenderer();
    this._initScene();
    this._buildSkyAndLighting();
    this._buildRoad();
    this._buildMountainsAndTerrain();
    this._buildRoadsideProps();
    this._buildLaneIndicators();
    this._buildCar();

    this._handleResize = this.resize.bind(this);
    window.addEventListener('resize', this._handleResize);
    this.resize();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.container.appendChild(this.renderer.domElement);
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x1f2839, 0.0086);

    this.camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 450);
    this.camera.position.set(0, 4.1, 9.6);
    this.camera.lookAt(0, 1.0, -14);
  }

  _buildSkyAndLighting() {
    // Smooth twilight gradient sky dome (no flat box, no cliché purple)
    const skyGeo = new THREE.SphereGeometry(280, 32, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#0c1729') },
        midColor: { value: new THREE.Color('#213652') },
        horizonColor: { value: new THREE.Color('#e08a58') },
        sunDir: { value: new THREE.Vector3(0, 0.095, -1).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(col, topColor, smoothstep(0.18, 0.72, h));
          float sunDot = max(dot(dir, sunDir), 0.0);
          col += vec3(1.0, 0.76, 0.48) * pow(sunDot, 22.0) * 0.42;
          col += vec3(1.0, 0.92, 0.78) * pow(sunDot, 360.0) * 0.95;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(skyMesh);

    // Subtle cool sky / warm ground hemisphere fill
    const hemi = new THREE.HemisphereLight(0x8baad6, 0x3b3532, 0.95);
    this.scene.add(hemi);

    // Warm low sunset key light from ahead-left
    const sunLight = new THREE.DirectionalLight(0xffbe86, 1.65);
    sunLight.position.set(-14, 18, -48);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 120;
    sunLight.shadow.camera.left = -18;
    sunLight.shadow.camera.right = 18;
    sunLight.shadow.camera.top = 18;
    sunLight.shadow.camera.bottom = -18;
    sunLight.shadow.bias = -0.0005;
    this.scene.add(sunLight);

    // Subtle cool rim fill from behind-right to sculpt the GT coupe bodywork
    const rimLight = new THREE.DirectionalLight(0x7aa4d6, 0.7);
    rimLight.position.set(12, 10, 22);
    this.scene.add(rimLight);
  }

  _buildRoad() {
    const { colorMap, roughnessMap } = createAsphaltTextures();
    this.roadColorMap = colorMap;
    this.roadRoughnessMap = roughnessMap;

    const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, ROAD_LENGTH);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMat = new THREE.MeshStandardMaterial({
      map: colorMap,
      roughnessMap,
      roughness: 0.78,
      metalness: 0.08,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.set(0, 0, -ROAD_LENGTH / 2 + 26);
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);

    // Red/white apex curbs flanking both road edges
    this.curbTexture = createCurbTexture();
    const curbGeo = new THREE.BoxGeometry(0.46, 0.14, ROAD_LENGTH);
    const curbMat = new THREE.MeshStandardMaterial({
      map: this.curbTexture,
      roughness: 0.65,
      metalness: 0.05,
    });
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(side * (ROAD_WIDTH / 2 + 0.22), 0.06, -ROAD_LENGTH / 2 + 26);
      curb.receiveShadow = true;
      this.scene.add(curb);
    }

    // Steel W-beam guardrails
    const railGeo = new THREE.BoxGeometry(0.14, 0.34, ROAD_LENGTH);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x9aa4b2,
      roughness: 0.42,
      metalness: 0.65,
    });
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(side * (ROAD_WIDTH / 2 + 0.92), 0.68, -ROAD_LENGTH / 2 + 26);
      this.scene.add(rail);
    }

    // Ground shoulder terrain stretching wide into fog
    const groundGeo = new THREE.PlaneGeometry(260, ROAD_LENGTH + 40);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x161c22,
      roughness: 0.96,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.set(0, -0.06, -ROAD_LENGTH / 2 + 20);
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  _buildMountainsAndTerrain() {
    const ridgeMatNear = new THREE.MeshStandardMaterial({
      color: 0x1b2636,
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
    });
    const ridgeMatFar = new THREE.MeshStandardMaterial({
      color: 0x253245,
      roughness: 0.98,
      metalness: 0.0,
      flatShading: true,
    });

    // Distant silhouette peaks for parallax framing
    const peakConfigs = [
      { x: -58, z: -135, r: 44, h: 42, far: true },
      { x: -34, z: -150, r: 36, h: 32, far: true },
      { x: -24, z: -98, r: 24, h: 20, far: false },
      { x: 56, z: -130, r: 46, h: 45, far: true },
      { x: 30, z: -146, r: 34, h: 30, far: true },
      { x: 26, z: -102, r: 22, h: 18, far: false },
    ];
    for (const p of peakConfigs) {
      const geo = new THREE.ConeGeometry(p.r, p.h, 7);
      const mesh = new THREE.Mesh(geo, p.far ? ridgeMatFar : ridgeMatNear);
      mesh.position.set(p.x, p.h / 2 - 2, p.z);
      mesh.rotation.y = p.x * 0.13;
      this.scene.add(mesh);
    }
  }

  _buildRoadsideProps() {
    const postGeo = new THREE.BoxGeometry(0.12, 0.78, 0.12);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x5c6470,
      roughness: 0.55,
      metalness: 0.5,
    });
    const reflectorGeo = new THREE.BoxGeometry(0.14, 0.12, 0.14);
    const reflectorMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

    const poleGeo = new THREE.CylinderGeometry(0.06, 0.09, 6.2, 8);
    const armGeo = new THREE.BoxGeometry(1.75, 0.09, 0.1);
    const bulbGeo = new THREE.BoxGeometry(0.45, 0.07, 0.18);
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x3b424f,
      roughness: 0.45,
      metalness: 0.72,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd7a1 });

    // Guardrail posts + amber delineator reflectors
    const postCount = 24;
    const postSpacing = LOOP_Z / postCount;
    for (let i = 0; i < postCount; i++) {
      const z = -LOOP_Z + i * postSpacing + 22;
      for (const side of [-1, 1]) {
        const group = new THREE.Group();
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.y = 0.39;
        group.add(post);

        if (i % 2 === 0) {
          const ref = new THREE.Mesh(reflectorGeo, reflectorMat);
          ref.position.set(-side * 0.04, 0.78, 0);
          group.add(ref);
        }

        group.position.set(side * (ROAD_WIDTH / 2 + 1.02), 0, z);
        this.scene.add(group);
        this._scrollingProps.push(group);
      }
    }

    // Highway streetlamps
    const lampCount = 7;
    const lampSpacing = LOOP_Z / lampCount;
    for (let i = 0; i < lampCount; i++) {
      const z = -LOOP_Z + i * lampSpacing + 18;
      for (const side of [-1, 1]) {
        const lamp = new THREE.Group();
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 3.1;
        lamp.add(pole);

        const arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(-side * 0.82, 6.1, 0);
        lamp.add(arm);

        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(-side * 1.48, 6.02, 0);
        lamp.add(bulb);

        lamp.position.set(side * (ROAD_WIDTH / 2 + 1.5), 0, z);
        this.scene.add(lamp);
        this._lampPosts.push(lamp);
      }
    }

    // Stylized alpine pine trees flanking the highway
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.4, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.95 });
    const leafGeo1 = new THREE.ConeGeometry(1.6, 3.2, 7);
    const leafGeo2 = new THREE.ConeGeometry(1.2, 2.7, 7);
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x1c352d,
      roughness: 0.92,
      flatShading: true,
    });

    const treeCount = 16;
    const treeSpacing = LOOP_Z / treeCount;
    for (let i = 0; i < treeCount; i++) {
      for (const side of [-1, 1]) {
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 0.7;
        tree.add(trunk);

        const c1 = new THREE.Mesh(leafGeo1, leafMat);
        c1.position.y = 2.6;
        tree.add(c1);

        const c2 = new THREE.Mesh(leafGeo2, leafMat);
        c2.position.y = 4.3;
        tree.add(c2);

        const scale = 0.85 + ((i * 37 + (side > 0 ? 11 : 3)) % 10) * 0.06;
        tree.scale.setScalar(scale);

        const jitterX = ((i * 19 + (side > 0 ? 5 : 2)) % 9) * 1.1;
        const z = -LOOP_Z + i * treeSpacing + ((side > 0 ? 4 : 0)) + 16;
        tree.position.set(side * (ROAD_WIDTH / 2 + 4.8 + jitterX), -0.05, z);
        this.scene.add(tree);
        this._trees.push(tree);
      }
    }
  }

  _buildLaneIndicators() {
    // Subtle luminous projected carpet marking the confirmed target lane ahead
    const ribbonGeo = new THREE.PlaneGeometry(2.65, 22);
    ribbonGeo.rotateX(-Math.PI / 2);

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 512, 0, 0);
    grad.addColorStop(0, 'rgba(34, 197, 94, 0.30)');
    grad.addColorStop(0.55, 'rgba(34, 197, 94, 0.12)');
    grad.addColorStop(1, 'rgba(34, 197, 94, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 512);
    // Subtle crisp edge rails
    ctx.fillStyle = 'rgba(74, 222, 128, 0.45)';
    ctx.fillRect(4, 0, 5, 512);
    ctx.fillRect(119, 0, 5, 512);

    const activeTex = new THREE.CanvasTexture(canvas);
    this.activeLaneMat = new THREE.MeshBasicMaterial({
      map: activeTex,
      transparent: true,
      depthWrite: false,
    });
    this.activeLaneRibbon = new THREE.Mesh(ribbonGeo, this.activeLaneMat);
    this.activeLaneRibbon.position.set(0, 0.025, -12.5);
    this.scene.add(this.activeLaneRibbon);

    // Amber subtle indicator for pending dwell lane
    const pCanvas = document.createElement('canvas');
    pCanvas.width = 128;
    pCanvas.height = 512;
    const pctx = pCanvas.getContext('2d');
    const pgrad = pctx.createLinearGradient(0, 512, 0, 0);
    pgrad.addColorStop(0, 'rgba(245, 158, 11, 0.24)');
    pgrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    pctx.fillStyle = pgrad;
    pctx.fillRect(0, 0, 128, 512);

    this.pendingLaneMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(pCanvas),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.pendingLaneRibbon = new THREE.Mesh(ribbonGeo, this.pendingLaneMat);
    this.pendingLaneRibbon.position.set(0, 0.03, -12.5);
    this.scene.add(this.pendingLaneRibbon);
  }

  _buildCar() {
    this.carGroup = new THREE.Group();
    this.carBodyGroup = new THREE.Group();
    this.carGroup.add(this.carBodyGroup);

    // Grounded contact shadow beneath the coupe
    const shadowGeo = new THREE.PlaneGeometry(3.2, 6.2);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.03;
    this.carGroup.add(shadow);

    // Headlight pool cast on the asphalt
    const poolGeo = new THREE.PlaneGeometry(5.6, 16);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: createHeadlightPoolTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const headlightPool = new THREE.Mesh(poolGeo, poolMat);
    headlightPool.position.set(0, 0.04, -10.2);
    this.carGroup.add(headlightPool);

    // Paint & trim materials (Sleek metallic arctic silver / warm pearl coupe)
    const bodyPaint = new THREE.MeshStandardMaterial({
      color: 0xe6eaf0,
      metalness: 0.72,
      roughness: 0.24,
    });
    const darkTrim = new THREE.MeshStandardMaterial({
      color: 0x16191f,
      metalness: 0.35,
      roughness: 0.62,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x121b28,
      metalness: 0.9,
      roughness: 0.08,
    });
    const accentAmber = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      metalness: 0.5,
      roughness: 0.3,
    });

    // Main lower sculpted body
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.56, 4.46), bodyPaint);
    lowerBody.position.set(0, 0.64, 0);
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    this.carBodyGroup.add(lowerBody);

    // Side skirt / dark rocker splitter
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 4.62), darkTrim);
    splitter.position.set(0, 0.34, -0.02);
    this.carBodyGroup.add(splitter);

    // Slightly sloped sculpted front hood
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 1.55), bodyPaint);
    hood.position.set(0, 0.88, -1.25);
    hood.rotation.x = 0.09;
    hood.castShadow = true;
    this.carBodyGroup.add(hood);

    // Subtle hood racing accent stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 4.42), accentAmber);
    stripe.position.set(0, 0.99, -0.02);
    stripe.visible = false;
    this.carBodyGroup.add(stripe);

    // Cabin / greenhouse
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.54, 2.02), glassMat);
    cabin.position.set(0, 1.15, 0.24);
    cabin.castShadow = true;
    this.carBodyGroup.add(cabin);

    // Painted roof cap
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.09, 1.52), bodyPaint);
    roof.position.set(0, 1.43, 0.32);
    roof.castShadow = true;
    this.carBodyGroup.add(roof);

    // Rear deck + ducktail wing spoiler
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.2, 0.95), bodyPaint);
    deck.position.set(0, 0.9, 1.65);
    deck.castShadow = true;
    this.carBodyGroup.add(deck);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.06, 0.32), darkTrim);
    wing.position.set(0, 1.18, 2.08);
    wing.rotation.x = -0.14;
    wing.castShadow = true;
    this.carBodyGroup.add(wing);

    for (const sx of [-0.62, 0.62]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.16), darkTrim);
      strut.position.set(sx, 1.06, 2.04);
      this.carBodyGroup.add(strut);
    }

    // Side mirrors
    for (const sx of [-1.06, 1.06]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.18), bodyPaint);
      mirror.position.set(sx, 1.0, -0.58);
      this.carBodyGroup.add(mirror);
    }

    // Rear diffuser + dual exhaust tips
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.18, 0.16), darkTrim);
    diffuser.position.set(0, 0.38, 2.22);
    this.carBodyGroup.add(diffuser);

    const pipeGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.18, 12);
    pipeGeo.rotateX(Math.PI / 2);
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      metalness: 0.95,
      roughness: 0.18,
    });
    for (const px of [-0.52, 0.52]) {
      const pipe = new THREE.Mesh(pipeGeo, chromeMat);
      pipe.position.set(px, 0.38, 2.26);
      this.carBodyGroup.add(pipe);
    }

    // Rear full-width LED tail light bar
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.085, 0.06), tailMat);
    tailBar.position.set(0, 0.78, 2.23);
    this.carBodyGroup.add(tailBar);

    const tailGlowMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.25,
    });
    const tailGlow = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.2, 0.04), tailGlowMat);
    tailGlow.position.set(0, 0.78, 2.25);
    this.carBodyGroup.add(tailGlow);

    // Amber turn signals (blink during lane transitions / pending dwell)
    const signalLeftMat = new THREE.MeshBasicMaterial({ color: 0x3b2a10 });
    const signalRightMat = new THREE.MeshBasicMaterial({ color: 0x3b2a10 });

    const leftRearSignal = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.07), signalLeftMat);
    leftRearSignal.position.set(-0.78, 0.66, 2.235);
    this.carBodyGroup.add(leftRearSignal);
    const leftMirrorSignal = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.06), signalLeftMat);
    leftMirrorSignal.position.set(-1.12, 1.0, -0.49);
    this.carBodyGroup.add(leftMirrorSignal);
    this._leftSignals.push(signalLeftMat);

    const rightRearSignal = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.07), signalRightMat);
    rightRearSignal.position.set(0.78, 0.66, 2.235);
    this.carBodyGroup.add(rightRearSignal);
    const rightMirrorSignal = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.06), signalRightMat);
    rightMirrorSignal.position.set(1.12, 1.0, -0.49);
    this.carBodyGroup.add(rightMirrorSignal);
    this._rightSignals.push(signalRightMat);

    // Front LED headlights
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf });
    for (const hx of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.06), headMat);
      hl.position.set(hx, 0.7, -2.23);
      this.carBodyGroup.add(hl);
    }

    // 4 detailed wheels (front pair pivots for visible steering)
    const tireGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 20);
    tireGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x111317,
      roughness: 0.85,
      metalness: 0.05,
    });
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.3, 12);
    rimGeo.rotateZ(Math.PI / 2);
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xc2c8d4,
      metalness: 0.88,
      roughness: 0.22,
    });
    const spokeGeo = new THREE.BoxGeometry(0.31, 0.05, 0.42);
    const caliperMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.4,
      metalness: 0.5,
    });
    const caliperGeo = new THREE.BoxGeometry(0.08, 0.14, 0.16);

    const wheelCoords = [
      { x: -1.0, z: -1.36, front: true },
      { x: 1.0, z: -1.36, front: true },
      { x: -1.0, z: 1.38, front: false },
      { x: 1.0, z: 1.38, front: false },
    ];

    for (const wc of wheelCoords) {
      const pivot = new THREE.Group();
      pivot.position.set(wc.x, 0.38, wc.z);

      const spinGroup = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = true;
      spinGroup.add(tire);

      const rim = new THREE.Mesh(rimGeo, rimMat);
      spinGroup.add(rim);

      for (let s = 0; s < 3; s++) {
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.rotation.x = (s * Math.PI) / 3;
        spinGroup.add(spoke);
      }

      const caliper = new THREE.Mesh(caliperGeo, caliperMat);
      caliper.position.set(wc.x < 0 ? 0.08 : -0.08, 0.04, 0.18);
      pivot.add(caliper);

      pivot.add(spinGroup);
      this.carGroup.add(pivot);

      this._wheelSpinMeshes.push(spinGroup);
      if (wc.front) {
        this._frontWheelPivots.push(pivot);
      }
    }

    this.carGroup.position.set(this.carX, 0, CAR_Z);
    this.scene.add(this.carGroup);
  }

  setTargetLane(lane) {
    if (Object.prototype.hasOwnProperty.call(LANE_WORLD_X, lane)) {
      this.targetLane = lane;
    }
  }

  setPendingLane(lane, progress = 0) {
    this.pendingLane = lane;
    this.pendingProgress = progress;
  }

  setRoadSpeed(speed) {
    this.roadSpeed = Math.max(0, Math.min(70, speed));
  }

  setPaused(paused) {
    this.isPaused = Boolean(paused);
  }

  setBeforeFrameCallback(fn) {
    this._onBeforeFrame = fn;
  }

  start() {
    if (this.rafHandle !== null) return;
    this.lastFrameTime = performance.now();
    this._fpsWindowStart = this.lastFrameTime;
    const tick = (now) => {
      this.rafHandle = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this.elapsedTime += dt;

      if (typeof this._onBeforeFrame === 'function') {
        this._onBeforeFrame(now, dt);
      }

      this._update(dt, now);
      this.renderer.render(this.scene, this.camera);

      // Update rolling render FPS every 400ms
      this._fpsFrames += 1;
      const win = now - this._fpsWindowStart;
      if (win >= 400) {
        this.renderFps = (this._fpsFrames * 1000) / win;
        this._fpsFrames = 0;
        this._fpsWindowStart = now;
      }
    };
    this.rafHandle = requestAnimationFrame(tick);
  }

  stop() {
    if (this.rafHandle !== null) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  dispose() {
    this.stop();
    window.removeEventListener('resize', this._handleResize);
    const disposedGeos = new Set();
    const disposedMats = new Set();
    const disposedTex = new Set();
    this.scene.traverse((obj) => {
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        obj.geometry.dispose();
        disposedGeos.add(obj.geometry);
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (disposedMats.has(mat)) continue;
          for (const key of ['map', 'roughnessMap', 'normalMap', 'metalnessMap', 'emissiveMap']) {
            if (mat[key] && !disposedTex.has(mat[key])) {
              mat[key].dispose();
              disposedTex.add(mat[key]);
            }
          }
          mat.dispose();
          disposedMats.add(mat);
        }
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  _update(dt, nowMs) {
    const effectiveSpeed = this.isPaused ? 0 : this.roadSpeed;
    const dz = effectiveSpeed * dt;
    this.distance += dz;

    // 1. Scroll road textures seamlessly
    this.roadColorMap.offset.y += dz / 26;
    this.roadRoughnessMap.offset.y += dz / 26;
    this.curbTexture.offset.y += dz / 14;

    // 2. Recycle roadside props along Z
    const recycle = (arr) => {
      for (const obj of arr) {
        obj.position.z += dz;
        if (obj.position.z > 24) {
          obj.position.z -= LOOP_Z;
        }
      }
    };
    recycle(this._scrollingProps);
    recycle(this._lampPosts);
    recycle(this._trees);

    // 3. Critically-damped spring-damper lateral car steering animation
    const targetX = LANE_WORLD_X[this.targetLane];
    const stiffness = 34.0;
    const damping = 11.4; // slightly overdamped / critically damped feel
    const errorX = targetX - this.carX;
    const accelX = errorX * stiffness - this.carVelX * damping;
    this.carVelX += accelX * dt;
    this.carX += this.carVelX * dt;

    // Coupled yaw (nose pointing into lane change) & body roll
    const targetYaw = THREE.MathUtils.clamp(-this.carVelX * 0.042, -0.22, 0.22);
    const targetRoll = THREE.MathUtils.clamp(this.carVelX * 0.022, -0.09, 0.09);
    const targetSteer = THREE.MathUtils.clamp(-this.carVelX * 0.068, -0.34, 0.34);

    this.carYaw = THREE.MathUtils.lerp(this.carYaw, targetYaw, 1 - Math.exp(-14 * dt));
    this.carRoll = THREE.MathUtils.lerp(this.carRoll, targetRoll, 1 - Math.exp(-12 * dt));
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, targetSteer, 1 - Math.exp(-16 * dt));

    this.carGroup.position.x = this.carX;
    this.carGroup.rotation.y = this.carYaw;

    // Subtle vertical micro-suspension bounce when driving
    const bounce =
      effectiveSpeed > 0.5
        ? Math.sin(this.elapsedTime * 11.5) * 0.011 + Math.sin(this.elapsedTime * 23.0) * 0.004
        : 0;
    this.carBodyGroup.position.y = bounce;
    this.carBodyGroup.rotation.z = this.carRoll;
    this.carBodyGroup.rotation.x = THREE.MathUtils.clamp(Math.abs(this.carVelX) * 0.004, 0, 0.025);

    // 4. Wheel spin & front wheel steering pivot
    this.wheelSpin += (effectiveSpeed / 0.38) * dt;
    for (const w of this._wheelSpinMeshes) {
      w.rotation.x = -this.wheelSpin;
    }
    for (const pivot of this._frontWheelPivots) {
      pivot.rotation.y = this.steerAngle;
    }

    // 5. Turn-signal blinkers during active lane switch or pending dwell
    const movingDir =
      Math.abs(errorX) > 0.22
        ? Math.sign(errorX)
        : this.pendingLane && this.pendingLane !== this.targetLane
          ? Math.sign(LANE_WORLD_X[this.pendingLane] - LANE_WORLD_X[this.targetLane])
          : 0;
    const blinkOn = Math.floor(nowMs / 170) % 2 === 0;
    const leftColor = movingDir < 0 && blinkOn ? 0xffb020 : 0x3b2a10;
    const rightColor = movingDir > 0 && blinkOn ? 0xffb020 : 0x3b2a10;
    for (const m of this._leftSignals) m.color.setHex(leftColor);
    for (const m of this._rightSignals) m.color.setHex(rightColor);

    // 6. Road lane guide ribbons
    this.activeLaneRibbon.position.x = THREE.MathUtils.lerp(
      this.activeLaneRibbon.position.x,
      targetX,
      1 - Math.exp(-10 * dt)
    );
    if (this.pendingLane && this.pendingLane !== this.targetLane && this.pendingProgress > 0) {
      this.pendingLaneRibbon.position.x = LANE_WORLD_X[this.pendingLane];
      this.pendingLaneMat.opacity = 0.25 + this.pendingProgress * 0.65;
    } else {
      this.pendingLaneMat.opacity = THREE.MathUtils.lerp(
        this.pendingLaneMat.opacity,
        0,
        1 - Math.exp(-12 * dt)
      );
    }

    // 7. Smooth chase camera following with subtle banking
    this.cameraX = THREE.MathUtils.lerp(this.cameraX, this.carX * 0.48, 1 - Math.exp(-5.5 * dt));
    this.cameraBank = THREE.MathUtils.lerp(
      this.cameraBank,
      -this.carVelX * 0.0055,
      1 - Math.exp(-7 * dt)
    );
    this.camera.position.x = this.cameraX;
    this.camera.position.y = 4.05 + bounce * 0.4;
    this.camera.lookAt(this.carX * 0.56, 1.05, -14);
    this.camera.rotation.z = this.cameraBank;
  }
}
