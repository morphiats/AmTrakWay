import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const CAMERA_PRESETS = {
  ride: { pos: new THREE.Vector3(4.8, 3.4, 15.5), look: new THREE.Vector3(0, 1.2, -26) },
  top: { pos: new THREE.Vector3(0.5, 29, 10), look: new THREE.Vector3(0, 0, -4) },
  side: { pos: new THREE.Vector3(17.5, 3.6, 2.5), look: new THREE.Vector3(0, 1.3, -2) },
};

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
  const windowMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
  });
  const headlightMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });
  const taillightMat = new THREE.MeshBasicMaterial({
    color: 0xff2a4b,
  });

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

    // Main body
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.85, carLength), hullMat);
    body.position.y = 1.45;
    car.add(body);

    // Sleek roof crown
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.28, carLength - 0.15), roofMat);
    roof.position.y = 2.48;
    car.add(roof);

    // Dark undercarriage skirt & bogies
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.48, carLength - 0.2), darkTrimMat);
    skirt.position.y = 0.42;
    car.add(skirt);

    // Dark window band + glowing cabin windows (both sides)
    for (const side of [-1, 1]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, carLength - 0.5), darkTrimMat);
      band.position.set(side * 1.18, 1.66, 0);
      car.add(band);

      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, carLength - 1.1), windowMat);
      glow.position.set(side * 1.19, 1.66, 0);
      car.add(glow);

      // Accent livery stripe
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, carLength - 0.08), stripeMat);
      stripe.position.set(side * 1.19, 1.05, 0);
      car.add(stripe);
    }

    // Flexible coupler between cars
    if (!isRear) {
      const coupler = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.4, carGap + 0.15), darkTrimMat);
      coupler.position.set(0, 1.35, carLength / 2 + carGap / 2);
      car.add(coupler);
    }

    // Aerodynamic nose cone for front & rear power cars
    if (isFront || isRear) {
      const dir = isFront ? -1 : 1;
      const noseGeo = new THREE.CylinderGeometry(0.32, 1.18, 3.1, 4);
      noseGeo.rotateY(Math.PI / 4);
      noseGeo.rotateX((dir * Math.PI) / 2);
      noseGeo.scale(1.38, 0.92, 1);

      const nose = new THREE.Mesh(noseGeo, hullMat);
      nose.position.set(0, 1.32, dir * (carLength / 2 + 1.35));
      car.add(nose);

      // Windshield visor
      const visor = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 1.25), darkTrimMat);
      visor.position.set(0, 1.88, dir * (carLength / 2 + 0.6));
      visor.rotation.x = dir * 0.42;
      car.add(visor);

      // Headlights or taillights
      const lightMat = isFront ? headlightMat : taillightMat;
      for (const side of [-0.55, 0.55]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.16), lightMat);
        lamp.position.set(side, 1.05, dir * (carLength / 2 + 2.45));
        car.add(lamp);
      }

      if (isFront) {
        // Volumetric-style headlight beams sweeping the tracks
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

export default function Acela3DScene({
  cameraView = 'ride',
  accentColor = '#38bdf8',
  speedMph = 148,
  paused = false,
}) {
  const mountRef = useRef(null);
  const stateRef = useRef({ cameraView, speedMph, paused });
  const trainGroupRef = useRef(null);
  const railGlowMatRef = useRef(null);

  useEffect(() => {
    stateRef.current = { cameraView, speedMph, paused };
  }, [cameraView, speedMph, paused]);

  // Update train accent color smoothly when switching trains
  useEffect(() => {
    if (railGlowMatRef.current) {
      railGlowMatRef.current.color.set(accentColor);
    }
    if (trainGroupRef.current) {
      const parent = trainGroupRef.current.parent;
      if (parent) {
        parent.remove(trainGroupRef.current);
        const nextTrain = createTrainConsist(accentColor);
        parent.add(nextTrain);
        trainGroupRef.current = nextTrain;
      }
    }
  }, [accentColor]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050811);
    scene.fog = new THREE.FogExp2(0x050811, 0.0085);

    const camera = new THREE.PerspectiveCamera(
      46,
      container.clientWidth / container.clientHeight,
      0.1,
      420
    );
    camera.position.copy(CAMERA_PRESETS.ride.pos);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    // Lighting — crisp Apple-studio rim + cool sky fill
    const ambient = new THREE.HemisphereLight(0x93c5fd, 0x0b1120, 0.85);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.2);
    keyLight.position.set(18, 32, 20);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    rimLight.position.set(-22, 12, -25);
    scene.add(rimLight);

    // Ground plane with subtle architectural grid
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshStandardMaterial({ color: 0x070b14, roughness: 0.9, metalness: 0.1 })
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    const grid = new THREE.GridHelper(360, 72, 0x162238, 0x0e1726);
    grid.position.y = 0.02;
    scene.add(grid);

    // Glowing NEC rail bed + dual steel rails
    const bed = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.16, 360),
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
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 360), railGlowMat);
      rail.position.set(x, 0.22, 0);
      scene.add(rail);
    }

    // Center glowing telemetry guide strip
    const centerStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.04, 360),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45 })
    );
    centerStrip.position.y = 0.18;
    scene.add(centerStrip);

    // Scrolling world elements (sleepers, catenary arches, 3D city skyline)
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

    // 3D Dark City Skyline flanking the corridor
    const buildings = [];
    const bldgMatA = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65, metalness: 0.25 });
    const bldgMatB = new THREE.MeshStandardMaterial({ color: 0x162033, roughness: 0.6, metalness: 0.3 });
    const winAccentMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22 });

    let seed = 42;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 110; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = 11 + rand() * 48;
      const w = 4 + rand() * 10;
      const d = 5 + rand() * 12;
      const h = 8 + Math.pow(rand(), 1.6) * 44;
      const z = -HALF + rand() * SPAN;

      const group = new THREE.Group();
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        i % 3 === 0 ? bldgMatB : bldgMatA
      );
      mesh.position.y = h / 2;
      group.add(mesh);

      // Subtle architectural crown strip on taller towers
      if (h > 22) {
        const crown = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.22, d + 0.08), winAccentMat);
        crown.position.y = h - 0.6;
        group.add(crown);
      }

      group.position.set(side * dist, 0, z);
      scene.add(group);
      buildings.push(group);
    }

    // Add the 3D articulated Acela train
    const train = createTrainConsist(accentColor);
    scene.add(train);
    trainGroupRef.current = train;

    // Interactive drag-to-orbit support in 360° mode (or any mode)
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

      // Move corridor elements smoothly past the train (+Z)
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
      }

      // Subtle high-speed suspension micro-sway
      if (trainGroupRef.current && !isPaused) {
        trainGroupRef.current.position.y = Math.sin(t * 7.5) * 0.025;
        trainGroupRef.current.rotation.z = Math.sin(t * 1.8) * 0.008;
      }

      // Smooth damped 60fps camera transitions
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
        // Gentle cinematic breathing
        targetPos.x += Math.sin(t * 0.55) * 0.35;
        targetPos.y += Math.cos(t * 0.45) * 0.18;
      }

      const lerpFactor = 1 - Math.exp(-4.2 * dt);
      camera.position.lerp(targetPos, lerpFactor);
      currentLook.lerp(targetLook, lerpFactor);
      camera.lookAt(currentLook);

      renderer.render(scene, camera);
    };

    animate();

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
    };
  }, []);

  return <div ref={mountRef} style={{ position: 'fixed', inset: 0, cursor: 'grab' }} />;
}
