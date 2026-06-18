/* flow-scene.js — one continuous erection sequence:
   PHASE 1  build a single volumetric module from its 24 named beams
            (assets/module.glb), each sliding in from above / left / right
            exactly per the supplied beam list.
   TRANSITION  the loose beams consolidate (recolor) into "Module 1" and the
            camera dollies back.
   PHASE 2  the rest of the structure (assets/structure.glb) erects around it —
            modules 2–6 and the key-beams — Module-1 already standing.
   The standalone module is positioned to overlay structure/Module-1 exactly,
   so the hand-off is seamless. */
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

  // ---------- loading spinner (CSS-driven spin → JS ease-to-stop, then fade) ----------
  // The spin runs as a compositor CSS animation so it stays perfectly smooth even
  // while the main thread is busy parsing the GLB (fixes the startup jump). JS only
  // takes over for the deceleration once the model is ready.
  const hexEl = loading.querySelector('.hex');
  if (hexEl) hexEl.classList.add('spin');
  let loaderState = 'spin';
  const loaderMinUntil = performance.now() + 1100; // let the spin be seen on instant loads
  function finishLoader() {
    const begin = function () {
      if (loaderState !== 'spin' || !hexEl) return;
      loaderState = 'stopping';
      let ang = 0;
      try { const m = new DOMMatrixReadOnly(getComputedStyle(hexEl).transform); ang = Math.atan2(m.b, m.a) * 180 / Math.PI; } catch (e) {}
      hexEl.classList.remove('spin');
      hexEl.style.transform = 'rotate(' + ang + 'deg)';
      let vel = 0.257, last = performance.now(); // deg/ms — matches the 1.25s CSS spin
      (function fr(now) {
        const dt = Math.min(now - last, 32); last = now;
        ang += vel * dt;
        vel *= Math.pow(0.935, dt / 16.67); // friction, frame-rate normalised
        if (vel < 0.012) { hexEl.style.transform = 'rotate(' + (Math.round(ang / 60) * 60) + 'deg)'; return; }
        hexEl.style.transform = 'rotate(' + ang + 'deg)';
        requestAnimationFrame(fr);
      })(performance.now());
      setTimeout(function () { loading.classList.add('hidden'); }, 1100); // guaranteed fade after decel
    };
    const wait = loaderMinUntil - performance.now();
    if (wait > 0) setTimeout(begin, wait); else begin();
  }

  // ---- structure sequence (Module-1 already built in phase 1, so it's omitted) ----
  const STRUCT_SEQUENCE = [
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

  function structLabel(item) {
    if (item.kind === 'module') {
      const num = (item.name.match(/(\d+)/) || [])[1] || '';
      return { tag: 'MOD', cls: 'module', ttl: 'Module ' + String(num).padStart(2, '0'), sub: 'Prefabricated volumetric module' };
    }
    const m = item.name.match(/Module(\d+)-to-Module(\d+)/);
    const plural = /Key-Beams/.test(item.name);
    return {
      tag: 'KB', cls: 'beam',
      ttl: plural ? 'Key Beams' : 'Key Beam',
      sub: m ? ('Module ' + m[1] + '  →  Module ' + m[2]) : 'Connecting beam',
    };
  }
  const DIR_WORD = { above: 'Coming from above', left: 'Coming from the left', right: 'Coming from the right' };

  // ---------- renderer ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.NoToneMapping;

  const col = (hex) => new THREE.Color(hex).convertSRGBToLinear();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.0001, 5000);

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
  contact.rotation.x = -Math.PI / 2; contact.position.y = 0.00001; scene.add(contact);

  // ---------- materials ----------
  const moduleMat = new THREE.MeshStandardMaterial({ color: 0xc9c3b8, roughness: 0.8, metalness: 0.04 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0xd2622c, roughness: 0.62, metalness: 0.1 });
  // the hero module (phase 1) — its colour tweens from accent → module during consolidation
  const heroMat = new THREE.MeshStandardMaterial({ color: 0xd2622c, roughness: 0.7, metalness: 0.08 });
  let heroFrom = new THREE.Color(), heroTo = new THREE.Color(); // linear endpoints for the tween

  // ---------- roots ----------
  const root = new THREE.Group(); scene.add(root);

  // ---------- state ----------
  const beamPhases = [];    // phase-1 module beams
  const structPhases = [];  // phase-2 structure members
  let ready = false, loadedCount = 0;
  let MOD_SIZE = 1, STR_SIZE = 1;
  const m1Center = new THREE.Vector3();      // where Module-1 sits (overlay target)
  const structCenter = new THREE.Vector3();  // recentred structure centre
  let structSizeVec = new THREE.Vector3();
  const calloutEls = [];

  // camera setups (filled after load)
  const camDir = new THREE.Vector3(0.82, 0.52, 1.0).normalize();
  const posClose = new THREE.Vector3(), tgtClose = new THREE.Vector3();
  const posWide = new THREE.Vector3(),  tgtWide = new THREE.Vector3();

  // ---------- easing ----------
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(t) { return 1 - Math.pow(1 - t, 3); }
  function smooth(x, a, b) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }

  // ---------- timeline ----------
  const MOD_START = 0.025, MOD_END = 0.47;
  const STR_START = 0.565, STR_END = 0.99;
  const TR_A = 0.47, TR_B = 0.565;           // transition / dolly window
  const NBEAM = 24, NSTRUCT = STRUCT_SEQUENCE.length;
  const NPHASE = NBEAM + NSTRUCT;

  function schedBeam(i) {
    const span = (MOD_END - MOD_START) / NBEAM;
    const s = MOD_START + i * span;
    return [s, s + span * 0.72];
  }
  function schedStruct(j) {
    const span = (STR_END - STR_START) / NSTRUCT;
    const s = STR_START + j * span;
    return [s, s + span * 0.66];
  }

  // ---------- loaders ----------
  const loader = new THREE.GLTFLoader();
  let moduleModel = null, structureModel = null, hiddenM1 = null;

  loader.load('assets/structure.glb', (gltf) => {
    structureModel = gltf.scene;
    root.add(structureModel);
    let box = new THREE.Box3().setFromObject(structureModel);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    structureModel.position.x -= center.x;
    structureModel.position.z -= center.z;
    structureModel.position.y -= box.min.y;
    structureModel.updateMatrixWorld(true);
    STR_SIZE = Math.max(size.x, size.y, size.z);
    structSizeVec.copy(size);
    structCenter.set(0, size.y * 0.5, 0);

    // Module-1 overlay target + hide the structure's own Module-1
    hiddenM1 = structureModel.getObjectByName('Module-1');
    if (hiddenM1) {
      const m1box = new THREE.Box3().setFromObject(hiddenM1);
      m1box.getCenter(m1Center);
      hiddenM1.visible = false;
    }
    onLoaded();
  }, undefined, onErr);

  loader.load('assets/module.glb', (gltf) => {
    moduleModel = gltf.scene;
    root.add(moduleModel);
    onLoaded();
  }, undefined, onErr);

  function onErr(e) { loading.textContent = 'Failed to load model'; console.error(e); }

  function onLoaded() {
    loadedCount++;
    if (loadedCount < 2) return;
    if (!structureModel || !moduleModel) return;
    init();
  }

  function init() {
    // ----- overlay the standalone module exactly onto structure/Module-1 -----
    moduleModel.updateMatrixWorld(true);
    const mbox = new THREE.Box3().setFromObject(moduleModel);
    const msize = mbox.getSize(new THREE.Vector3());
    const mcenter = mbox.getCenter(new THREE.Vector3());
    MOD_SIZE = Math.max(msize.x, msize.y, msize.z);
    // translate so the module's centre lands on Module-1's centre
    moduleModel.position.add(m1Center).sub(mcenter);
    moduleModel.updateMatrixWorld(true);

    // ----- collect the 24 named beams, ordered Beam1..Beam24 -----
    const beamsGroup = moduleModel.getObjectByName('Beams') || moduleModel;
    const parsed = [];
    beamsGroup.children.forEach((g) => {
      const m = g.name.match(/Beam\s*(\d+)/i);
      if (!m) return;
      const num = parseInt(m[1], 10);
      let dir = 'above';
      if (/left/i.test(g.name)) dir = 'left';
      else if (/right/i.test(g.name)) dir = 'right';
      parsed.push({ g, num, dir });
    });
    parsed.sort((a, b) => a.num - b.num);

    const parentQuatInv = (beamsGroup).getWorldQuaternion(new THREE.Quaternion()).invert();
    parsed.forEach((p, i) => {
      p.g.traverse(o => { if (o.isMesh) { o.material = heroMat; o.castShadow = true; o.receiveShadow = true; } });
      const gbox = new THREE.Box3().setFromObject(p.g);
      const anchor = gbox.getCenter(new THREE.Vector3());
      // approach vector in world space
      let aw;
      if (p.dir === 'above') aw = new THREE.Vector3(0, MOD_SIZE * 1.5, 0);
      else if (p.dir === 'left') aw = new THREE.Vector3(-MOD_SIZE * 1.15, MOD_SIZE * 0.12, 0);
      else aw = new THREE.Vector3(MOD_SIZE * 1.15, MOD_SIZE * 0.12, 0);
      const approach = aw.applyQuaternion(parentQuatInv);
      const [s, e] = schedBeam(i);
      p.g.visible = false;
      beamPhases.push({
        group: p.g, anchor, restPos: p.g.position.clone(), approach, s, e,
        label: { tag: 'BEAM', cls: 'beam', ttl: 'Beam ' + String(p.num).padStart(2, '0'), sub: DIR_WORD[p.dir] },
      });
    });

    // ----- structure members (phase 2) -----
    const structQuatInv = structureModel.getWorldQuaternion(new THREE.Quaternion()).invert();
    STRUCT_SEQUENCE.forEach((item, j) => {
      const group = structureModel.getObjectByName(item.name);
      if (!group) { console.warn('missing', item.name); return; }
      const mat = item.kind === 'beam' ? beamMat : moduleMat;
      group.traverse(o => { if (o.isMesh) { o.material = mat; o.castShadow = true; o.receiveShadow = true; } });
      const gbox = new THREE.Box3().setFromObject(group);
      const gsize = gbox.getSize(new THREE.Vector3());
      const anchor = gbox.getCenter(new THREE.Vector3());
      let aw;
      if (item.kind === 'module') {
        aw = new THREE.Vector3(0, STR_SIZE * 1.25, 0);
      } else {
        const ax = Math.abs(gsize.x), az = Math.abs(gsize.z);
        const dir = ax >= az ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
        const sign = (dir.x ? anchor.x : anchor.z) >= 0 ? 1 : -1;
        aw = dir.multiplyScalar(sign * STR_SIZE * 0.7);
      }
      const approach = aw.applyQuaternion(structQuatInv);
      const [s, e] = schedStruct(j);
      group.visible = false;
      structPhases.push({ group, item, label: structLabel(item), anchor, restPos: group.position.clone(), approach, s, e });
    });

    // ----- ground, shadow, camera -----
    const footprint = Math.max(structSizeVec.x, structSizeVec.z);
    floor.scale.set(footprint * 24, footprint * 24, 1);
    contact.scale.set(footprint * 1.4, footprint * 1.4, 1);

    const radius = 0.5 * structSizeVec.length();
    const sc = sun.shadow.camera;
    const r = radius * 1.3;
    sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r;
    sc.near = radius * 0.04; sc.far = radius * 9;
    sc.updateProjectionMatrix();
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = radius * 0.02;

    setupCameras();
    buildCallouts();
    let saved = null; try { saved = localStorage.getItem('hardleaf-mood'); } catch (e) {}
    if (saved && THEMES[saved]) currentTheme = saved;
    applyTheme(currentTheme);
    camera.near = STR_SIZE / 5000; camera.far = STR_SIZE * 30;
    camera.updateProjectionMatrix();

    ready = true;
    finishLoader();
    setProgress(0);
  }

  // ---------- camera setups ----------
  function setupCameras() {
    const fov = camera.fov * Math.PI / 180;
    // Portrait / narrow screens have a much smaller HORIZONTAL fov, so a wide
    // structure would clip at the sides. The vertical fov is fixed, so we pull
    // the camera back by ~1/aspect (only when taller-than-wide) to keep the
    // whole model framed on phones. Landscape/desktop (aspect >= 1) is untouched.
    const aspect = camera.aspect || 1;
    const fit = aspect < 1 ? Math.min(1 / aspect, 2.4) : 1;
    // close — frame the single module
    const dClose = (MOD_SIZE * 0.66) / Math.tan(fov / 2) * 1.02 * fit;
    tgtClose.copy(m1Center);
    posClose.copy(camDir).multiplyScalar(dClose).add(tgtClose);
    // wide — frame the whole structure
    const dWide = (STR_SIZE * 0.62) / Math.tan(fov / 2) * 0.82 * fit;
    tgtWide.set(structCenter.x, structSizeVec.y * 0.30, structCenter.z);
    posWide.copy(camDir).multiplyScalar(dWide).add(tgtWide);

    sun.position.copy(new THREE.Vector3(0.6, 1.3, 0.7).multiplyScalar(STR_SIZE)).add(structCenter);
    sun.target.position.copy(structCenter); sun.target.updateMatrixWorld();
  }

  const _pos = new THREE.Vector3(), _tgt = new THREE.Vector3();
  function updateCamera(p) {
    const z = smooth(p, TR_A + 0.005, TR_B + 0.02); // 0 close → 1 wide
    _pos.lerpVectors(posClose, posWide, z);
    _tgt.lerpVectors(tgtClose, tgtWide, z);
    camera.position.copy(_pos);
    camera.lookAt(_tgt);
  }

  // ---------- callouts ----------
  function buildCallouts() {
    const all = beamPhases.concat(structPhases);
    all.forEach((ph, i) => {
      const el = document.createElement('div');
      el.className = 'callout';
      el.innerHTML =
        `<span class="idx">${String(i + 1).padStart(2, '0')} / ${String(NPHASE).padStart(2, '0')}</span>` +
        `<div class="ttl"><span class="tag tag-${ph.label.cls}">${ph.label.tag}</span>${ph.label.ttl}</div>` +
        `<div class="sub">${ph.label.sub}</div>`;
      calloutLayer.appendChild(el);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', '3'); leaders.appendChild(line); leaders.appendChild(dot);
      calloutEls.push({ el, line, dot, ph, isBeam: i < NBEAM });
    });
  }

  // ---------- themes ----------
  const THEMES = {
    paper:  { bg: 0xffffff, ambient: [0xffffff, 0.72], hemi: [0xffffff, 0xdcdee6, 0.3], sun: [0xffffff, 0.6], rim: [0xc9d2e0, 0.16], floor: 0xeef0f4, module: 0x86acd0, beam: 0x6f5694, contact: 0.3 },
    powder: { bg: 0x685d79, ambient: [0xe9e6f2, 0.62], hemi: [0xe2ecf6, 0x6a607f, 0.32], sun: [0xf6f8ff, 0.72], rim: [0xb7c7df, 0.22], floor: 0x5d5470, module: 0xaecbe1, beam: 0x2f6e86, contact: 0.4 },
    invert: { bg: 0xbcd6e6, ambient: [0xf0f4fb, 0.72], hemi: [0xeaf2fb, 0x9a93b4, 0.34], sun: [0xffffff, 0.62], rim: [0xc7b9e0, 0.2], floor: 0xa9c4d6, module: 0x8a78b0, beam: 0x5a4a82, contact: 0.5 },
    iris:   { bg: 0x443a66, ambient: [0xc9c2e6, 0.5], hemi: [0xb9c6ec, 0x2a2348, 0.34], sun: [0xf2f6ff, 0.85], rim: [0x9f8fd0, 0.3], floor: 0x3a3158, module: 0x9ec9e0, beam: 0xe4f3fb, contact: 0.42 },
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
    heroFrom.copy(col(t.module)); heroTo.copy(col(t.module));
    contactMat.opacity = t.contact;
    document.body.setAttribute('data-theme', name);
    try { localStorage.setItem('hardleaf-mood', name); } catch (e) {}
    document.querySelectorAll('#moods button').forEach(b => b.classList.toggle('active', b.dataset.mood === name));
  }
  document.querySelectorAll('#moods button').forEach(b => b.addEventListener('click', () => applyTheme(b.dataset.mood)));
  window.addEventListener('keydown', (e) => {
    const map = { '1': 'paper', '2': 'powder', '3': 'invert', '4': 'iris' };
    if (map[e.key]) applyTheme(map[e.key]);
  });

  // ---------- progress ----------
  let activePhase = -1, lastP = -1;
  function setProgress(p) {
    progressFill.style.width = (p * 100).toFixed(2) + '%';
    if (!ready) return;

    const all = beamPhases.concat(structPhases);
    let ap = -1;
    for (let i = 0; i < all.length; i++) if (p >= all[i].s) ap = i;
    if (ap !== activePhase) {
      activePhase = ap;
      if (ap < 0) { pcNum.textContent = '00'; pcName.textContent = '—'; }
      else { pcNum.textContent = String(ap + 1).padStart(2, '0'); pcName.textContent = all[ap].label.ttl; }
    }

    intro.style.opacity = p > 0.012 ? '0' : '1';
    if (hintBar) hintBar.classList.toggle('hidden', p > 0.02);
    endCard.classList.toggle('show', p > 0.985);

    // phase-1 beams
    for (let i = 0; i < beamPhases.length; i++) {
      const ph = beamPhases[i];
      if (p < ph.s) { if (ph.group.visible) ph.group.visible = false; continue; }
      ph.group.visible = true;
      const lt = clamp01((p - ph.s) / (ph.e - ph.s));
      const k = 1 - ease(lt);
      ph.group.position.set(ph.restPos.x + ph.approach.x * k, ph.restPos.y + ph.approach.y * k, ph.restPos.z + ph.approach.z * k);
    }
    // hero recolour during consolidation
    const recolor = smooth(p, TR_A, TR_B);
    heroMat.color.copy(heroFrom).lerp(heroTo, recolor);
    // keep the hero module on once built
    if (p < MOD_START) moduleModel.visible = false; else moduleModel.visible = true;

    // phase-2 structure
    for (let i = 0; i < structPhases.length; i++) {
      const ph = structPhases[i];
      if (p < ph.s) { if (ph.group.visible) ph.group.visible = false; continue; }
      ph.group.visible = true;
      const lt = clamp01((p - ph.s) / (ph.e - ph.s));
      const k = 1 - ease(lt);
      ph.group.position.set(ph.restPos.x + ph.approach.x * k, ph.restPos.y + ph.approach.y * k, ph.restPos.z + ph.approach.z * k);
    }

    updateCamera(p);
  }

  // ---------- callout projection ----------
  const _v = new THREE.Vector3();
  function updateCallouts(w, h) {
    for (let i = 0; i < calloutEls.length; i++) {
      const c = calloutEls[i];
      if (i !== activePhase) { c.el.classList.remove('show'); c.line.style.display = 'none'; c.dot.style.display = 'none'; continue; }
      _v.copy(c.ph.anchor).project(camera);
      const ax = (_v.x * 0.5 + 0.5) * w, ay = (-_v.y * 0.5 + 0.5) * h;
      if (_v.z > 1) { c.el.classList.remove('show'); c.line.style.display = 'none'; c.dot.style.display = 'none'; continue; }
      const onLeft = ax < w * 0.5;
      const MARGIN = 28;
      const er = c.el.getBoundingClientRect();
      const cx = onLeft ? MARGIN : w - er.width - MARGIN;
      const cy = Math.max(64, Math.min(ay - er.height / 2, h - er.height - 90));
      c.el.style.left = cx + 'px'; c.el.style.top = cy + 'px'; c.el.classList.add('show');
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
    // re-frame for the new aspect (rotate / responsive) and re-apply position
    if (ready) { setupCameras(); setProgress(lastP < 0 ? 0 : lastP); }
  }
  window.addEventListener('resize', resize); resize();

  // ---------- loop ----------
  function animate() {
    requestAnimationFrame(animate);
    renderer.render(scene, camera);
    if (ready) updateCallouts(window.innerWidth, window.innerHeight);
  }
  animate();

  window.__app = { setProgress, applyTheme, jump: (p) => { window.scrollTo(0, p * (document.documentElement.scrollHeight - window.innerHeight)); }, render: () => renderer.render(scene, camera) };
})();
