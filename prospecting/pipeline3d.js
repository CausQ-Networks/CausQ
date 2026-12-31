import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";

const STAGES = [
  { id: "signal", label: "Signal", color: 0xe8895a },
  { id: "qualified", label: "Qualified", color: 0xfa651e },
  { id: "contacted", label: "Contacted", color: 0xe24b32 },
  { id: "replied", label: "Replied", color: 0xd9784a },
  { id: "booked", label: "Booked", color: 0x1f7a4d },
];

let active = null;

export function webglAvailable() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl") || canvas.getContext("experimental-webgl"));
  } catch {
    return false;
  }
}

export async function mountPipeline(host, payload) {
  disposePipeline();
  if (!host || !webglAvailable()) return false;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvas = document.createElement("canvas");
  canvas.id = "pipeline3d";
  canvas.setAttribute("aria-label", "3D pipeline of Signal through Booked");
  host.innerHTML = "";
  host.appendChild(canvas);

  const tooltip = document.createElement("div");
  tooltip.className = "pipe-tip";
  tooltip.hidden = true;
  host.appendChild(tooltip);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0xfff7f2, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xfff7f2);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
  camera.position.set(0, 1.9, 7.15);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  scene.add(new THREE.HemisphereLight(0xfff6ef, 0xf0d2c0, 0.85));
  const key = new THREE.DirectionalLight(0xffe6d4, 1.35);
  key.position.set(3.4, 6.2, 4.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 18;
  key.shadow.camera.left = -8;
  key.shadow.camera.right = 8;
  key.shadow.camera.top = 6;
  key.shadow.camera.bottom = -6;
  scene.add(key);
  const fill = new THREE.PointLight(0xfa651e, 4.5, 16);
  fill.position.set(-2.4, 2.2, 3.2);
  scene.add(fill);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(9.5, 48),
    new THREE.ShadowMaterial({ opacity: 0.16 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  const stagePoints = STAGES.map((_, i) => {
    const t = i / 4;
    return new THREE.Vector3(-4.35 + t * 8.7, 0.18 + Math.sin(t * Math.PI) * 0.18, Math.sin(t * Math.PI) * 0.42);
  });
  const curve = new THREE.CatmullRomCurve3(stagePoints, false, "catmullrom", 0.35);
  const track = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 120, 0.035, 10, false),
    new THREE.MeshPhysicalMaterial({
      color: 0xfa651e,
      emissive: 0xfa651e,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.05,
      transparent: true,
      opacity: 0.85,
    })
  );
  scene.add(track);

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = "pipe-labels";
  host.appendChild(labelRenderer.domElement);

  const stagesMeta = payload.stages || {};
  const leads = payload.leads || [];
  const stageMeshes = [];
  STAGES.forEach((stage, i) => {
    const pos = stagePoints[i];
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0xffe4d4,
      roughness: 0.18,
      metalness: 0.04,
      transmission: 0.42,
      thickness: 0.7,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      ior: 1.45,
      transparent: true,
    });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.5, 40), glass);
    pedestal.position.copy(pos);
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    pedestal.userData = { stage: stage.id, kind: "stage" };
    scene.add(pedestal);
    stageMeshes.push(pedestal);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.74, 0.034, 12, 48),
      new THREE.MeshPhysicalMaterial({
        color: stage.color,
        emissive: stage.color,
        emissiveIntensity: 0.28,
        roughness: 0.2,
        metalness: 0.1,
        clearcoat: 0.8,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(pos.x, pos.y + 0.18, pos.z);
    ring.userData = { stage: stage.id, kind: "stage" };
    scene.add(ring);
    stageMeshes.push(ring);

    const count = stage.id === "booked"
      ? (payload.bookedThisWeek ?? stagesMeta.booked ?? leads.filter((l) => l.stage === "booked").length)
      : (stagesMeta[stage.id] ?? leads.filter((l) => l.stage === stage.id).length);
    const label = document.createElement("button");
    label.type = "button";
    label.className = "pipe-label";
    label.dataset.stage = stage.id;
    label.innerHTML = `<b>${count}</b><span>${stage.label}</span>`;
    label.addEventListener("click", (event) => {
      event.stopPropagation();
      if (typeof payload.onStageClick === "function") payload.onStageClick(stage.id);
    });
    const labelObj = new CSS2DObject(label);
    labelObj.position.set(pos.x, pos.y + 0.92, pos.z);
    scene.add(labelObj);
  });

  const orbLeads = leads.slice(0, 48);
  const orbGeo = new THREE.SphereGeometry(0.11, 18, 18);
  const orbMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.18,
    metalness: 0.04,
    clearcoat: 0.9,
    transmission: 0.18,
    thickness: 0.2,
  });
  const orbs = new THREE.InstancedMesh(orbGeo, orbMat, Math.max(1, orbLeads.length));
  orbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  orbs.castShadow = true;
  orbs.count = orbLeads.length;
  scene.add(orbs);

  const trailGeo = new THREE.SphereGeometry(0.04, 10, 10);
  const trailMat = new THREE.MeshBasicMaterial({ color: 0xfa651e, transparent: true, opacity: 0.28 });
  const trails = new THREE.InstancedMesh(trailGeo, trailMat, Math.max(1, orbLeads.length * 3));
  trails.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  trails.count = orbLeads.length * 3;
  scene.add(trails);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const orbState = orbLeads.map((lead, i) => {
    const stageIndex = Math.max(0, STAGES.findIndex((s) => s.id === lead.stage));
    const peers = orbLeads.filter((item) => item.stage === lead.stage);
    const slot = Math.max(0, peers.findIndex((item) => item.id === lead.id));
    const count = Math.max(1, peers.length);
    color.setHex(STAGES[stageIndex].color);
    orbs.setColorAt(i, color);
    return {
      lead,
      stageIndex,
      angle: (slot / count) * Math.PI * 2,
      radius: 0.78 + (slot % 2) * 0.12,
      speed: 0.18 + (slot % 3) * 0.03,
    };
  });
  if (orbs.instanceColor) orbs.instanceColor.needsUpdate = true;

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.16, 0.5, 0.9);
  composer.addPass(bloom);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let raf = 0;
  let running = true;
  let visible = true;
  const clock = new THREE.Clock();

  function resize() {
    const w = host.clientWidth || 640;
    const mobile = w < 700;
    const h = mobile ? 280 : 350;
    if (mobile) camera.position.set(0, 2.2, 8.6);
    else camera.position.set(0, 1.85, 6.55);
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    labelRenderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    bloom.setSize(w, h);
  }

  function setPointer(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function hitAt(event) {
    setPointer(event);
    raycaster.setFromCamera(pointer, camera);
    const orbHits = raycaster.intersectObject(orbs, false);
    if (orbHits[0] && orbHits[0].instanceId != null) {
      return { kind: "orb", lead: orbState[orbHits[0].instanceId]?.lead };
    }
    const stageHits = raycaster.intersectObjects(stageMeshes, false);
    if (stageHits[0]) return { kind: "stage", stage: stageHits[0].object.userData.stage };
    return null;
  }

  function onMove(event) {
    const hit = hitAt(event);
    if (hit && hit.kind === "orb" && hit.lead) {
      tooltip.hidden = false;
      tooltip.innerHTML = `<b>${escapeHtml(hit.lead.name)}</b><span>${escapeHtml(hit.lead.title || "")} · ${escapeHtml(hit.lead.company || "")}</span><span>${escapeHtml(hit.lead.stage)} · score ${hit.lead.score ?? "n/a"}</span>`;
      const rect = host.getBoundingClientRect();
      tooltip.style.left = `${event.clientX - rect.left + 12}px`;
      tooltip.style.top = `${event.clientY - rect.top + 12}px`;
      canvas.style.cursor = "pointer";
    } else if (hit && hit.kind === "stage") {
      tooltip.hidden = true;
      canvas.style.cursor = "pointer";
    } else {
      tooltip.hidden = true;
      canvas.style.cursor = "default";
    }
  }

  function onClick(event) {
    const hit = hitAt(event);
    if (!hit || typeof payload.onStageClick !== "function") return;
    if (hit.kind === "stage") payload.onStageClick(hit.stage);
    if (hit.kind === "orb" && hit.lead) payload.onStageClick(hit.lead.stage);
  }

  function placeOrbs(t) {
    orbState.forEach((orb, i) => {
      const pos = stagePoints[orb.stageIndex];
      const angle = orb.angle + (reduce ? 0 : t * orb.speed);
      const ease = reduce ? 0 : Math.sin(t * 0.7 + i) * 0.03;
      dummy.position.set(
        pos.x + Math.cos(angle) * orb.radius,
        pos.y + 0.4 + ease,
        pos.z + Math.sin(angle) * orb.radius * 0.72
      );
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      orbs.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < 3; k++) {
        const trailAngle = angle - (k + 1) * 0.18;
        dummy.position.set(
          pos.x + Math.cos(trailAngle) * orb.radius,
          pos.y + 0.4,
          pos.z + Math.sin(trailAngle) * orb.radius * 0.72
        );
        dummy.scale.setScalar(0.7 - k * 0.16);
        dummy.updateMatrix();
        trails.setMatrixAt(i * 3 + k, dummy.matrix);
      }
    });
    orbs.instanceMatrix.needsUpdate = true;
    trails.instanceMatrix.needsUpdate = true;
  }

  function tick() {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    if (!visible || document.hidden) return;
    const t = clock.getElapsedTime();
    if (!reduce) {
      const baseX = 0;
      const baseY = host.clientWidth < 700 ? 2.2 : 1.85;
      camera.position.x = baseX + Math.sin(t * 0.16) * 0.12;
      camera.position.y = baseY + Math.sin(t * 0.2) * 0.04;
    }
    camera.lookAt(0, 0.22, 0.12);
    placeOrbs(t);
    composer.render();
    labelRenderer.render(scene, camera);
  }

  const io = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
  }, { threshold: 0.05 });
  io.observe(host);

  resize();
  window.addEventListener("resize", resize);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("click", onClick);
  canvas.addEventListener("pointerleave", () => {
    tooltip.hidden = true;
  });
  tick();
  if (reduce) {
    placeOrbs(0);
    composer.render();
    labelRenderer.render(scene, camera);
  }

  active = {
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("click", onClick);
      pmrem.dispose();
      renderer.dispose();
      host.innerHTML = "";
    },
  };
  return true;
}

export function disposePipeline() {
  if (active) {
    active.dispose();
    active = null;
  }
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
