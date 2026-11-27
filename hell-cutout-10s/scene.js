// Flat paper-cutout 2.5D scene, all drawn with Canvas 2D.
// renderFrame(t) draws the frame at time t (seconds, 0..10) onto #c.
(function () {
  const W = 1920, H = 1080, TAU = Math.PI * 2;
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const mk = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const bgC = mk(), charC = mk(), bloomC = mk(W / 4, H / 4);

  // ---------- helpers ----------
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const prog = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const smooth = k => k * k * (3 - 2 * k);
  const easeIn = k => k * k * k;
  const easeOutBack = k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };

  function poly(c, pts, fill) {
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); }
  }
  function circle(c, x, y, r, fill) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = fill; c.fill(); }
  function ell(c, x, y, rx, ry, fill, rot = 0) { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, TAU); c.fillStyle = fill; c.fill(); }
  function line(c, x1, y1, x2, y2, w, col, cap = 'round') {
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2);
    c.lineWidth = w; c.strokeStyle = col; c.lineCap = cap; c.stroke();
  }
  function glow(c, col, blur) { c.shadowColor = col; c.shadowBlur = blur; c.shadowOffsetX = 0; c.shadowOffsetY = 0; }
  function noShadow(c) { c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; }

  // ---------- palette ----------
  const P = {
    skyIn: '#ffd77e', skyMid: '#f7a640', skyOut: '#d8622a', skyEdge: '#6e2516',
    mtnFar: '#e38a35', mtnFarF: '#cf7230', mtnNear: '#a8461f', mtnNearF: '#8e3a1b',
    wall: '#4e1b12', ceil: '#3d140e', ceilFront: '#2a0d09',
    demon: '#3e140e', demonL: '#4c1a12', demonRib: '#61251a',
    flame: ['#b8291a', '#e2461e', '#f6762a', '#ffad3c'],
    floorTop: '#4d1c14', floorBot: '#260c08', lava: '#ffcf6a', lavaGlow: '#ff8a2a',
    pillar: '#3a1510', pillarDark: '#2a0e0a', glyph: '#ff6a2c',
    skull: '#c9b59b', skullS: '#a28d74', skullHole: '#4a3226',
    skin: '#f3c7a1', skinS: '#dca883', hair: '#2b1f1d', band: '#e2ab48', bandS: '#c48d2f',
    shawl: '#b5333a', shawlS: '#8e262d', shirt: '#f0e4cd', shirtS: '#d9cbb0',
    skirt: '#53705a', skirtS: '#3f5745', shoe: '#3a2a22', ink: '#3a2620',
    chainRed: '#ff3a28', chainCore: '#fff1df'
  };

  // ---------- static random set data ----------
  const R = rng(7);
  function makeRidge(y0, y1, step0, step1, seed) {
    const r = rng(seed), pts = []; let x = -60, up = true;
    while (x < W + 120) { pts.push([x, up ? lerp(y0, y0 + (y1 - y0) * 0.45, r()) : lerp(y0 + (y1 - y0) * 0.5, y1, r())]); x += lerp(step0, step1, r()); up = !up; }
    return pts;
  }
  const ridgeFar = makeRidge(330, 560, 70, 150, 11);
  const ridgeNear = makeRidge(470, 700, 80, 170, 23);
  function makeSpikes(x0, x1, base, tip0, tip1, w0, w1, seed) {
    const r = rng(seed), s = []; let x = x0;
    while (x < x1) { const w = lerp(w0, w1, r()); s.push([x, w, lerp(tip0, tip1, r())]); x += w * lerp(0.6, 1.0, r()); }
    return { s, base };
  }
  const stalBack = makeSpikes(-80, W + 80, 30, 140, 330, 70, 150, 31);
  const stalFront = makeSpikes(-80, W + 80, 10, 60, 210, 90, 190, 37);
  function makeFlames(x0, x1, n, hMin, hMax, seed) {
    const r = rng(seed), f = [];
    for (let i = 0; i < n; i++) f.push({ x: lerp(x0, x1, (i + 0.5 + (r() - 0.5) * 0.6) / n), h: lerp(hMin, hMax, r()), ph: r() * TAU, sp: lerp(2.5, 4.5, r()) });
    return f;
  }
  const flameSets = [];
  [[-60, 780], [1140, 1980]].forEach(([a, b], side) => {
    for (let L = 0; L < 4; L++) {
      flameSets.push({ L, x0: a, x1: b, tips: makeFlames(a, b, 9 + L * 2, 150 - L * 25, 390 - L * 70, 100 + side * 10 + L) });
    }
  });
  const cracks = [];
  for (let i = 0; i < 16; i++) {
    const r = rng(300 + i); let x = lerp(80, W - 80, r()), y = lerp(860, 1070, r());
    const pts = [[x, y]]; const dir = r() < 0.5 ? -1 : 1;
    for (let k = 0; k < 5; k++) { x += dir * lerp(30, 90, r()); y += lerp(-12, 12, r()); pts.push([x, y]); }
    cracks.push({ pts, ph: r() * TAU });
  }
  const embers = [];
  for (let i = 0; i < 110; i++) embers.push({ x: R() * W, y: R() * H, sp: lerp(25, 95, R()), sz: lerp(1.6, 5.5, R()), ph: R() * TAU, sw: lerp(10, 40, R()) });
  const glyphRng = rng(55);
  const glyphs = [];
  for (let i = 0; i < 36; i++) glyphs.push(Math.floor(glyphRng() * 5));

  // ---------- set pieces ----------
  function drawSky(c) {
    const g = c.createRadialGradient(960, 420, 40, 960, 470, 1050);
    g.addColorStop(0, P.skyIn); g.addColorStop(0.3, P.skyMid); g.addColorStop(0.62, P.skyOut); g.addColorStop(1, P.skyEdge);
    c.fillStyle = g; c.fillRect(-200, -200, W + 400, H + 400);
  }
  function drawRidge(c, pts, col, facet, base) {
    c.beginPath(); c.moveTo(pts[0][0], base);
    pts.forEach(p => c.lineTo(p[0], p[1])); c.lineTo(pts[pts.length - 1][0], base); c.closePath();
    c.fillStyle = col; c.fill();
    // low-poly facets: shade the right slope of every peak
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (a[1] < b[1]) poly(c, [a, b, [b[0] - (b[0] - a[0]) * 0.3, base], [a[0], base]], facet);
    }
  }
  function drawSpikes(c, d, col) {
    c.beginPath(); c.moveTo(-100, -100);
    d.s.forEach(([x, w, tip]) => { c.lineTo(x, d.base); c.lineTo(x + w * 0.5, tip); c.lineTo(x + w, d.base); });
    c.lineTo(W + 100, -100); c.closePath(); c.fillStyle = col; c.fill();
  }
  function drawWalls(c) {
    poly(c, [[-100, -100], [470, -100], [430, 160], [520, 300], [430, 470], [470, 620], [380, 900], [-100, 900]], P.wall);
    poly(c, [[430, 160], [520, 300], [430, 470], [360, 300]], '#5c2216');
    poly(c, [[W + 100, -100], [1450, -100], [1490, 160], [1400, 300], [1490, 470], [1450, 620], [1540, 900], [W + 100, 900]], P.wall);
    poly(c, [[1490, 160], [1400, 300], [1490, 470], [1560, 300]], '#5c2216');
    // glowing window slits in the far rock
    glow(c, '#ffcf70', 18);
    c.fillStyle = '#ffe9a8'; c.fillRect(1128, 470, 12, 58); c.fillRect(778, 520, 10, 44);
    noShadow(c);
  }
  function drawFlameBand(c, set, t) {
    const scale = [1, 0.86, 0.68, 0.46][set.L], base = 830;
    c.beginPath(); c.moveTo(set.x0 - 40, base + 10);
    set.tips.forEach((f, i) => {
      const h = f.h * (1 + 0.09 * Math.sin(t * f.sp * 1.6 + f.ph));
      const sway = Math.sin(t * f.sp + f.ph) * 10;
      const nx = i < set.tips.length - 1 ? set.tips[i + 1].x : set.x1 + 40;
      c.lineTo(f.x - 22, base - h * 0.35);
      c.lineTo(f.x + sway, base - h);
      c.lineTo(f.x + 20, base - h * 0.42);
      c.lineTo((f.x + nx) / 2, base - h * 0.28 + Math.sin(t * 3 + f.ph) * 6);
    });
    c.lineTo(set.x1 + 40, base + 10); c.closePath();
    c.fillStyle = P.flame[set.L]; c.fill();
    void scale;
  }
  function drawPillar(c, x, w) {
    const top = 290, bot = 845;
    c.shadowColor = 'rgba(20,4,0,0.5)'; c.shadowBlur = 18; c.shadowOffsetX = 6; c.shadowOffsetY = 6;
    c.fillStyle = P.pillar; c.fillRect(x, top, w, bot - top);
    noShadow(c);
    c.fillStyle = '#2f110c'; c.fillRect(x - 14, top - 26, w + 28, 32);
    c.fillStyle = '#47190f'; c.fillRect(x - 14, top - 26, w + 28, 8);
    c.fillStyle = P.pillarDark;
    for (let k = 1; k < 3; k++) c.fillRect(x + (w * k) / 3 - 4, top + 20, 8, bot - top - 40);
    glow(c, '#ff4a1a', 14);
    c.fillStyle = P.glyph; c.strokeStyle = P.glyph; c.lineWidth = 5; c.lineCap = 'butt';
    let gi = Math.floor(x) % 7;
    for (let row = 0; row < 7; row++) for (let col = 0; col < 3; col++) {
      const gx = x + (w * (col + 0.5)) / 3, gy = top + 55 + row * 72, s = 15;
      const g = glyphs[(gi++) % glyphs.length];
      if (g === 0) poly(c, [[gx, gy - s * 1.2], [gx + s * 0.75, gy], [gx, gy + s * 1.2], [gx - s * 0.75, gy]], P.glyph);
      else if (g === 1) { poly(c, [[gx - s, gy - s], [gx + s, gy - s], [gx, gy]], P.glyph); poly(c, [[gx - s, gy + s], [gx + s, gy + s], [gx, gy]], P.glyph); }
      else if (g === 2) { for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(gx + k * 9 - 4, gy + s); c.lineTo(gx + k * 9 + 4, gy - s); c.stroke(); } }
      else if (g === 3) { c.beginPath(); c.moveTo(gx - s, gy - s * 0.6); c.lineTo(gx, gy + s * 0.6); c.lineTo(gx + s, gy - s * 0.6); c.lineWidth = 6; c.stroke(); c.lineWidth = 5; }
      else { c.beginPath(); c.moveTo(gx - s, gy - s * 0.2); c.lineTo(gx, gy - s); c.lineTo(gx + s, gy - s * 0.2); c.moveTo(gx - s, gy + s * 0.8); c.lineTo(gx, gy); c.lineTo(gx + s, gy + s * 0.8); c.stroke(); }
    }
    noShadow(c);
  }
  function drawCage(c, x, y, s, t, ph) {
    c.save();
    c.translate(x, 0); c.rotate(Math.sin(t * 1.3 + ph) * 0.02); c.translate(-x, 0);
    line(c, x, -20, x, y - 62 * s, 3, '#2a0f0a', 'butt');
    for (let k = 0; k < 12; k++) ell(c, x, y - 70 * s - k * ((y - 70 * s) / 12), 3, 6, '#2a0f0a');
    // bulb glow
    glow(c, '#ffc860', 45);
    ell(c, x, y + 8 * s, 13 * s, 22 * s, '#fff3c4');
    noShadow(c);
    c.strokeStyle = '#2e130e'; c.lineWidth = 3.5 * s;
    c.beginPath(); c.arc(x, y - 30 * s, 36 * s, Math.PI, 0); c.stroke();
    for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(x + k * 15 * s, y - 30 * s - Math.sqrt(Math.max(0, 36 * 36 - (k * 15) ** 2)) * s); c.lineTo(x + k * 15 * s, y + 48 * s); c.stroke(); }
    c.beginPath(); c.moveTo(x - 36 * s, y - 30 * s); c.lineTo(x - 36 * s, y + 48 * s); c.moveTo(x + 36 * s, y - 30 * s); c.lineTo(x + 36 * s, y + 48 * s); c.stroke();
    c.fillStyle = '#2e130e'; c.fillRect(x - 40 * s, y + 46 * s, 80 * s, 9 * s);
    c.beginPath(); c.arc(x, y - 72 * s, 8 * s, 0, TAU); c.stroke();
    c.restore();
  }
  function drawHook(c, x, len) {
    line(c, x, -10, x, len, 3, '#2a0f0a', 'butt');
    c.beginPath(); c.arc(x - 12, len, 12, 0, Math.PI * 0.9); c.lineWidth = 5; c.strokeStyle = '#2a0f0a'; c.stroke();
  }
  function drawBrazier(c, x, t) {
    const y = 755;
    line(c, x - 40, y + 10, x - 60, 840, 6, '#2a0f0a', 'butt');
    line(c, x + 40, y + 10, x + 60, 840, 6, '#2a0f0a', 'butt');
    line(c, x, y + 10, x, 840, 6, '#2a0f0a', 'butt');
    // flames in bowl
    [['#e2461e', 1], ['#f6762a', 0.75], ['#ffcf6a', 0.45]].forEach(([col, k], i) => {
      c.beginPath(); c.moveTo(x - 62, y - 8);
      for (let j = 0; j < 5; j++) {
        const fx = x - 50 + j * 25, h = (40 + ((j * 37) % 30)) * k * (1 + 0.15 * Math.sin(t * 6 + j * 2 + i));
        c.lineTo(fx - 9, y - 10 - h * 0.3); c.lineTo(fx + Math.sin(t * 4 + j) * 4, y - 10 - h); c.lineTo(fx + 9, y - 10 - h * 0.3);
      }
      c.lineTo(x + 62, y - 8); c.closePath(); c.fillStyle = col; c.fill();
    });
    c.beginPath(); c.moveTo(x - 72, y - 10); c.quadraticCurveTo(x, y + 52, x + 72, y - 10); c.closePath();
    c.fillStyle = '#2c100b'; c.fill();
    c.fillStyle = '#4a1a10'; c.fillRect(x - 74, y - 14, 148, 7);
  }
  function drawSkull(c, x, y, s) {
    ell(c, x, y + 11 * s, 10 * s, 8 * s, P.skullS);
    circle(c, x, y, 15 * s, P.skull);
    ell(c, x + 6 * s, y + 2 * s, 7 * s, 12 * s, 'rgba(120,95,75,0.25)');
    ell(c, x - 5.5 * s, y + 2 * s, 4.2 * s, 5 * s, P.skullHole);
    ell(c, x + 5.5 * s, y + 2 * s, 4.2 * s, 5 * s, P.skullHole);
    c.fillStyle = P.skullHole; c.fillRect(x - 5 * s, y + 13 * s, 2 * s, 4 * s); c.fillRect(x - 1 * s, y + 13 * s, 2 * s, 4 * s); c.fillRect(x + 3 * s, y + 13 * s, 2 * s, 4 * s);
  }
  function drawSkullPile(c, cx, base, rows, s) {
    c.shadowColor = 'rgba(30,5,0,0.45)'; c.shadowBlur = 6; c.shadowOffsetY = 3;
    for (let r = 0; r < rows; r++) {
      const n = rows - r;
      for (let i = 0; i < n; i++) drawSkull(c, cx + (i - (n - 1) / 2) * 30 * s, base - 16 * s - r * 25 * s, s);
    }
    noShadow(c);
  }
  function drawFloor(c, t) {
    const g = c.createLinearGradient(0, 830, 0, H);
    g.addColorStop(0, P.floorTop); g.addColorStop(1, P.floorBot);
    c.fillStyle = g; c.fillRect(-300, 830, W + 600, H - 830 + 400);
    // rune circle
    c.strokeStyle = 'rgba(255,90,40,0.22)'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(960, 965, 720, 120, 0, 0, TAU); c.stroke();
    c.beginPath(); c.ellipse(960, 965, 610, 96, 0, 0, TAU); c.stroke();
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * TAU, x = 960 + Math.cos(a) * 665, y = 965 + Math.sin(a) * 108;
      c.beginPath(); c.moveTo(x - 6, y - 4); c.lineTo(x + 6, y + 4); c.stroke();
    }
    glow(c, P.lavaGlow, 12);
    cracks.forEach(cr => {
      c.beginPath(); c.moveTo(cr.pts[0][0], cr.pts[0][1]);
      cr.pts.forEach(p => c.lineTo(p[0], p[1]));
      c.strokeStyle = `rgba(255,150,60,${0.55 + 0.35 * Math.sin(t * 2 + cr.ph)})`; c.lineWidth = 3; c.lineCap = 'round'; c.stroke();
    });
    // back lava rim
    glow(c, '#ff9a30', 30);
    c.fillStyle = P.lava; c.fillRect(-300, 826, W + 600, 9);
    noShadow(c);
    c.fillStyle = '#ff9a3a'; c.fillRect(-300, 835, W + 600, 4);
  }

  // ---------- the demon ----------
  function demonPaths(jaw) {
    const head = new Path2D();
    [[900, 402], [1020, 402], [1050, 458], [1032, 532], [992, 568 + jaw * 22], [960, 578 + jaw * 26], [928, 568 + jaw * 22], [888, 532], [870, 458]]
      .forEach((p, i) => i ? head.lineTo(p[0], p[1]) : head.moveTo(p[0], p[1]));
    head.closePath();
    const horns = new Path2D();
    [1, -1].forEach(sd => {
      const X = x => (sd === 1 ? x : 1920 - x);
      horns.moveTo(X(888), 452);
      horns.bezierCurveTo(X(810), 440, X(785), 370, X(812), 300);
      horns.bezierCurveTo(X(822), 350, X(850), 380, X(935), 404);
      horns.closePath();
    });
    const body = new Path2D();
    [[590, 900], [600, 700], [655, 622], [800, 578], [900, 562], [1020, 562], [1120, 578], [1265, 622], [1320, 700], [1330, 900]]
      .forEach((p, i) => i ? body.lineTo(p[0], p[1]) : body.moveTo(p[0], p[1]));
    body.closePath();
    return { head, horns, body };
  }
  function drawDemon(c, t, o) {
    const by = Math.sin(t * 1.6) * 4 + (o.laugh ? Math.abs(Math.sin(t * 13)) * -6 : 0);
    const jaw = o.laugh ? 0.5 + 0.5 * Math.sin(t * 26) : 0.15;
    c.save(); c.translate(0, by);
    // aura
    const ag = c.createRadialGradient(960, 520, 50, 960, 520, 560);
    ag.addColorStop(0, 'rgba(255,215,120,0.35)'); ag.addColorStop(1, 'rgba(255,180,90,0)');
    c.fillStyle = ag; c.fillRect(300, 0, 1320, 1000);
    const p = demonPaths(jaw);
    // left arm (hangs, mostly hidden by flames)
    line(c, 670, 650, 600, 770, 78, P.demon); line(c, 600, 770, 590, 900, 70, P.demon);
    // raised right arm
    const ra = o.raise;
    const elb = [lerp(1350, 1345, ra), lerp(690, 610, ra)];
    const hand = [lerp(1400, 1365, ra), lerp(560, 470, ra)];
    line(c, 1240, 650, elb[0], elb[1], 82, P.demon); line(c, elb[0], elb[1], hand[0], hand[1], 70, P.demon);
    // hand + claws
    c.fillStyle = P.demon;
    const fingers = o.point
      ? [[-90, 95, 15], [-145, 28, 13], [-115, 30, 13], [-60, 28, 12], [-30, 24, 12]]
      : [[-150, 70, 13], [-118, 82, 14], [-90, 88, 14], [-62, 80, 13], [-28, 60, 12]];
    fingers.forEach(([ang, len, w], i) => {
      const a = (ang + Math.sin(t * 2 + i) * (o.point ? 1 : 5)) * Math.PI / 180;
      const tx = hand[0] + Math.cos(a) * len, ty = hand[1] - 25 + Math.sin(a) * len;
      const nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
      poly(c, [[hand[0] - nx, hand[1] - 25 - ny], [tx, ty], [hand[0] + nx, hand[1] - 25 + ny]], P.demon);
    });
    ell(c, hand[0], hand[1] - 10, 42, 46, P.demon);
    // body, neck, head
    c.fillStyle = P.demon; c.fill(p.body);
    c.fillRect(915, 520, 90, 70);
    poly(c, [[700, 640], [940, 600], [940, 780], [720, 760]], P.demonL);
    poly(c, [[1220, 640], [980, 600], [980, 780], [1200, 760]], P.demonL);
    for (let i = 0; i < 5; i++) {
      const y = 640 + i * 30;
      line(c, 735, y + 14, 905, y, 11, P.demonRib); line(c, 1185, y + 14, 1015, y, 11, P.demonRib);
    }
    glow(c, '#ff3a10', 25);
    poly(c, [[960, 606], [982, 648], [960, 696], [938, 648]], '#ff4a24');
    noShadow(c);
    c.fillStyle = P.demon; c.fill(p.horns); c.fill(p.head);
    c.fillStyle = P.demonL; c.beginPath(); c.moveTo(960, 402); c.lineTo(1020, 402); c.lineTo(1050, 458); c.lineTo(960, 470); c.closePath(); c.fill();
    // rim light
    c.strokeStyle = 'rgba(255,170,80,0.55)'; c.lineWidth = 3; c.stroke(p.horns); c.stroke(p.head);
    c.strokeStyle = 'rgba(255,150,70,0.35)'; c.stroke(p.body);
    // eyes
    const pulse = 0.75 + 0.25 * Math.sin(t * 4);
    glow(c, `rgba(255,190,40,${pulse})`, 34);
    poly(c, [[898, 462], [950, 482], [944, 496], [904, 484]], '#ffe36a');
    poly(c, [[1022, 462], [970, 482], [976, 496], [1016, 484]], '#ffe36a');
    // grin
    const top = s => [lerp(lerp(892, 960, s), lerp(960, 1028, s), s), lerp(lerp(506, 532, s), lerp(532, 506, s), s)];
    const botY = 560 + jaw * 34;
    const bot = s => [lerp(lerp(892, 960, s), lerp(960, 1028, s), s), lerp(lerp(506, botY, s), lerp(botY, 506, s), s)];
    c.beginPath(); for (let i = 0; i <= 20; i++) { const q = top(i / 20); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); }
    for (let i = 20; i >= 0; i--) { const q = bot(i / 20); c.lineTo(q[0], q[1]); }
    c.closePath(); c.fillStyle = '#ffc63e'; c.fill();
    noShadow(c);
    // teeth (dark zigzags biting into the glow)
    c.fillStyle = P.demon;
    [[top, bot], [bot, top]].forEach(([A, B]) => {
      c.beginPath(); const s0 = A(0); c.moveTo(s0[0], s0[1]);
      for (let i = 0; i < 9; i++) {
        const sa = i / 9, sm = (i + 0.5) / 9, sb = (i + 1) / 9;
        const a = A(sa), m1 = A(sm), m2 = B(sm), b = A(sb);
        c.lineTo(a[0], a[1]); c.lineTo(lerp(m1[0], m2[0], 0.42), lerp(m1[1], m2[1], 0.42)); c.lineTo(b[0], b[1]);
      }
      c.closePath(); c.fill();
    });
    c.restore();
  }

  function drawSet(c, t, o) {
    drawSky(c);
    drawRidge(c, ridgeFar, P.mtnFar, P.mtnFarF, 900);
    drawWalls(c);
    drawRidge(c, ridgeNear, P.mtnNear, P.mtnNearF, 900);
    drawSpikes(c, stalBack, P.ceil);
    drawDemon(c, t, o);
    drawSpikes(c, stalFront, P.ceilFront);
    drawHook(c, 330, 170); drawHook(c, 1600, 140); drawHook(c, 1380, 90);
    flameSets.forEach(s => drawFlameBand(c, s, t));
    drawFloor(c, t);
    drawPillar(c, 95, 260); drawPillar(c, 1565, 260);
    drawBrazier(c, 430, t); drawBrazier(c, 1490, t);
    drawCage(c, 650, 400, 1, t, 0); drawCage(c, 1190, 290, 1, t, 1.7); drawCage(c, 545, 260, 0.85, t, 3.1);
    drawSkullPile(c, 570, 842, 4, 1.05); drawSkullPile(c, 1350, 842, 4, 1.05);
    drawSkullPile(c, 245, 846, 2, 1); drawSkullPile(c, 1690, 846, 2, 1);
  }

  // ---------- the girl (cut-out puppet; local units, feet at 0,0, ~1000 tall) ----------
  function drawGirl(c, x, y, s, o) {
    c.save(); c.translate(x, y); c.scale(s, s);
    const cut = (on) => {
      if (on) { c.shadowColor = 'rgba(35,6,0,0.38)'; c.shadowBlur = 14 * s; c.shadowOffsetX = 4 * s; c.shadowOffsetY = 6 * s; }
      else noShadow(c);
    };
    const tremble = o.tremble ? Math.sin(o.t * 55) * 3 : 0;
    c.translate(tremble, 0);
    cut(true);
    // back hair
    c.beginPath(); c.roundRect(-185, -965, 370, 480, [170, 170, 60, 60]); c.fillStyle = P.hair; c.fill();
    // shoes
    ell(c, -55, -18, 55, 24, P.shoe); ell(c, 55, -18, 55, 24, P.shoe);
    // skirt
    poly(c, [[-118, -410], [118, -410], [152, -45], [-152, -45]], P.skirt);
    cut(false);
    c.fillStyle = P.skirtS; c.fillRect(-152, -70, 304, 25);
    line(c, -50, -380, -62, -80, 5, P.skirtS); line(c, 45, -380, 58, -80, 5, P.skirtS);
    cut(true);
    // torso
    c.beginPath(); c.roundRect(-122, -650, 244, 290, 40); c.fillStyle = P.shirt; c.fill();
    // upper arms
    const sleeve = 64;
    line(c, -140, -600, -152, -470, sleeve, P.shirt, 'round');
    if (o.pose !== 'point') line(c, 140, -600, 152, -470, sleeve, P.shirt, 'round');
    // shawl
    poly(c, [[-82, -660], [-168, -615], [-176, -500], [0, -432], [176, -500], [168, -615], [82, -660]], P.shawl);
    cut(false);
    c.strokeStyle = P.shawlS; c.lineWidth = 5; c.lineCap = 'round';
    for (let k = 0; k <= 12; k++) {
      const q = k / 12, px = lerp(-176, 0, q), py = lerp(-500, -432, q);
      c.beginPath(); c.moveTo(px, py - 4); c.lineTo(px - 2, py + 22); c.stroke();
      c.beginPath(); c.moveTo(-px, py - 4); c.lineTo(-px + 2, py + 22); c.stroke();
    }
    line(c, 0, -650, 0, -560, 6, P.shawlS); circle(c, 0, -600, 9, '#7d1e25');
    cut(true);
    // forearms + hands
    const hand = (hx, hy, rot) => {
      c.save(); c.translate(hx, hy); c.rotate(rot || 0);
      ell(c, 0, 0, 32, 27, P.skin); ell(c, -6, -22, 12, 9, P.skin);
      c.restore();
    };
    if (o.pose === 'point') {
      line(c, -150, -488, 92, -525, 58, P.shirt, 'round'); hand(108, -528, -0.2);
      const k = o.pointK;
      const ex = lerp(170, 300, k), ey = lerp(-470, -548, k);
      line(c, 135, -600, ex, ey, 62, P.shirt, 'round');
      cut(false); line(c, ex - 4, ey - 25, ex + 4, ey + 25, 10, P.shirtS, 'butt'); cut(true);
      ell(c, ex + 28, ey + 6, 32, 26, P.skin, 0.4);
      line(c, ex + 40, ey + 12, ex + 92, ey + 40, 19, P.skin);
    } else {
      line(c, 150, -478, -92, -512, 58, P.shirt, 'round'); hand(-108, -515, 0.3);
      line(c, -150, -488, 92, -540, 58, P.shirt, 'round'); hand(108, -544, -0.3);
    }
    // neck
    c.fillStyle = P.skinS; c.fillRect(-38, -690, 76, 50);
    // head group
    c.save(); c.translate(0, -650); c.rotate(o.tilt || 0); c.translate(0, 650);
    // ear + earring
    ell(c, -166, -785, 20, 30, P.skinS);
    cut(false); glow(c, '#ffc040', 8); circle(c, -170, -748, 8, '#f2b636'); cut(true);
    ell(c, 0, -805, 168, 178, P.skin);
    cut(false);
    // soft chin shade
    c.save(); c.beginPath(); c.ellipse(0, -805, 168, 178, 0, 0, TAU); c.clip();
    const hg = c.createLinearGradient(0, -760, 0, -625);
    hg.addColorStop(0, 'rgba(200,130,90,0)'); hg.addColorStop(1, 'rgba(190,120,85,0.35)');
    c.fillStyle = hg; c.fillRect(-180, -760, 360, 140); c.restore();
    // side hair strands framing face
    poly(c, [[-170, -880], [-180, -700], [-160, -690], [-148, -860]], P.hair);
    poly(c, [[170, -880], [180, -700], [160, -690], [148, -860]], P.hair);
    // bandana
    cut(true);
    poly(c, [[-160, -870], [-238, -800], [-212, -752], [-140, -838]], P.bandS);
    c.beginPath(); c.moveTo(-180, -835); c.bezierCurveTo(-200, -1045, 195, -1055, 180, -878);
    c.quadraticCurveTo(0, -915, -180, -835); c.closePath(); c.fillStyle = P.band; c.fill();
    cut(false);
    c.beginPath(); c.moveTo(-180, -835); c.quadraticCurveTo(0, -915, 180, -878); c.lineWidth = 16; c.strokeStyle = P.bandS; c.stroke();
    c.beginPath(); c.moveTo(-60, -1000); c.quadraticCurveTo(40, -960, 120, -985); c.lineWidth = 4; c.strokeStyle = 'rgba(160,110,30,0.5)'; c.stroke();
    // eyes
    const ey = -800, ery = o.face === 'scared' ? 60 : 50;
    const eye = (ex, inner) => {
      c.beginPath(); c.ellipse(ex, ey, 62, ery, 0, 0, TAU); c.fillStyle = '#fbf7ef'; c.fill();
      c.save(); c.beginPath(); c.ellipse(ex, ey, 62, ery, 0, 0, TAU); c.clip();
      const px = ex + o.look[0] * 26, py = ey + o.look[1] * 22, pr = o.face === 'scared' ? 13 : 17;
      circle(c, px, py, pr, '#71432a'); circle(c, px, py, pr * 0.5, '#1d120e'); circle(c, px - pr * 0.35, py - pr * 0.4, pr * 0.28, '#fff');
      let lid = o.face === 'angry' || o.face === 'talk' ? 0.36 : 0.0;
      lid = Math.max(lid, o.blink || 0);
      if (lid > 0) {
        const slant = o.face === 'scared' ? 0 : 0.45;
        const yl = ey - ery + 2 * ery * lid;
        const yo = yl - slant * 26 * (lid < 0.95 ? 1 : 0), yi = yl + slant * 26 * (lid < 0.95 ? 1 : 0);
        c.beginPath(); c.moveTo(ex - inner * 70, yo); c.lineTo(ex + inner * 70, yi); c.lineTo(ex + inner * 70, ey - 120); c.lineTo(ex - inner * 70, ey - 120); c.closePath();
        c.fillStyle = P.skin; c.fill();
        c.beginPath(); c.moveTo(ex - inner * 70, yo); c.lineTo(ex + inner * 70, yi); c.lineWidth = 5; c.strokeStyle = P.ink; c.stroke();
      }
      c.restore();
      if ((o.blink || 0) >= 0.95) {
        c.beginPath(); c.ellipse(ex, ey, 62, ery, 0, 0, TAU); c.fillStyle = P.skin; c.fill();
        c.beginPath(); c.moveTo(ex - 52, ey + 4); c.quadraticCurveTo(ex, ey + 24, ex + 52, ey + 4); c.lineWidth = 6; c.strokeStyle = P.ink; c.stroke();
        return;
      }
      c.beginPath(); c.ellipse(ex, ey, 62, ery, 0, 0, TAU); c.lineWidth = 3.5; c.strokeStyle = P.ink; c.stroke();
    };
    eye(-60, 1); eye(60, -1);
    // brows
    c.lineCap = 'round'; c.strokeStyle = '#3b2620'; c.lineWidth = 17;
    if (o.face === 'scared') {
      c.beginPath(); c.moveTo(-112, -868); c.quadraticCurveTo(-70, -890, -24, -884); c.stroke();
      c.beginPath(); c.moveTo(112, -868); c.quadraticCurveTo(70, -890, 24, -884); c.stroke();
    } else {
      const b = o.browBob || 0;
      c.beginPath(); c.moveTo(-118, -880 - b); c.lineTo(-22, -846 + b); c.stroke();
      c.beginPath(); c.moveTo(118, -880 - b); c.lineTo(22, -846 + b); c.stroke();
    }
    // nose
    c.beginPath(); c.moveTo(-6, -752); c.quadraticCurveTo(10, -744, 2, -734); c.lineWidth = 5; c.strokeStyle = '#c98f6c'; c.stroke();
    // mouth
    if (o.face === 'scared') {
      ell(c, 0, -690, 24, 30, '#4a1d1d'); ell(c, 0, -676, 14, 10, '#b5454a');
    } else {
      const open = o.face === 'talk' ? o.mouth : 0;
      const mh = 40 + open * 34;
      c.save(); c.translate(0, -700); c.rotate(-0.04);
      c.beginPath(); c.roundRect(-58, -mh / 2, 116, mh, 16);
      c.fillStyle = open > 0.05 ? '#4a1d1d' : '#fbf7ef'; c.fill();
      if (open > 0.05) {
        c.save(); c.clip();
        c.fillStyle = '#fbf7ef'; c.fillRect(-58, -mh / 2, 116, 16); c.fillRect(-58, mh / 2 - 13, 116, 13);
        c.restore();
      }
      c.lineWidth = 4.5; c.strokeStyle = P.ink; c.beginPath(); c.roundRect(-58, -mh / 2, 116, mh, 16); c.stroke();
      c.lineWidth = 3;
      if (open <= 0.05) {
        c.beginPath(); c.moveTo(-58, 0); c.lineTo(58, 0);
        for (let k = -2; k <= 2; k++) { c.moveTo(k * 21, -mh / 2); c.lineTo(k * 21, mh / 2); }
        c.stroke();
      }
      c.restore();
    }
    c.restore(); // head
    c.restore();
  }

  // girl drawn on its own layer so it can get rim light / warm grade
  function girlLayer(camFn, gx, gy, gs, o, light) {
    const c = charC.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
    camFn(c);
    drawGirl(c, gx, gy, gs, o);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    const g = c.createLinearGradient(W * 0.85, 0, W * 0.15, H);
    g.addColorStop(0, `rgba(255,150,60,${0.22 + light.warm})`); g.addColorStop(0.55, 'rgba(255,140,60,0.04)'); g.addColorStop(1, 'rgba(70,10,0,0.28)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (light.gold > 0) { c.fillStyle = `rgba(255,232,150,${light.gold * 0.4})`; c.fillRect(0, 0, W, H); }
    c.globalCompositeOperation = 'source-over';
    ctx.drawImage(charC, 0, 0);
  }

  // ---------- chain ----------
  function drawChain(c, x0, y0, x1, y1, s, t) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy); if (L < 2) return;
    const ang = Math.atan2(dy, dx), ux = dx / L, uy = dy / L;
    glow(c, 'rgba(255,60,30,0.9)', 22 * s);
    line(c, x0, y0, x1, y1, 7 * s, 'rgba(255,70,40,0.55)', 'butt');
    noShadow(c);
    const seg = 34 * s; let d = 0, k = 0;
    while (d < L) {
      const e = Math.min(d + seg, L);
      line(c, x0 + ux * d, y0 + uy * d, x0 + ux * e, y0 + uy * e, 6 * s, k % 2 ? P.chainRed : P.chainCore, 'butt');
      d = e; k++;
    }
    glow(c, '#ff2a10', 16 * s);
    c.strokeStyle = P.chainRed; c.lineWidth = 5.5 * s;
    for (let dd = seg * 0.5; dd < L - seg * 0.3; dd += seg * 2) {
      c.beginPath(); c.ellipse(x0 + ux * dd, y0 + uy * dd, 24 * s, 15 * s, ang, 0, TAU); c.stroke();
    }
    noShadow(c);
  }
  function drawShackle(c, x, y, s) {
    c.shadowColor = 'rgba(255,60,20,0.7)'; c.shadowBlur = 16 * s;
    c.beginPath(); c.arc(x, y, 34 * s, Math.PI, 0); c.lineWidth = 13 * s; c.strokeStyle = '#1e0a07'; c.stroke();
    noShadow(c);
    ell(c, x, y + 4 * s, 52 * s, 10 * s, 'rgba(10,2,0,0.5)');
    c.fillStyle = '#1e0a07'; c.fillRect(x - 48 * s, y - 2 * s, 28 * s, 10 * s); c.fillRect(x + 20 * s, y - 2 * s, 28 * s, 10 * s);
  }

  // ---------- light beam ----------
  function drawBeam(c, x, w, a, t) {
    if (a <= 0) return;
    c.save(); c.globalAlpha = a;
    const g = c.createLinearGradient(x - w, 0, x + w, 0);
    g.addColorStop(0, 'rgba(255,214,120,0)'); g.addColorStop(0.25, 'rgba(255,214,120,0.75)');
    g.addColorStop(0.5, 'rgba(255,252,230,1)'); g.addColorStop(0.75, 'rgba(255,214,120,0.75)'); g.addColorStop(1, 'rgba(255,214,120,0)');
    c.fillStyle = g; c.fillRect(x - w, -200, w * 2, 1240);
    const fg = c.createRadialGradient(x, 1040, 5, x, 1040, 160);
    fg.addColorStop(0, 'rgba(255,240,180,0.9)'); fg.addColorStop(1, 'rgba(255,200,100,0)');
    c.fillStyle = fg; c.beginPath(); c.ellipse(x, 1040, 170, 40, 0, 0, TAU); c.fill();
    // sparkles
    const r = rng(99);
    for (let i = 0; i < 26; i++) {
      const sx = x + (r() - 0.5) * 220, sp = lerp(40, 110, r()), ph = r();
      const sy = 1060 - ((t * sp + ph * 400) % 400);
      const sz = lerp(3, 8, r()) * (0.6 + 0.4 * Math.sin(t * 8 + i));
      c.fillStyle = r() < 0.5 ? '#fff6c8' : '#ffd25a';
      poly(c, [[sx, sy - sz], [sx + sz * 0.6, sy], [sx, sy + sz], [sx - sz * 0.6, sy]], null); c.fill();
    }
    c.restore();
  }

  function drawEmbers(c, t, scale, alpha) {
    embers.forEach((e, i) => {
      const y = ((e.y - e.sp * t) % (H + 60) + H + 60) % (H + 60) - 30;
      const x = e.x + Math.sin(t * 0.8 + e.ph) * e.sw;
      const a = alpha * (0.55 + 0.45 * Math.sin(t * 5 + e.ph * 3));
      c.fillStyle = i % 3 ? `rgba(255,190,90,${a})` : `rgba(255,236,170,${a})`;
      c.beginPath(); c.arc(x, y, e.sz * scale, 0, TAU); c.fill();
    });
  }

  function sparks(c, t, t0, x, y, s) {
    const k = t - t0; if (k < 0 || k > 0.9) return;
    const r = rng(5);
    glow(c, '#ff9a30', 10);
    for (let i = 0; i < 46; i++) {
      const a = -Math.PI * r(), v = lerp(250, 900, r()) * s;
      const px = x + Math.cos(a) * v * k, py = y + Math.sin(a) * v * k + 900 * s * k * k;
      const al = 1 - k / 0.9;
      c.fillStyle = `rgba(255,${Math.floor(lerp(180, 240, r()))},120,${al})`;
      c.fillRect(px, py, 6 * s, 6 * s);
    }
    noShadow(c);
  }

  // ---------- frame ----------
  const T_IMPACT = 4.35;
  window.renderFrame = function (t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);

    const GX = 880, GY = 1045, GS = 0.26;      // girl in wide shots
    const AX = 1010, AY = 1000;                // floor anchor (world)
    const MOUTH = [960, 528];

    if (t < 6.8) {
      // ---------------- wide shots ----------------
      let zoom, cx, cy, sx = 0, sy = 0, demonO, face, look, beamA, chainK = 0;
      if (t < 3.6) {
        const k = smooth(prog(t, 0, 3.6));
        zoom = lerp(1.0, 1.07, k); cx = lerp(960, 930, k); cy = lerp(545, 590, k);
        demonO = { raise: 0, point: false, laugh: t > 2.3 };
        face = 'scared'; look = [0.1, -0.85];
        beamA = smooth(prog(t, 0.2, 0.9)) * (0.9 + 0.1 * Math.sin(t * 9));
      } else {
        const k = smooth(prog(t, 3.6, 6.8));
        zoom = lerp(1.1, 1.0, k); cx = 960; cy = lerp(500, 560, k);
        demonO = { raise: easeOutBack(prog(t, 3.6, 3.95)), point: true, laugh: t > T_IMPACT + 0.1 && t < 6.0 };
        const after = t > T_IMPACT;
        face = after ? 'angry' : 'scared'; look = after ? [0.35, -0.1] : [0.2, -0.8];
        beamA = after ? Math.max(0, 1 - (t - T_IMPACT) / 0.15) : 1;
        chainK = easeIn(prog(t, 3.95, T_IMPACT));
        const sh = t > T_IMPACT ? 22 * Math.exp(-(t - T_IMPACT) * 5) : 0;
        sx = Math.sin(t * 71) * sh; sy = Math.cos(t * 63) * sh;
      }
      const cam = c => c.setTransform(zoom, 0, 0, zoom, W / 2 - cx * zoom + sx, H / 2 - cy * zoom + sy);
      cam(ctx);
      drawSet(ctx, t, demonO);
      ell(ctx, GX, GY, 70, 13, 'rgba(15,3,0,0.55)');
      if (chainK > 0) {
        const ex = lerp(MOUTH[0], AX, chainK), ey = lerp(MOUTH[1], AY, chainK);
        if (t >= T_IMPACT) drawShackle(ctx, AX, AY, 0.5);
        drawChain(ctx, MOUTH[0], MOUTH[1], ex, ey, 0.55, t);
        if (t >= T_IMPACT) drawChain(ctx, AX, AY, GX + 18, GY - 12, 0.4, t);
      }
      drawBeam(ctx, GX, 62, beamA, t);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      girlLayer(cam, GX, GY, GS, {
        t, pose: 'hug', face, look, tremble: face === 'scared',
        blink: 0, tilt: face === 'scared' ? -0.05 : 0.02
      }, { warm: 0.05, gold: beamA });
      cam(ctx);
      sparks(ctx, t, T_IMPACT, AX, AY, 0.6);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // impact flash
      if (t > T_IMPACT && t < T_IMPACT + 0.3) {
        ctx.fillStyle = `rgba(255,215,160,${0.75 * (1 - (t - T_IMPACT) / 0.3)})`; ctx.fillRect(0, 0, W, H);
      }
      drawEmbers(ctx, t, 1, 0.9);
    } else {
      // ---------------- close-up ----------------
      const k = smooth(prog(t, 6.8, 10));
      const push = lerp(1.0, 1.05, k);
      // blurred background (depth of field)
      const b = bgC.getContext('2d');
      b.setTransform(1, 0, 0, 1, 0, 0); b.filter = 'none';
      const bz = 2.0 * push;
      b.setTransform(bz, 0, 0, bz, W / 2 - 940 * bz, H / 2 - 690 * bz);
      drawSet(b, t, { raise: 1, point: true, laugh: false });
      b.setTransform(1, 0, 0, 1, 0, 0);
      ctx.filter = 'blur(7px)'; ctx.drawImage(bgC, 0, 0); ctx.filter = 'none';
      ctx.fillStyle = 'rgba(40,8,2,0.18)'; ctx.fillRect(0, 0, W, H);

      const cam = c => c.setTransform(push, 0, 0, push, W / 2 - 960 * push, H / 2 - 540 * push);
      cam(ctx);
      const ax = 1000, ay = 880;
      drawChain(ctx, ax, -120, ax, ay, 1.35, t);
      drawShackle(ctx, ax, ay, 1.2);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const pointing = t > 8.05;
      const talking = t > 8.2 && t < 9.5;
      const mouth = talking ? Math.max(0, Math.sin((t - 8.2) * 17)) * (0.6 + 0.4 * Math.sin(t * 5)) : 0;
      const blinkAt = (tb) => { const d = Math.abs(t - tb); return d < 0.09 ? 1 : 0; };
      girlLayer(cam, 500, 1430 + Math.sin(t * 2.2) * 6, 1.15, {
        t, pose: pointing ? 'point' : 'hug', pointK: easeOutBack(prog(t, 8.05, 8.35)),
        face: talking ? 'talk' : 'angry', mouth,
        look: pointing && t < 8.7 ? [0.6, 0.35] : [0.25, 0.05],
        blink: Math.max(blinkAt(7.45), blinkAt(9.6)), tilt: Math.sin(t * 1.7) * 0.025 + (talking ? Math.sin(t * 9) * 0.02 : 0),
        browBob: talking ? Math.abs(Math.sin(t * 8)) * 6 : 0
      }, { warm: 0.08, gold: 0 });
      cam(ctx);
      // foreground diagonal chain toward her ankle (in front of the girl)
      drawChain(ctx, ax, ay, 520, 1140, 1.35, t);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      drawEmbers(ctx, t, 1.6, 0.85);
    }

    // ---------- grade: bloom + vignette + fade ----------
    const bc = bloomC.getContext('2d');
    bc.filter = 'blur(5px)'; bc.clearRect(0, 0, W / 4, H / 4); bc.drawImage(cv, 0, 0, W / 4, H / 4); bc.filter = 'none';
    ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.22; ctx.drawImage(bloomC, 0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 1.05);
    vg.addColorStop(0, 'rgba(25,4,0,0)'); vg.addColorStop(1, 'rgba(25,4,0,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    const fade = Math.max(1 - prog(t, 0, 0.35), prog(t, 9.65, 10));
    if (fade > 0) { ctx.fillStyle = `rgba(0,0,0,${fade})`; ctx.fillRect(0, 0, W, H); }
  };
})();
