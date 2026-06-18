/* structure.js — parametric Japanese azumaya (garden pavilion)
   Exposes: window.buildAzumaya(group) -> { parts, phases, memberCount }
   Each part: { mesh, rest:Vector3, approach:Vector3, s, e }
     position(progress) = rest + approach * (1 - ease(localT))
   phases: [{ start, jp, romaji, en, anchor:Vector3 }]  */
(function () {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  function buildAzumaya(group) {
    const W = window.Wood;
    W.makeMaterials();
    const parts = [];

    // ---- dimensions (metres-ish) ----
    const PX = 2.2;        // half width  (X) — ridge runs along X
    const PZ = 1.5;        // half depth  (Z)
    const SILL = 0.22;
    const POST = 0.20;
    const POST_H = 2.45;
    const STONE_H = 0.30;

    const yStoneTop = STONE_H;                         // 0.30
    const ySillC = yStoneTop + SILL / 2;               // 0.41
    const yPostBase = yStoneTop + SILL;                // 0.52
    const yPostC = yPostBase + POST_H / 2;             // 1.745
    const yPostTop = yPostBase + POST_H;               // 2.97
    const PLATE_H = 0.17, PLATE_W = 0.20;
    const yPlateC = yPostTop + PLATE_H / 2;            // 3.055
    const yPlateTop = yPostTop + PLATE_H;              // 3.14
    const BEAM_H = 0.26, BEAM_W = 0.20;
    const yBeamC = yPlateTop + BEAM_H / 2;             // 3.27
    const yBeamTop = yPlateTop + BEAM_H;               // 3.40
    const yEave = yPlateTop - 0.04;                    // rafter foot height
    const OVER = 0.62;                                 // eave overhang
    const yRidge = 4.62;                               // ridge centre height
    const RIDGE_HALF = 1.15;                           // ridge runs x:[-1.15,1.15]
    const RP_H = yRidge - yBeamTop;                    // ridge-post height

    // ---- helpers ----
    // axis-aligned box beam
    function box(w, h, d, mat, cx, cy, cz) {
      const g = new THREE.BoxGeometry(w, h, d);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true; m.receiveShadow = true;
      m.position.set(cx, cy, cz);
      group.add(m);
      return m;
    }
    // member between two points (for sloped rafters): length along local X
    function strut(p0, p1, t, mat) {
      const dir = new THREE.Vector3().subVectors(p1, p0);
      const len = dir.length();
      const g = new THREE.BoxGeometry(len, t, t);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true; m.receiveShadow = true;
      m.position.copy(p0).add(p1).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(V(1, 0, 0), dir.clone().normalize());
      group.add(m);
      return { mesh: m, dir: dir.clone().normalize(), len };
    }

    // ---- phase scheduler ----
    const NPHASE = 8;
    const LEAD = 0.035;
    const SPAN = (0.99 - LEAD) / NPHASE;        // progress per phase
    function sched(phaseIdx, k, count) {
      const start = LEAD + phaseIdx * SPAN;
      const s = start + (count > 1 ? (k / count) * SPAN * 0.5 : 0);
      const e = Math.min(s + SPAN * 0.52, 0.999);
      return [s, e];
    }

    const SLIDE = 5.2;     // horizontal slide-in distance
    const DROP = 6.5;      // vertical drop distance

    function register(mesh, s, e, approach) {
      mesh.visible = false;
      parts.push({ mesh, rest: mesh.position.clone(), approach, s, e });
    }

    // ===================================================================
    // PHASE 0 — 礎石 Soseki : foundation stones
    // ===================================================================
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x57534d, roughness: 0.98, metalness: 0.0 });
    const stonePos = [
      [-PX, -PZ], [PX, -PZ], [-PX, PZ], [PX, PZ], [0, -PZ], [0, PZ],
    ];
    stonePos.forEach((p, k) => {
      const g = new THREE.BoxGeometry(0.42, STONE_H, 0.42);
      // slightly irregular stone
      g.scale(1, 1, 1);
      const m = new THREE.Mesh(g, stoneMat);
      m.castShadow = true; m.receiveShadow = true;
      m.position.set(p[0], STONE_H / 2, p[1]);
      m.rotation.y = (k * 0.37) % 1 - 0.5;
      group.add(m);
      const [s, e] = sched(0, k, stonePos.length);
      register(m, s, e, V(0, -1.4, 0)); // rise from below
    });

    // ===================================================================
    // PHASE 1 — 土台 Dodai : ground sill ring
    // ===================================================================
    // two along X (front/back, at z=±PZ), two along Z (sides, at x=±PX)
    const sillLenX = PX * 2 + SILL;
    const sillLenZ = PZ * 2 - SILL;
    let r;
    r = box(sillLenX, SILL, SILL, W.pick(1, true), 0, ySillC, -PZ);
    register(r, ...sched(1, 0, 4), V(SLIDE, 0, 0));
    r = box(sillLenX, SILL, SILL, W.pick(1, true), 0, ySillC, PZ);
    register(r, ...sched(1, 1, 4), V(-SLIDE, 0, 0));
    r = box(SILL, SILL, sillLenZ, W.pick(1, false), -PX, ySillC, 0);
    register(r, ...sched(1, 2, 4), V(0, 0, SLIDE));
    r = box(SILL, SILL, sillLenZ, W.pick(1, false), PX, ySillC, 0);
    register(r, ...sched(1, 3, 4), V(0, 0, -SLIDE));

    // ===================================================================
    // PHASE 2 — 柱 Hashira : posts
    // ===================================================================
    const postPos = [
      [-PX, -PZ], [PX, -PZ], [-PX, PZ], [PX, PZ], [0, -PZ], [0, PZ],
    ];
    postPos.forEach((p, k) => {
      const m = box(POST, POST_H, POST, W.pick(0, false), p[0], yPostC, p[1]);
      register(m, ...sched(2, k, postPos.length), V(0, DROP, 0)); // drop from above
    });

    // ===================================================================
    // PHASE 3 — 頭貫 Kashira-nuki : head plate ring (tie beams on post tops)
    // ===================================================================
    const plLenX = PX * 2 + PLATE_W;
    const plLenZ = PZ * 2 - PLATE_W;
    r = box(plLenX, PLATE_H, PLATE_W, W.pick(2, true), 0, yPlateC, -PZ);
    register(r, ...sched(3, 0, 4), V(SLIDE, 0, 0));
    r = box(plLenX, PLATE_H, PLATE_W, W.pick(2, true), 0, yPlateC, PZ);
    register(r, ...sched(3, 1, 4), V(-SLIDE, 0, 0));
    r = box(PLATE_W, PLATE_H, plLenZ, W.pick(2, false), -PX, yPlateC, 0);
    register(r, ...sched(3, 2, 4), V(0, 0, SLIDE));
    r = box(PLATE_W, PLATE_H, plLenZ, W.pick(2, false), PX, yPlateC, 0);
    register(r, ...sched(3, 3, 4), V(0, 0, -SLIDE));

    // ===================================================================
    // PHASE 4 — 梁 Hari : main cross beams (span depth Z), carry roof
    // ===================================================================
    const beamX = [-0.9, 0, 0.9];
    const beamLenZ = PZ * 2 + 0.2;
    beamX.forEach((bx, k) => {
      const m = box(BEAM_W, BEAM_H, beamLenZ, W.pick(3, false), bx, yBeamC, 0);
      register(m, ...sched(4, k, beamX.length), V(0, 0, SLIDE)); // slide along Z
    });

    // ===================================================================
    // PHASE 5 — 棟束 + 棟木 Munazuka + Munagi : ridge posts + ridge beam
    // ===================================================================
    const rpX = [-0.9, 0.9];
    rpX.forEach((bx, k) => {
      const m = box(0.16, RP_H, 0.16, W.pick(0, false), bx, yBeamTop + RP_H / 2, 0);
      register(m, ...sched(5, k, rpX.length + 1), V(0, DROP, 0));
    });
    // ridge beam along X
    const ridge = box(RIDGE_HALF * 2 + 0.2, 0.22, 0.18, W.pick(2, true), 0, yRidge, 0);
    register(ridge, ...sched(5, 2, rpX.length + 1), V(SLIDE, 0, 0));

    // ===================================================================
    // PHASE 6 — 垂木 Taruki : common rafters (ridge -> eaves, w/ overhang)
    // ===================================================================
    const stations = [-0.95, -0.475, 0, 0.475, 0.95];
    const RT = 0.13;
    let rk = 0;
    const rafterCount = stations.length * 2;
    stations.forEach((sx) => {
      const top = V(sx, yRidge + 0.05, 0);
      const eF = V(sx, yEave, PZ + OVER);
      const eB = V(sx, yEave, -(PZ + OVER));
      const a = strut(top, eF, RT, W.pick(0, true));
      register(a.mesh, ...sched(6, rk++, rafterCount), a.dir.clone().multiplyScalar(-3.4));
      const b = strut(top, eB, RT, W.pick(0, true));
      register(b.mesh, ...sched(6, rk++, rafterCount), b.dir.clone().multiplyScalar(-3.4));
    });

    // ===================================================================
    // PHASE 7 — 隅木 Sumigi : hip rafters (ridge ends -> 4 corners)
    // ===================================================================
    const ridgeEnds = [V(RIDGE_HALF, yRidge + 0.05, 0), V(-RIDGE_HALF, yRidge + 0.05, 0)];
    const corners = [
      V(PX + OVER, yEave, PZ + OVER), V(PX + OVER, yEave, -(PZ + OVER)),
      V(-(PX + OVER), yEave, PZ + OVER), V(-(PX + OVER), yEave, -(PZ + OVER)),
    ];
    let hk = 0;
    [ridgeEnds[0], ridgeEnds[0], ridgeEnds[1], ridgeEnds[1]].forEach((end, i) => {
      const corner = (end.x > 0)
        ? (i % 2 === 0 ? corners[0] : corners[1])
        : (i % 2 === 0 ? corners[2] : corners[3]);
      const a = strut(end, corner, 0.15, W.pick(3, true));
      register(a.mesh, ...sched(7, hk++, 4), a.dir.clone().multiplyScalar(-3.6));
    });

    // ---- phase metadata for callouts ----
    const phases = [
      { jp: '礎石', romaji: 'Soseki', en: 'Foundation stones', anchor: V(PX, STONE_H + 0.1, PZ) },
      { jp: '土台', romaji: 'Dodai', en: 'Ground sill ring', anchor: V(PX, ySillC, 0) },
      { jp: '柱', romaji: 'Hashira', en: 'Posts', anchor: V(-PX, yPostC + 0.3, PZ) },
      { jp: '頭貫', romaji: 'Kashira-nuki', en: 'Head tie plates', anchor: V(PX, yPlateC, 0) },
      { jp: '梁', romaji: 'Hari', en: 'Main beams', anchor: V(0.9, yBeamC, PZ) },
      { jp: '棟木', romaji: 'Munagi', en: 'Ridge beam & posts', anchor: V(0, yRidge, 0) },
      { jp: '垂木', romaji: 'Taruki', en: 'Common rafters', anchor: V(0.475, (yRidge + yEave) / 2 + 0.2, (PZ + OVER) / 2) },
      { jp: '隅木', romaji: 'Sumigi', en: 'Hip rafters', anchor: V((PX + OVER) / 2 + 0.3, (yRidge + yEave) / 2, (PZ + OVER) / 2 + 0.2) },
    ];
    phases.forEach((p, i) => { p.start = LEAD + i * SPAN; });

    return { parts, phases, memberCount: parts.length, focusY: yPostC, top: yRidge };
  }

  window.buildAzumaya = buildAzumaya;
})();
