const THREE_URL = "three";
const BLOOM_URL = "three/addons/postprocessing/UnrealBloomPass.js";
const COMPOSER_URL = "three/addons/postprocessing/EffectComposer.js";
const RENDER_URL = "three/addons/postprocessing/RenderPass.js";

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

  const THREE = await import(THREE_URL);
  const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }] = await Promise.all([
    import(COMPOSER_URL),
    import(RENDER_URL),
    import(BLOOM_URL),
  ]);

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

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0xfff7f2, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xfff7f2);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  camera.position.set(0, 3.1, 8.4);

  scene.add(new THREE.AmbientLight(0xfff4ee, 0.95));
  const key = new THREE.DirectionalLight(0xffe0cc, 1.15);
  key.position.set(4, 8, 6);
  scene.add(key);
  const fill = new THREE.PointLight(0xfa651e, 8, 24);
  fill.position.set(-3, 3, 4);
  scene.add(fill);

  const stageX = STAGES.map((_, i) => -6 + i * 3);
  const stageMeshes = [];
  STAGES.forEach((stage, i) => {
    const geo = new THREE.CylinderGeometry(0.72 - i * 0.06, 0.92 - i * 0.05, 0.28, 32);
    const mat = new THREE.MeshStandardMaterial({
      color: stage.color,
      roughness: 0.35,
      metalness: 0.08,
      emissive: stage.color,
      emissiveIntensity: 0.18,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(stageX[i], 0, 0);
    mesh.userData = { stage: stage.id, label: stage.label };
    scene.add(mesh);
    stageMeshes.push(mesh);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.05 - i * 0.05, 0.035, 12, 48),
      new THREE.MeshBasicMaterial({ color: stage.color, transparent: true, opacity: 0.55 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(stageX[i], 0.02, 0);
    scene.add(ring);
  });

  const curve = new THREE.CatmullRomCurve3(
    stageX.map((x, i) => new THREE.Vector3(x, 0.55 + Math.sin(i) * 0.12, 0))
  );
  const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 80, 0.055, 8, false),
    new THREE.MeshBasicMaterial({ color: 0xfa651e, transparent: true, opacity: 0.7 })
  );
  scene.add(tube);

  const leads = payload.leads || [];
  const particles = [];
  leads.forEach((lead, i) => {
    const stageIndex = Math.max(0, STAGES.findIndex((s) => s.id === lead.stage));
    const color = STAGES[stageIndex].color;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.16 + ((lead.score || 40) / 320), 18, 18),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.45,
        roughness: 0.25,
      })
    );
    const lane = ((i % 5) - 2) * 0.34;
    mesh.position.set(stageX[stageIndex] + ((i % 3) - 1) * 0.16, 0.62 + (i % 4) * 0.14, lane);
    mesh.userData = { lead, stageIndex, lane, phase: i * 0.37 };
    scene.add(mesh);
    particles.push(mesh);
  });

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.18, 0.55, 0.92);
  composer.addPass(bloom);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let hover = null;
  let raf = 0;
  let running = true;
  let visible = true;
  const clock = new THREE.Clock();

  function resize() {
    const w = host.clientWidth || 640;
    const h = Math.max(280, Math.min(480, Math.round(w * 0.46)));
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    bloom.setSize(w, h);
  }

  function setPointer(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function onMove(event) {
    setPointer(event);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(particles, false);
    hover = hits[0] ? hits[0].object : null;
    if (hover) {
      const lead = hover.userData.lead;
      tooltip.hidden = false;
      tooltip.innerHTML = `<b>${escapeHtml(lead.name)}</b><span>${escapeHtml(lead.title || "")} · ${escapeHtml(lead.company || "")}</span><span>${escapeHtml(lead.stage)} · score ${lead.score ?? "n/a"}</span>`;
      const rect = host.getBoundingClientRect();
      tooltip.style.left = `${event.clientX - rect.left + 12}px`;
      tooltip.style.top = `${event.clientY - rect.top + 12}px`;
      canvas.style.cursor = "pointer";
    } else {
      tooltip.hidden = true;
      canvas.style.cursor = "default";
    }
  }

  function tick() {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    if (!visible || document.hidden) return;
    const t = clock.getElapsedTime();
    if (!reduce) {
      camera.position.x = Math.sin(t * 0.18) * 0.55;
      camera.position.y = 3.1 + Math.sin(t * 0.22) * 0.1;
      camera.lookAt(0, 0.3, 0);
      particles.forEach((mesh) => {
        const next = Math.min(4, mesh.userData.stageIndex + 0.15);
        const x = THREE.MathUtils.lerp(stageX[mesh.userData.stageIndex], stageX[next] || stageX[4], 0.08);
        mesh.position.x = x + Math.sin(t * 0.8 + mesh.userData.phase) * 0.08;
        mesh.position.y = 0.55 + Math.sin(t * 1.1 + mesh.userData.phase) * 0.08;
        mesh.rotation.y += 0.01;
      });
      stageMeshes.forEach((mesh, i) => {
        mesh.position.y = Math.sin(t * 0.7 + i) * 0.04;
      });
    } else {
      camera.lookAt(0, 0.3, 0);
    }
    composer.render();
  }

  const io = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
  }, { threshold: 0.05 });
  io.observe(host);

  const onVis = () => {
    if (!document.hidden && visible && !reduce) clock.getDelta();
  };

  resize();
  window.addEventListener("resize", resize);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerleave", () => {
    tooltip.hidden = true;
  });
  document.addEventListener("visibilitychange", onVis);
  tick();
  if (reduce) composer.render();

  active = {
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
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
