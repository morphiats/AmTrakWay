import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const CAMERA_PRESETS = {
  ride: { pos: new THREE.Vector3(4.8, 3.4, 15.5), look: new THREE.Vector3(0, 1.2, -26) },
  top: { pos: new THREE.Vector3(0.5, 29, 10), look: new THREE.Vector3(0, 0, -4) },
  side: { pos: new THREE.Vector3(17.5, 3.6, 2.5), look: new THREE.Vector3(0, 1.3, -2) },
};

function createSignTexture(stationName, accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  // Sleek dark architectural sign backing
  ctx.fillStyle = '#070c18';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle top & bottom accent bars
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, canvas.width, 10);
  ctx.fillRect(0, canvas.height - 6, canvas.width, 6);

  // Station name typography
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 64px -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((stationName || 'NORTHEAST CORRIDOR').toUpperCase(), canvas.width / 2, canvas.height / 2 + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createBuildingWindowTexture(seedOffset = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let s = 1337 + seedOffset * 97;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const cols = 8;
  const rows = 28;
  const padX = 10;
  const padY = 8;
  const cellW = (canvas.width - padX * 2) / cols;
  const cellH = (canvas.height - padY * 2) / rows;

  for (let r = 1; r < rows - 1; r++) {
    const floorLitChance = rnd() > 0.25 ? 0.36 : 0.1;
    for (let c = 0; c < cols; c++) {
      if (rnd() < floorLitChance) {
        const warm = rnd() > 0.68;
        const alpha = 0.22 + rnd() * 0.55;
        ctx.fillStyle = warm
          ? `rgba(253, 224, 155, ${alpha.toFixed(2)})`
          : `rgba(147, 197, 253, ${alpha.toFixed(2)})`;
        ctx.fillRect(
          padX + c * cellW + 4,
          padY + r * cellH + 4,
          cellW - 8,
          cellH - 8
        );
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createStationPlatform(stationName, accentHex) {
  const station = new THREE.Group();
  const accentColor = new THREE.Color(accentHex);

  const deckMat = new THREE.MeshStandardMaterial({ color: 0x131c2e, roughness: 0.72, metalness: 0.25 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.7 });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.25,
    metalness: 0.5,
    transparent: true,
    opacity: 0.72,
  });
  const edgeGlowMat = new THREE.MeshBasicMaterial({ color: accentColor });
  const ceilingLightMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });

  const platformLen = 58;

  for (const side of [-1, 1]) {
    // Raised concrete/slate platform deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.05, platformLen), deckMat);
    deck.position.set(side * 5.2, 0.52, 0);
    station.add(deck);

    // Glowing safety edge strip along trackside
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, platformLen), edgeGlowMat);
    edge.position.set(side * 2.68, 1.06, 0);
    station.add(edge);

    // Glass-and-steel overhang canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.16, platformLen), canopyMat);
    canopy.position.set(side * 5.4, 5.4, 0);
    station.add(canopy);

    // Continuous architectural ceiling light strip
    const lightBar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, platformLen - 4), ceilingLightMat);
    lightBar.position.set(side * 4.5, 5.28, 0);
    station.add(lightBar);

    // Support columns along the platform
    for (let z = -22; z <= 22; z += 11) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.26, 4.4, 0.26), pillarMat);
      col.position.set(side * 6.8, 3.2, z);
      station.add(col);
    }
  }

  // Overhead gantry + glowing station name sign
  const gantry = new THREE.Mesh(new THREE.BoxGeometry(14.2, 0.28, 0.35), pillarMat);
  gantry.position.set(0, 6.9, -12);
  station.add(gantry);

  const signTex = createSignTexture(stationName, accentHex);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 1.65), signMat);
  signMesh.position.set(0, 6.9, -11.78);
  station.add(signMesh);

  station.userData = { signMesh, signTex };
  return station;
}

function createTrainConsist(accentHex) {
  const train = new THREE.Group();
  const accentColor = new THREE.Color(accentHex);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4f0,
    metalness: 0.72,
    roughness: 0.22,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.55,
    roughness: 0.35,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.6,
    roughness: 0.3,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const taillightMat = new THREE.MeshBasicMaterial({ color: 0xff2a4b });

  const carLength = 8.4;
  const carGap = 0.38;
  const carCount = 5;
  const totalSpan = carCount * carLength + (carCount - 1) * carGap;
  const startZ = -totalSpan / 2 + carLength / 2;

  for (let i = 0; i < carCount; i++) {
    const car = new THREE.Group();
    const isFront = i === 0;
    const isRear = i === carCount - 1;
    const zPos = startZ + i * (carLength + carGap);
    car.position.set(0, 0, zPos);

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.85, carLength), hullMat);
    body.position.y = 1.45;
    car.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.28, carLength - 0.15), roofMat);
    roof.position.y = 2.48;
    car.add(roof);

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.48, carLength - 0.2), darkTrimMat);
    skirt.position.y = 0.42;
    car.add(skirt);

    for (const side of [-1, 1]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, carLength - 0.5), darkTrimMat);
      band.position.set(side * 1.18, 1.66, 0);
      car.add(band);

      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, carLength - 1.1), windowMat);
      glow.position.set(side * 1.19, 1.66, 0);
      car.add(glow);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, carLength - 0.08), stripeMat);
      stripe.position.set(side * 1.19, 1.05, 0);
      car.add(stripe);
    }

    if (!isRear) {
      const coupler = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.4, carGap + 0.15), darkTrimMat);
      coupler.position.set(0, 1.35, carLength / 2 + carGap / 2);
      car.add(coupler);
    }

    if (isFront || isRear) {
      const dir = isFront ? -1 : 1;
      const noseGeo = new THREE.CylinderGeometry(0.32, 1.18, 3.1, 4);
      noseGeo.rotateY(Math.PI / 4);
      noseGeo.rotateX((dir * Math.PI) / 2);
      noseGeo.scale(1.38, 0.92, 1);

      const nose = new THREE.Mesh(noseGeo, hullMat);
      nose.position.set(0, 1.32, dir * (carLength / 2 + 1.35));
      car.add(nose);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 1.25), darkTrimMat);
      visor.position.set(0, 1.88, dir * (carLength / 2 + 0.6));
      visor.rotation.x = dir * 0.42;
      car.add(visor);

      const lightMat = isFront ? headlightMat : taillightMat;
      for (const side of [-0.55, 0.55]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.16), lightMat);
        lamp.position.set(side, 1.05, dir * (carLength / 2 + 2.45));
        car.add(lamp);
      }

      if (isFront) {
        const beamGeo = new THREE.ConeGeometry(2.8, 22, 24, 1, true);
        beamGeo.rotateX(-Math.PI / 2);
        const beamMat = new THREE.MeshBasicMaterial({
          color: 0xbae6fd,
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.set(0, 0.95, -(carLength / 2 + 13.4));
        car.add(beam);
      }
    }

    train.add(car);
  }

  return train;
}


const SKY_THEMES = {
  day: {
    sky: 0x87ceeb,
    fogDensity: 0.0042,
    ambientSky: 0xffffff,
    ambientGround: 0x64748b,
    ambientIntensity: 1.35,
    keyColor: 0xfffbeb,
    keyIntensity: 2.6,
    rimColor: 0x93c5fd,
    rimIntensity: 0.85,
    gridVisible: false,
    winAccentOpacity: 0.04,
    ground: 0x4b5563,
    trackBed: 0x64748b,
    buildingDark: 0x64748b,
    buildingMid: 0x94a3b8,
    buildingEmissiveScale: 0.04,
  },
  sunset: {
    sky: 0x6b3a52,
    fogDensity: 0.006,
    ambientSky: 0xfdba74,
    ambientGround: 0x312e81,
    ambientIntensity: 1.1,
    keyColor: 0xff9e5e,
    keyIntensity: 2.4,
    rimColor: 0xf472b6,
    rimIntensity: 1.1,
    gridVisible: false,
    winAccentOpacity: 0.12,
    ground: 0x27272a,
    trackBed: 0x334155,
    buildingDark: 0x334155,
    buildingMid: 0x475569,
    buildingEmissiveScale: 0.45,
  },
  night: {
    sky: 0x050811,
    fogDensity: 0.008,
    ambientSky: 0x93c5fd,
    ambientGround: 0x0b1120,
    ambientIntensity: 0.85,
    keyColor: 0xe0f2fe,
    keyIntensity: 2.2,
    rimColor: 0x38bdf8,
    rimIntensity: 1.4,
    gridVisible: true,
    winAccentOpacity: 0.22,
    ground: 0x070b14,
    trackBed: 0x111827,
    buildingDark: 0x0f172a,
    buildingMid: 0x162033,
    buildingEmissiveScale: 1.0,
  },
};

function applySkyTheme(env, mode) {
  if (!env || !env.scene) return;
  const t = SKY_THEMES[mode] || SKY_THEMES.night;
  const { scene, ambient, keyLight, rimLight, grid, winAccentMat } = env;

  if (scene.background?.setHex) scene.background.setHex(t.sky);
  if (scene.fog) {
    scene.fog.color.setHex(t.sky);
    scene.fog.density = t.fogDensity;
  }
  if (ambient) {
    ambient.color.setHex(t.ambientSky);
    ambient.groundColor.setHex(t.ambientGround);
    ambient.intensity = t.ambientIntensity;
  }
  if (keyLight) {
    keyLight.color.setHex(t.keyColor);
    keyLight.intensity = t.keyIntensity;
  }
  if (rimLight) {
    rimLight.color.setHex(t.rimColor);
    rimLight.intensity = t.rimIntensity;
  }
  if (grid) grid.visible = t.gridVisible;
  if (winAccentMat) winAccentMat.opacity = t.winAccentOpacity;

  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat.color) continue;
      if (mat.userData.nightColor === undefined) {
        mat.userData.nightColor = mat.color.getHex();
        mat.userData.nightEmissiveIntensity =
          typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 1;
      }
      const orig = mat.userData.nightColor;
      if (orig === 0x070b14) mat.color.setHex(t.ground);
      else if (orig === 0x111827) mat.color.setHex(t.trackBed);
      else if (orig === 0x0f172a) {
        mat.color.setHex(t.buildingDark);
        if (mat.emissive) mat.emissiveIntensity = mat.userData.nightEmissiveIntensity * t.buildingEmissiveScale;
      } else if (orig === 0x162033) {
        mat.color.setHex(t.buildingMid);
        if (mat.emissive) mat.emissiveIntensity = mat.userData.nightEmissiveIntensity * t.buildingEmissiveScale;
      }
    }
  });
}

export default function Acela3DScene({
  timeOfDay = 'night',
  cameraView = 'ride',
  accentColor = '#38bdf8',
  speedMph = 148,
  paused = false,
  stationName = 'Philadelphia 30th St',
}) {
  const envRef = useRef(null);
  const timeOfDayRef = useRef(timeOfDay);

  useEffect(() => {
    timeOfDayRef.current = timeOfDay;
    applySkyTheme(envRef.current, timeOfDay);
  }, [timeOfDay]);

  const mountRef = useRef(null);
  const stateRef = useRef({ cameraView, speedMph, paused, stationName, accentColor });
  const trainGroupRef = useRef(null);
  const stationGroupRef = useRef(null);
  const railGlowMatRef = useRef(null);

  useEffect(() => {
    stateRef.current = { cameraView, speedMph, paused, stationName, accentColor };
  }, [cameraView, speedMph, paused, stationName, accentColor]);

  // Update livery + rail color when switching trains
  useEffect(() => {
    if (railGlowMatRef.current) {
      railGlowMatRef.current.color.set(accentColor);
    }
    if (trainGroupRef.current?.parent) {
      const parent = trainGroupRef.current.parent;
      parent.remove(trainGroupRef.current);
      const nextTrain = createTrainConsist(accentColor);
      parent.add(nextTrain);
      trainGroupRef.current = nextTrain;
    }
  }, [accentColor]);

  // Update overhead station sign when next stop or livery changes
  useEffect(() => {
    const station = stationGroupRef.current;
    if (!station?.userData?.signMesh) return;
    const { signMesh, signTex } = station.userData;
    const nextTex = createSignTexture(stationName, accentColor);
    signMesh.material.map = nextTex;
    signMesh.material.needsUpdate = true;
    if (signTex) signTex.dispose();
    station.userData.signTex = nextTex;
  }, [stationName, accentColor]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050811);
    scene.fog = new THREE.FogExp2(0x050811, 0.008);

    const camera = new THREE.PerspectiveCamera(
      46,
      container.clientWidth / container.clientHeight,
      0.1,
      460
    );
    camera.position.copy(CAMERA_PRESETS.ride.pos);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.appendChild(renderer.domElement);

    // Subtle UnrealBloom pass for headlights, glowing rails, and station sign
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.42, // strength
      0.55, // radius
      0.72  // threshold
    );
    composer.addPass(bloomPass);

    const ambient = new THREE.HemisphereLight(0x93c5fd, 0x0b1120, 0.85);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.2);
    keyLight.position.set(18, 32, 20);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    rimLight.position.set(-22, 12, -25);
    scene.add(rimLight);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(460, 460),
      new THREE.MeshStandardMaterial({ color: 0x070b14, roughness: 0.9, metalness: 0.1 })
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    const grid = new THREE.GridHelper(380, 76, 0x162238, 0x0e1726);
    grid.position.y = 0.02;
    scene.add(grid);

    const bed = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.16, 380),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 })
    );
    bed.position.y = 0.08;
    scene.add(bed);

    const railGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(accentColor),
      transparent: true,
      opacity: 0.85,
    });
    railGlowMatRef.current = railGlowMat;

    for (const x of [-0.95, 0.95]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 380), railGlowMat);
      rail.position.set(x, 0.22, 0);
      scene.add(rail);
    }

    const centerStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.04, 380),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45 })
    );
    centerStrip.position.y = 0.18;
    scene.add(centerStrip);

    const SPAN = 280;
    const HALF = SPAN / 2;

    const sleepers = [];
    const sleeperGeo = new THREE.BoxGeometry(3.2, 0.08, 0.35);
    const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
    for (let z = -HALF; z < HALF; z += 2.8) {
      const m = new THREE.Mesh(sleeperGeo, sleeperMat);
      m.position.set(0, 0.16, z);
      scene.add(m);
      sleepers.push(m);
    }

    const arches = [];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });
    const archGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5 });
    for (let z = -HALF; z < HALF; z += 28) {
      const arch = new THREE.Group();
      const leftPole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 6.4, 0.22), poleMat);
      leftPole.position.set(-3.1, 3.2, 0);
      const rightPole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 6.4, 0.22), poleMat);
      rightPole.position.set(3.1, 3.2, 0);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.18, 0.18), poleMat);
      beam.position.set(0, 6.3, 0);
      const led = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.06, 0.06), archGlowMat);
      led.position.set(0, 6.18, 0);
      arch.add(leftPole, rightPole, beam, led);
      arch.position.z = z;
      scene.add(arch);
      arches.push(arch);
    }

    // 3D Station Platform that sweeps past the corridor
    const station = createStationPlatform(stationName, accentColor);
    station.position.z = -155;
    scene.add(station);
    stationGroupRef.current = station;

    // 3D Dark City Skyline (set back cleanly so buildings never clip the Ride camera)
    const buildings = [];
    const winTexA = createBuildingWindowTexture(1);
    const winTexB = createBuildingWindowTexture(2);
    const bldgMatA = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.65,
      metalness: 0.25,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: winTexA,
      emissiveIntensity: 0.9,
    });
    const bldgMatB = new THREE.MeshStandardMaterial({
      color: 0x162033,
      roughness: 0.6,
      metalness: 0.3,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: winTexB,
      emissiveIntensity: 0.85,
    });
    const winAccentMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22 });
    envRef.current = { scene, ambient, keyLight, rimLight, grid, winAccentMat };
    setTimeout(() => applySkyTheme(envRef.current, timeOfDayRef.current), 0);

    let seed = 42;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 110; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const w = 4 + rand() * 10;
      const d = 5 + rand() * 12;
      const h = 8 + Math.pow(rand(), 1.6) * 44;
      const dist = 16.5 + w / 2 + rand() * 44;
      const z = -HALF + rand() * SPAN;

      const group = new THREE.Group();
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        i % 3 === 0 ? bldgMatB : bldgMatA
      );
      mesh.position.y = h / 2;
      group.add(mesh);

      if (h > 22) {
        const crown = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.22, d + 0.08), winAccentMat);
        crown.position.y = h - 0.6;
        group.add(crown);
      }

      group.position.set(side * dist, 0, z);
      scene.add(group);
      buildings.push(group);
    }

    const train = createTrainConsist(accentColor);
    scene.add(train);
    trainGroupRef.current = train;

    // High-speed passing light streaks along the corridor
    const streaks = [];
    const streakGeo = new THREE.BoxGeometry(0.05, 0.05, 11);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 28; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const m = new THREE.Mesh(streakGeo, streakMat);
      m.position.set(
        side * (3.6 + rand() * 10.5),
        0.7 + rand() * 5.2,
        -HALF + rand() * SPAN
      );
      scene.add(m);
      streaks.push(m);
    }

    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let orbitAngle = 0.55;
    let orbitElevation = 0.28;

    const onPointerDown = (e) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onPointerMove = (e) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;
      orbitAngle -= dx * 0.006;
      orbitElevation = Math.max(0.08, Math.min(1.15, orbitElevation + dy * 0.004));
    };
    const onPointerUp = () => {
      isDragging = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const currentLook = new THREE.Vector3(0, 1.2, -26);
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const { cameraView: view, speedMph: mph, paused: isPaused } = stateRef.current;

      const worldSpeed = isPaused ? 0 : (mph / 150) * 62;
      const dz = worldSpeed * dt;

      if (dz > 0) {
        for (const m of sleepers) {
          m.position.z += dz;
          if (m.position.z > HALF) m.position.z -= SPAN;
        }
        for (const a of arches) {
          a.position.z += dz;
          if (a.position.z > HALF) a.position.z -= SPAN;
        }
        for (const b of buildings) {
          b.position.z += dz;
          if (b.position.z > HALF) b.position.z -= SPAN;
        }
        if (stationGroupRef.current) {
          stationGroupRef.current.position.z += dz;
          if (stationGroupRef.current.position.z > 150) {
            stationGroupRef.current.position.z = -240;
          }
        }
        for (const s of streaks) {
          s.position.z += dz * 1.65;
          if (s.position.z > HALF) s.position.z -= SPAN;
        }
      }

      if (trainGroupRef.current && !isPaused) {
        trainGroupRef.current.position.y = Math.sin(t * 7.5) * 0.025;
        trainGroupRef.current.rotation.z = Math.sin(t * 1.8) * 0.008;
      }

      if (view === 'orbit') {
        if (!isDragging) orbitAngle += dt * 0.34;
        const radius = 26;
        targetPos.set(
          Math.sin(orbitAngle) * Math.cos(orbitElevation) * radius,
          3.2 + Math.sin(orbitElevation) * radius * 0.85,
          Math.cos(orbitAngle) * Math.cos(orbitElevation) * radius
        );
        targetLook.set(0, 1.4, 0);
      } else {
        const preset = CAMERA_PRESETS[view] || CAMERA_PRESETS.ride;
        targetPos.copy(preset.pos);
        targetLook.copy(preset.look);
        targetPos.x += Math.sin(t * 0.55) * 0.35;
        targetPos.y += Math.cos(t * 0.45) * 0.18;
      }

      const lerpFactor = 1 - Math.exp(-4.2 * dt);
      camera.position.lerp(targetPos, lerpFactor);
      currentLook.lerp(targetLook, lerpFactor);
      camera.lookAt(currentLook);

      composer.render();
    };

    animate();

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
      composer.setSize(container.clientWidth, container.clientHeight);
      bloomPass.resolution.set(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      winTexA.dispose();
      winTexB.dispose();
      if (stationGroupRef.current?.userData?.signTex) {
        stationGroupRef.current.userData.signTex.dispose();
      }
      composer.dispose();
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
    };
  }, []);

  return <div ref={mountRef} style={{ position: 'fixed', inset: 0, cursor: 'grab' }} />;
}
