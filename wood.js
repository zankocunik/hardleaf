/* wood.js — procedural wood grain textures + material factory
   Exposes: window.Wood = { makeMaterials, mats, setTint } */
(function () {
  const TAU = Math.PI * 2;

  // Deterministic-ish pseudo random so reloads look consistent per-seed
  function rng(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }

  // Draw a vertical-grain wood texture on a tall canvas
  function woodCanvas(base, streak, dark, light, seed) {
    const W = 160, H = 640;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const rand = rng(seed);

    // base wash with a gentle vertical gradient
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, base);
    g.addColorStop(0.5, light);
    g.addColorStop(1, base);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // long grain lines running vertically, with slow horizontal wobble
    const lines = 46;
    for (let i = 0; i < lines; i++) {
      const baseX = (i / lines) * W + (rand() - 0.5) * 6;
      const amp = 2 + rand() * 5;
      const freq = (0.6 + rand() * 1.6) / H * TAU;
      const phase = rand() * TAU;
      const tone = rand();
      ctx.strokeStyle = tone > 0.82 ? dark : (tone > 0.4 ? streak : light);
      ctx.globalAlpha = 0.12 + rand() * 0.30;
      ctx.lineWidth = 0.6 + rand() * 1.7;
      ctx.beginPath();
      for (let y = -4; y <= H + 4; y += 6) {
        const x = baseX + Math.sin(y * freq + phase) * amp + Math.sin(y * freq * 3.1 + phase) * (amp * 0.25);
        if (y === -4) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // a couple of soft knots
    const knots = rand() > 0.45 ? 1 + (rand() > 0.7 ? 1 : 0) : 0;
    for (let k = 0; k < knots; k++) {
      const kx = 16 + rand() * (W - 32);
      const ky = 60 + rand() * (H - 120);
      const kr = 5 + rand() * 7;
      for (let r = kr * 3; r > 0; r -= 1.6) {
        ctx.beginPath();
        ctx.strokeStyle = r < kr ? dark : streak;
        ctx.globalAlpha = 0.05 + (1 - r / (kr * 3)) * 0.22;
        ctx.lineWidth = 0.8;
        ctx.ellipse(kx, ky, r * 0.7, r, 0.2, 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // fine speckle noise
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    for (let p = 0; p < d.length; p += 4) {
      const n = (rand() - 0.5) * 14;
      d[p] += n; d[p + 1] += n; d[p + 2] += n;
    }
    ctx.putImageData(img, 0, 0);

    return c;
  }

  // palette of Japanese timber tones: hinoki (pale), sugi (warm), keyaki (deep)
  const PALETTES = [
    { base: '#d9b787', streak: '#b78f5c', dark: '#7c5630', light: '#e7cda1' }, // pale hinoki
    { base: '#c89863', streak: '#9d6f3f', dark: '#6b431f', light: '#d8af7e' }, // warm
    { base: '#b87b48', streak: '#8c552c', dark: '#5e3818', light: '#cd966a' }, // sugi red
    { base: '#a86a3c', streak: '#7c4a26', dark: '#503014', light: '#bd8456' }, // deep keyaki
  ];

  const mats = [];        // flat list of materials for tinting
  let _built = false;

  function makeMaterials() {
    if (_built) return mats;
    _built = true;

    const baseTextures = PALETTES.map((p, i) =>
      new THREE.CanvasTexture(woodCanvas(p.base, p.streak, p.dark, p.light, 1009 + i * 311))
    );
    baseTextures.forEach(t => {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      t.encoding = THREE.sRGBEncoding;
    });

    // For each palette make two material variants: grain vertical & grain horizontal
    PALETTES.forEach((p, i) => {
      [false, true].forEach((horiz) => {
        const tex = baseTextures[i].clone();
        tex.encoding = THREE.sRGBEncoding;
        tex.needsUpdate = true;
        if (horiz) { tex.rotation = Math.PI / 2; tex.center.set(0.5, 0.5); }
        const m = new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: tex,
          bumpScale: 0.012,
          roughness: 0.84,
          metalness: 0.0,
          color: 0xffffff,
        });
        m.userData.horiz = horiz;
        m.userData.palette = i;
        mats.push(m);
      });
    });
    return mats;
  }

  // pick a material: palette index + grain orientation
  function pick(paletteIdx, horiz) {
    const i = (paletteIdx % PALETTES.length) * 2 + (horiz ? 1 : 0);
    return mats[i];
  }

  // theme tint multiplies the map color
  function setTint(hex) {
    mats.forEach(m => m.color.setHex(hex));
  }

  window.Wood = { makeMaterials, mats, pick, setTint, PALETTES };
})();
