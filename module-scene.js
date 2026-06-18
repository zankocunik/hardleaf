/* module-scene.js — GLB-driven erection sequence
   Loads structure.glb, maps named groups to phases per the supplied
   assembly order, slides each into place on scroll, with callouts,
   moods, dust and soft shadows. */
(function () {
  const canvas = document.getElementById('c');
  const progressFill = document.getElementById('progress-fill');
  const pcNum = document.getElementById('pc-num');
  const pcName = document.getElementById('pc-name');
  const intro = document.getElementById('intro');
  const endCard = document.getElementById('end');
  const hintBar = document.getElementById('scroll-hint-bar');
  const leaders = document.getElementById('leaders');
  const calloutLayer = document.getElementById('callouts');
  const loading = document.getElementById('loading');

  // ---- the assembly sequence (exact order supplied) ----
  const SEQUENCE = [
    { name: 'Module-1', kind: 'module' },
    { name: 'Module-2', kind: 'module' },
    { name: 'Key-Beams_Module1-to-Module2', kind: 'beam' },
    { name: 'Key-Beams_Module2-to-Module3', kind: 'beam' },
    { name: 'Module-3', kind: 'module' },
    { name: 'Key-Beam_Module1-to-Module3', kind: 'beam' },
    { name: 'Key-Beam_Module1-to-Module4', kind: 'beam' },
    { name: 'Module4', kind: 'module' },
    { name: 'Key-Beam_Module3-to-Module4', kind: 'beam' },
    { name: 'Module5', kind: 'module' },
    { name: 'Key-Beam_Module4-to-Module5', kind: 'beam' },
    { name: 'Key-Beam_Module3-to-Module6', kind: 'beam' },
    { name: 'Module6', kind: 'module' },
  ];
  const NPHASE = SEQUENCE.length;

  function labelFor(item) {
    if (item.kind === 'module') {
      const num = (item.name.match(/(\d+)/) || [])[1] || '';
      return { tag: 'MOD', ttl: 'Module ' + String(num).padStart(2, '0'), sub: 'Prefabricated volumetric module' };
    }
    const m = item.name.match(/Module(\d+)-to-Module(\d+)/);
    const plural = /Key-Beams/.test(item.name);
    return {
      tag: 'KB',
      ttl: plural ? 'Key Beams' : 'Key Beam',
      sub: m ? ('Module ' + m[1] + '  →  Module ' + m[2]) : 'Connecting beam',
    };
  }

  // ---------- renderer ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.NoToneMapping;

  // author colors in sRGB, convert to linear for correct display
  const col = (hex) => new THREE.Color(hex).convertSRGBToLinear();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 5000);
  const lookTarget = new THREE.Vector3(0, 0, 0);

  // ---------- lights ----------
  const ambient = new THREE.AmbientLight(0xffffff, 0.5); scene.add(ambient);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x4a4a4a, 0.35); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006; sun.shadow.radius = 5;
  scene.add(sun); scene.add(sun.target);
  const rim = new THREE.DirectionalLight(0xbcd4ff, 0.25);
  rim.position.set(-1, 0.5, -1); scene.add(rim);

  // ---------- floor + contact shadow ----------
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xdedcd6, roughness: 1.0, metalness: 0.0 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  function contactTex() {
    const s = 256, cv = document.createElement('canvas'); cv.width = cv.height = s;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.40)'); g.addColorStop(0.55, 'rgba(0,0,0,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s); return new THREE.CanvasTexture(cv);
  }
  const contactMat = new THREE.MeshBasicMaterial({ map: contactTex(), transparent: true, depthWrite: false, opacity: 0.85 });
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), contactMat);
  contact.rotation.x = -Math.PI / 2; contact.position.y = 0.002; scene.add(contact);

  // ---------- materials ----------
  const moduleMat = new THREE.MeshStandardMaterial({ color: 0xc9c3b8, roughness: 0.8, metalness: 0.04 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0xd2622c, roughness: 0.62, metalness: 0.1 });

  // ---------- root ----------
  const root = new THREE.Group(); scene.add(root);

  // ---------- state ----------
  const phases = [];        // { group, item, label, anchor, restPos, approach, s, e }
  let ready = false, MODELSIZE = 1, GROUND = 0;
  const calloutEls = [];

  // ---------- easing ----------
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(t) { return 1 - Math.pow(1 - t, 3); }

  // ---------- load ----------
  const loader = new THREE.GLTFLoader();
  loader.load('assets/structure.glb', (gltf) => {
    const model = gltf.scene;
    root.add(model);

    // world bbox, recenter on origin with base at y=0
    let box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y;
    model.updateMatrixWorld(true);

    MODELSIZE = Math.max(size.x, size.y, size.z);
    const footprint = Math.max(size.x, size.z);

    // floor + contact scale
    floor.scale.set(footprint * 20, footprint * 20, 1);
    contact.scale.set(footprint * 1.25, footprint * 1.25, 1);

    // shadow camera frustum fitted to model bounding sphere (covers full footprint
    // regardless of light angle; near/far scaled to model units so nothing clips)
    const radius = 0.5 * Math.sqrt(size.x * size.x + size.y * size.y + size.z * size.z);
    const sc = sun.shadow.camera;
    const r = radius * 1.25;
    sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r;
    sc.near = radius * 0.05; sc.far = radius * 8;
    sc.updateProjectionMatrix();
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = radius * 0.02;

    // assign materials + collect phase groups
    const modelQuatInv = model.getWorldQuaternion(new THREE.Quaternion()).invert();
    SEQUENCE.forEach((item, i) => {
      const group = model.getObjectByName(item.name);
      if (!group) { console.warn('missing group', item.name); return; }
      const mat = item.kind === 'beam' ? beamMat : moduleMat;
      group.traverse(o => { if (o.isMesh) { o.material = mat; o.castShadow = true; o.receiveShadow = true; } });

      const gbox = new THREE.Box3().setFromObject(group);
      const gsize = gbox.getSize(new THREE.Vector3());
      const anchor = gbox.getCenter(new THREE.Vector3());

      // approach vector (world space)
      let approachWorld;
      if (item.kind === 'module') {
        approachWorld = new THREE.Vector3(0, MODELSIZE * 1.25, 0); // crane down from above
      } else {
        // slide in along the beam's longest horizontal axis
        const ax = Math.abs(gsize.x), az = Math.abs(gsize.z);
        const dir = ax >= az ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
        // come from the side away from origin
        const sign = (dir.x ? anchor.x : anchor.z) >= 0 ? 1 : -1;
        approachWorld = dir.multiplyScalar(sign * MODELSIZE * 0.7);
      }
      // convert world approach into the group's parent-local space (model may be rotated)
      const approach = approachWorld.clone().applyQuaternion(modelQuatInv);

      const restPos = group.position.clone();
      const [s, e] = sched(i);
      group.visible = false;
      phases.push({ group, item, label: labelFor(item), anchor, restPos, approach, s, e });
    });

    GROUND = 0;
    buildCallouts();
    frameCamera(size);
    applyTheme(currentTheme);

    ready = true;
    loading.classList.add('hidden');
    setProgress(0);
  }, undefined, (err) => {
    loading.textContent = 'Failed to load model';
    console.error(err);
  });

  // ---------- phase scheduler ----------
  const LEAD = 0.03;
  const SPAN = (0.99 - LEAD) / NPHASE;
  function sched(i) {
    const s = LEAD + i * SPAN;
    const e = Math.min(s + SPAN * 0.62, 0.999);
    return [s, e];
  }

  // ---------- camera framing ----------
  function frameCamera(size) {
    const maxDim = Math.max(size.x, size.y, size.z);
    const fitDist = (maxDim * 0.62) / Math.tan((camera.fov * Math.PI / 180) / 2);
    const d = fitDist * 0.78;
    // 3/4 elevated view
    const dir = new THREE.Vector3(0.82, 0.54, 1.0).normalize();
    lookTarget.set(0, size.y * 0.26, 0);
    camera.position.copy(dir.multiplyScalar(d)).add(lookTarget);
    camera.near = maxDim / 100; camera.far = maxDim * 20;
    camera.updateProjectionMatrix();
    camera.lookAt(lookTarget);
    sun.position.copy(new THREE.Vector3(0.6, 1.3, 0.7).multiplyScalar(maxDim)).add(lookTarget);
    sun.target.position.copy(lookTarget); sun.target.updateMatrixWorld();
  }

  // ---------- callouts ----------
  function buildCallouts() {
    phases.forEach((ph, i) => {
      const el = document.createElement('div');
      el.className = 'callout';
      el.innerHTML =
        `<span class="idx">${String(i + 1).padStart(2, '0')} / ${String(NPHASE).padStart(2, '0')}</span>` +
        `<div class="ttl"><span class="tag tag-${ph.item.kind === 'beam' ? 'beam' : 'module'}">${ph.label.tag}</span>${ph.label.ttl}</div>` +
        `<div class="sub">${ph.label.sub}</div>`;
      calloutLayer.appendChild(el);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', '3'); leaders.appendChild(line); leaders.appendChild(dot);
      calloutEls.push({ el, line, dot, ph });
    });
  }

  // ---------- themes ----------
  const THEMES = {
    paper: {
      bg: 0xffffff,
      ambient: [0xffffff, 0.72], hemi: [0xffffff, 0xdcdee6, 0.3],
      sun: [0xffffff, 0.6], rim: [0xc9d2e0, 0.16],
      floor: 0xeef0f4, module: 0x86acd0, beam: 0x6f5694,
      contact: 0.3,
    },
    powder: {
      bg: 0x7a6d8e,
      ambient: [0xe9e6f2, 0.62], hemi: [0xe2ecf6, 0x6a607f, 0.32],
      sun: [0xf6f8ff, 0.72], rim: [0xb7c7df, 0.22],
      floor: 0x6d6285, module: 0xaecbe1, beam: 0xdcecf7,
      contact: 0.4,
    },
    invert: {
      bg: 0xbcd6e6,
      ambient: [0xf0f4fb, 0.72], hemi: [0xeaf2fb, 0x9a93b4, 0.34],
      sun: [0xffffff, 0.62], rim: [0xc7b9e0, 0.2],
      floor: 0xa9c4d6, module: 0x8a78b0, beam: 0x5a4a82,
      contact: 0.5,
    },
    iris: {
      bg: 0x443a66,
      ambient: [0xc9c2e6, 0.5], hemi: [0xb9c6ec, 0x2a2348, 0.34],
      sun: [0xf2f6ff, 0.85], rim: [0x9f8fd0, 0.3],
      floor: 0x3a3158, module: 0x9ec9e0, beam: 0xe4f3fb,
      contact: 0.42,
    },
  };
  let currentTheme = 'paper';
  function applyTheme(name) {
    const t = THEMES[name]; if (!t) return;
    currentTheme = name;
    scene.background = col(t.bg);
    scene.fog = null;
    ambient.color.copy(col(t.ambient[0])); ambient.intensity = t.ambient[1];
    hemi.color.copy(col(t.hemi[0])); hemi.groundColor.copy(col(t.hemi[1])); hemi.intensity = t.hemi[2];
    sun.color.copy(col(t.sun[0])); sun.intensity = t.sun[1];
    rim.color.copy(col(t.rim[0])); rim.intensity = t.rim[1];
    floorMat.color.copy(col(t.floor));
    moduleMat.color.copy(col(t.module)); beamMat.color.copy(col(t.beam));
    contactMat.opacity = t.contact;
    document.body.setAttribute('data-theme', name);
    document.querySelectorAll('#moods button').forEach(b => b.classList.toggle('active', b.dataset.mood === name));
  }
  document.querySelectorAll('#moods button').forEach(b => b.addEventListener('click', () => applyTheme(b.dataset.mood)));
  window.addEventListener('keydown', (e) => {
    if (e.key === '1') applyTheme('paper');
    if (e.key === '2') applyTheme('powder');
    if (e.key === '3') applyTheme('invert');
    if (e.key === '4') applyTheme('iris');
  });

  // ---------- progress ----------
  let activePhase = -1, lastP = -1;
  function setProgress(p) {
    progressFill.style.width = (p * 100).toFixed(2) + '%';
    if (!ready) return;

    let ap = -1;
    for (let i = 0; i < phases.length; i++) if (p >= phases[i].s) ap = i;
    if (ap !== activePhase) {
      activePhase = ap;
      if (ap < 0) { pcNum.textContent = '00'; pcName.textContent = '—'; }
      else { pcNum.textContent = String(ap + 1).padStart(2, '0'); pcName.textContent = phases[ap].label.ttl; }
    }

    intro.style.opacity = p > 0.012 ? '0' : '1';
    if (hintBar) hintBar.classList.toggle('hidden', p > 0.02);
    endCard.classList.toggle('show', p > 0.985);

    for (let i = 0; i < phases.length; i++) {
      const ph = phases[i];
      if (p < ph.s) { if (ph.group.visible) ph.group.visible = false; continue; }
      ph.group.visible = true;
      const lt = clamp01((p - ph.s) / (ph.e - ph.s));
      const k = 1 - ease(lt);
      ph.group.position.set(
        ph.restPos.x + ph.approach.x * k,
        ph.restPos.y + ph.approach.y * k,
        ph.restPos.z + ph.approach.z * k
      );
    }
  }

  // ---------- callout projection ----------
  const _v = new THREE.Vector3();
  function updateCallouts(w, h) {
    for (let i = 0; i < calloutEls.length; i++) {
      const c = calloutEls[i];
      if (i !== activePhase) {
        c.el.classList.remove('show'); c.line.style.display = 'none'; c.dot.style.display = 'none'; continue;
      }
      _v.copy(c.ph.anchor).project(camera);
      const ax = (_v.x * 0.5 + 0.5) * w, ay = (-_v.y * 0.5 + 0.5) * h;
      if (_v.z > 1) { c.el.classList.remove('show'); c.line.style.display = 'none'; c.dot.style.display = 'none'; continue; }
      // pin card to screen edge (left or right margin) so it never overlaps structure
      const onLeft = ax < w * 0.5;
      const MARGIN = 28;
      const er = c.el.getBoundingClientRect();
      const cx = onLeft ? MARGIN : w - er.width - MARGIN;
      const cy = Math.max(64, Math.min(ay - er.height / 2, h - er.height - 90));
      c.el.style.left = cx + 'px'; c.el.style.top = cy + 'px'; c.el.classList.add('show');
      // leader line: from card edge midpoint → anchor dot on structure
      const edgeX = onLeft ? cx + er.width : cx;
      const edgeY = cy + er.height / 2;
      c.line.setAttribute('x1', edgeX); c.line.setAttribute('y1', edgeY);
      c.line.setAttribute('x2', ax); c.line.setAttribute('y2', ay);
      c.line.style.display = '';
      c.dot.setAttribute('cx', ax); c.dot.setAttribute('cy', ay); c.dot.style.display = '';
    }
  }

  // ---------- scroll / resize ----------
  function onScroll() {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const p = scrollable > 0 ? clamp01(window.scrollY / scrollable) : 0;
    if (Math.abs(p - lastP) < 0.0002) return;
    lastP = p; setProgress(p);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize); resize();

  // ---------- loop ----------
  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    renderer.render(scene, camera);
    if (ready) updateCallouts(window.innerWidth, window.innerHeight);
  }
  animate();

  window.__app = { setProgress, applyTheme };
})();
