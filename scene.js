/* scene.js — orchestration: renderer, lights, soft shadows, dust,
   themes, scroll progress, callout projection, render loop */
(function () {
  const canvas = document.getElementById('c');
  const progressFill = document.getElementById('progress-fill');
  const pcNum = document.getElementById('pc-num');
  const pcName = document.getElementById('pc-name');
  const intro = document.getElementById('intro');
  const endCard = document.getElementById('end');
  const endCount = document.getElementById('end-count');
  const hintBar = document.getElementById('scroll-hint-bar');
  const leaders = document.getElementById('leaders');
  const calloutLayer = document.getElementById('callouts');

  // ---------- renderer ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  // ---------- scene & camera ----------
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
  camera.position.set(5.4, 4.2, 6.8);
  const lookTarget = new THREE.Vector3(0, 2.3, 0);
  camera.lookAt(lookTarget);

  // ---------- lights ----------
  const ambient = new THREE.AmbientLight(0xffffff, 0.5);
  scene.add(ambient);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x4a4036, 0.35);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(6.5, 12, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 44;
  sun.shadow.camera.left = -9;
  sun.shadow.camera.right = 9;
  sun.shadow.camera.top = 9;
  sun.shadow.camera.bottom = -9;
  sun.shadow.bias = -0.0008;
  sun.shadow.radius = 4;
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0xbcd4ff, 0.25);
  rim.position.set(-7, 4, -6);
  scene.add(rim);

  // ---------- floor ----------
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xe3d8c6, roughness: 1.0, metalness: 0.0 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // ---------- soft contact shadow blob ----------
  function contactTexture() {
    const s = 256;
    const cv = document.createElement('canvas'); cv.width = cv.height = s;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.42)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    return new THREE.CanvasTexture(cv);
  }
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTexture(), transparent: true, depthWrite: false, opacity: 0.9,
  });
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 5.8), contactMat);
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.012;
  scene.add(contact);

  // ---------- structure ----------
  const group = new THREE.Group();
  scene.add(group);
  const build = window.buildAzumaya(group);
  const parts = build.parts;
  const phases = build.phases;
  endCount.textContent = build.memberCount;

  // ---------- dust motes ----------
  const DUST = 420;
  const dustGeo = new THREE.BufferGeometry();
  const dpos = new Float32Array(DUST * 3);
  const dphase = new Float32Array(DUST);
  const dspeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dpos[i * 3] = (Math.random() - 0.5) * 12;
    dpos[i * 3 + 1] = Math.random() * 7 + 0.3;
    dpos[i * 3 + 2] = (Math.random() - 0.5) * 9;
    dphase[i] = Math.random() * Math.PI * 2;
    dspeed[i] = 0.15 + Math.random() * 0.5;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xffe7b8, size: 0.045, transparent: true, opacity: 0.5,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  // ---------- callout DOM ----------
  const calloutEls = phases.map((ph, i) => {
    const el = document.createElement('div');
    el.className = 'callout';
    el.innerHTML =
      `<span class="idx">${String(i + 1).padStart(2, '0')} / 08</span>` +
      `<div class="row"><span class="jp">${ph.jp}</span><span class="romaji">${ph.romaji}</span></div>` +
      `<div class="en">${ph.en}</div>`;
    calloutLayer.appendChild(el);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('r', '3');
    leaders.appendChild(line); leaders.appendChild(dot);
    return { el, line, dot, ph, rect: null };
  });

  // ---------- themes ----------
  const THEMES = {
    washi: {
      bg: 0xe9dfc9, fog: [0xe9dfc9, 22, 60],
      ambient: [0xfff4e0, 0.34], hemi: [0xfff6e6, 0x6a5a42, 0.26],
      sun: [0xfff1d6, 1.05, [6.5, 11, 6]], rim: [0xbcd4ff, 0.18],
      floor: 0xd8cab2, exposure: 0.92, tint: 0xffffff,
      dust: [0xffe7b8, 0.4], contact: 0.9,
    },
    dusk: {
      bg: 0x14161d, fog: [0x14161d, 18, 52],
      ambient: [0x2a3358, 0.3], hemi: [0x32426e, 0x140d06, 0.34],
      sun: [0xffaa5c, 1.7, [8, 5.5, 5]], rim: [0x7a98ff, 0.42],
      floor: 0x191b24, exposure: 0.98, tint: 0xffe7cf,
      dust: [0xffcf8c, 0.8], contact: 0.55,
    },
    sumi: {
      bg: 0xe3e2dd, fog: [0xe3e2dd, 24, 64],
      ambient: [0xffffff, 0.46], hemi: [0xffffff, 0x9a968c, 0.34],
      sun: [0xfffaf2, 0.85, [5, 12, 7]], rim: [0xcfe0ff, 0.14],
      floor: 0xd6d4cc, exposure: 0.9, tint: 0xeee9e0,
      dust: [0xcfcabf, 0.28], contact: 0.72,
    },
  };

  let currentTheme = 'washi';
  function applyTheme(name) {
    const t = THEMES[name];
    if (!t) return;
    currentTheme = name;
    scene.background = new THREE.Color(t.bg);
    scene.fog = new THREE.Fog(t.fog[0], t.fog[1], t.fog[2]);
    ambient.color.setHex(t.ambient[0]); ambient.intensity = t.ambient[1];
    hemi.color.setHex(t.hemi[0]); hemi.groundColor.setHex(t.hemi[1]); hemi.intensity = t.hemi[2];
    sun.color.setHex(t.sun[0]); sun.intensity = t.sun[1];
    sun.position.set(t.sun[2][0], t.sun[2][1], t.sun[2][2]);
    rim.color.setHex(t.rim[0]); rim.intensity = t.rim[1];
    floorMat.color.setHex(t.floor);
    renderer.toneMappingExposure = t.exposure;
    window.Wood.setTint(t.tint);
    dustMat.color.setHex(t.dust[0]); dustMat.opacity = t.dust[1];
    contactMat.opacity = t.contact;
    document.body.setAttribute('data-theme', name);
    document.querySelectorAll('#moods button').forEach(b =>
      b.classList.toggle('active', b.dataset.mood === name));
  }

  document.querySelectorAll('#moods button').forEach(b => {
    b.addEventListener('click', () => applyTheme(b.dataset.mood));
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === '1') applyTheme('washi');
    if (e.key === '2') applyTheme('dusk');
    if (e.key === '3') applyTheme('sumi');
  });

  // ---------- easing ----------
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ease(t) { // easeOutBack-ish settle without overshoot past joint
    return 1 - Math.pow(1 - t, 3);
  }
  function lerp(a, b, t) { return a + (b - a) * t; }

  // ---------- progress / assembly ----------
  let lastP = -1;
  let activePhase = -1;

  function setProgress(p) {
    progressFill.style.width = (p * 100).toFixed(2) + '%';

    // active phase
    let ap = -1;
    for (let i = 0; i < phases.length; i++) if (p >= phases[i].start) ap = i;
    if (ap !== activePhase) {
      activePhase = ap;
      if (ap < 0) { pcNum.textContent = '00'; pcName.textContent = '—'; }
      else {
        pcNum.textContent = String(ap + 1).padStart(2, '0');
        pcName.textContent = phases[ap].romaji;
      }
    }

    // intro & end & hint
    intro.style.opacity = p > 0.01 ? '0' : '1';
    hintBar.classList.toggle('hidden', p > 0.02);
    endCard.classList.toggle('show', p > 0.985);

    // members
    for (let i = 0; i < parts.length; i++) {
      const pt = parts[i];
      if (p < pt.s) {
        if (pt.mesh.visible) pt.mesh.visible = false;
        continue;
      }
      pt.mesh.visible = true;
      const lt = clamp01((p - pt.s) / (pt.e - pt.s));
      const k = 1 - ease(lt);
      pt.mesh.position.set(
        pt.rest.x + pt.approach.x * k,
        pt.rest.y + pt.approach.y * k,
        pt.rest.z + pt.approach.z * k
      );
      // fade-in opacity for grace
      if (lt < 0.35) {
        if (!pt.mesh.material._t) {
          // ensure transparency only while fading
        }
      }
    }
  }

  // ---------- callout projection ----------
  const _v = new THREE.Vector3();
  function updateCallouts(w, h) {
    for (let i = 0; i < calloutEls.length; i++) {
      const c = calloutEls[i];
      const isActive = i === activePhase;
      if (!isActive) {
        if (c.el.classList.contains('show')) c.el.classList.remove('show');
        c.line.style.display = 'none'; c.dot.style.display = 'none';
        continue;
      }
      // project anchor
      _v.copy(c.ph.anchor).project(camera);
      const ax = (_v.x * 0.5 + 0.5) * w;
      const ay = (-_v.y * 0.5 + 0.5) * h;
      const behind = _v.z > 1;
      if (behind) {
        c.el.classList.remove('show');
        c.line.style.display = 'none'; c.dot.style.display = 'none';
        continue;
      }
      // place card to the side away from centre
      const side = ax < w * 0.5 ? 1 : -1; // 1 -> card on right
      const gap = 70;
      const er = c.el.getBoundingClientRect();
      let cx, cy;
      if (side === 1) cx = ax + gap; else cx = ax - gap - er.width;
      cy = ay - er.height / 2;
      // clamp into viewport
      cx = Math.max(16, Math.min(cx, w - er.width - 16));
      cy = Math.max(70, Math.min(cy, h - er.height - 90));
      c.el.style.left = cx + 'px';
      c.el.style.top = cy + 'px';
      c.el.classList.add('show');
      // leader line: from anchor dot to nearest card edge mid
      const cardEdgeX = side === 1 ? cx : cx + er.width;
      const cardEdgeY = cy + er.height / 2;
      c.line.setAttribute('x1', ax); c.line.setAttribute('y1', ay);
      c.line.setAttribute('x2', cardEdgeX); c.line.setAttribute('y2', cardEdgeY);
      c.line.style.display = '';
      c.dot.setAttribute('cx', ax); c.dot.setAttribute('cy', ay);
      c.dot.style.display = '';
    }
  }

  // ---------- scroll ----------
  function onScroll() {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const p = scrollable > 0 ? clamp01(window.scrollY / scrollable) : 0;
    if (Math.abs(p - lastP) < 0.0002) return;
    lastP = p;
    setProgress(p);
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  // ---------- resize ----------
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  // ---------- render loop ----------
  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const dt = clock.getDelta();
    const tEl = clock.elapsedTime;

    // drift dust
    const arr = dustGeo.attributes.position.array;
    for (let i = 0; i < DUST; i++) {
      arr[i * 3 + 1] += dspeed[i] * dt * 0.18;
      arr[i * 3] += Math.sin(tEl * 0.3 + dphase[i]) * dt * 0.06;
      if (arr[i * 3 + 1] > 7.4) { arr[i * 3 + 1] = 0.2; }
    }
    dustGeo.attributes.position.needsUpdate = true;

    renderer.render(scene, camera);
    updateCallouts(window.innerWidth, window.innerHeight);
  }

  // ---------- boot ----------
  window.__azumaya = { setProgress, applyTheme };
  applyTheme('washi');
  resize();
  setProgress(0);
  animate();
})();
