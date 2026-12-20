// Videos: built from the list in videos.js
{
  const list = document.getElementById('video-list');
  for (const v of VIDEOS) {
    const fig = document.createElement('figure');
    const vid = document.createElement('video');
    vid.controls = true; vid.playsInline = true; vid.muted = true; vid.preload = 'metadata';
    if (v.poster) vid.poster = v.poster;
    vid.src = v.file;
    vid.setAttribute('aria-label', v.title);
    const cap = document.createElement('figcaption');
    const h = document.createElement('h3'); h.textContent = v.title;
    const p = document.createElement('p'); p.textContent = v.text;
    cap.append(h, p); fig.append(vid, cap); list.append(fig);
  }
}

// The walking robot. A trot with two-link inverse kinematics, over 10 cm stairs and a 25 degree ramp.
// The outline is the "simulated" robot. The solid one is the same robot with noise, lag and rough ground.
{
  const cv = document.getElementById('walker'), cx = cv.getContext('2d');
  const gapEl = document.getElementById('gap'), errEl = document.getElementById('err'), btn = document.getElementById('pause');
  const L = 0.213, HALF = 0.2, STAND = 0.3, V = 0.5, T = 0.56;         // metres, m/s, seconds
  const STEP = 0.1, TREAD = 0.3, N = 5, X0 = 1.3, TOP = STEP * N;
  const X1 = X0 + TREAD * (N - 1), X2 = X1 + 1.2, X3 = X2 + TOP / Math.tan(25 * Math.PI / 180), P = X3 + 0.9;

  const mod = (a, n) => ((a % n) + n) % n;
  const ease = s => { s = Math.min(1, Math.max(0, s)); return s * s * (3 - 2 * s); };
  const bumps = x => Math.sin(x * 9.1) * 0.5 + Math.sin(x * 17.3 + 1) * 0.3 + Math.sin(x * 31.7 + 2) * 0.2;

  function ground(x, g) {
    const m = mod(x, P); let h = 0;
    if (m >= X0 && m < X1) h = STEP * (Math.floor((m - X0) / TREAD + 1e-9) + 1);
    else if (m >= X1 && m < X2) h = TOP;
    else if (m >= X2 && m < X3) h = TOP * (1 - (m - X2) / (X3 - X2));
    return h + g * 0.014 * bumps(x);
  }
  // keep feet off the stair edges
  function safe(x) {
    const m = mod(x, P);
    for (let k = 0; k < N; k++) { const d = m - (X0 + k * TREAD); if (d > -0.07 && d < 0.05) return x + (0.05 - d); }
    return x;
  }

  function makeRobot(x) {
    const r = { x, z: ground(x, 0) + STAND, a: 0, feet: [] };
    for (let i = 0; i < 4; i++) {
      const front = i < 2, fx = safe(x + (front ? HALF : -HALF));
      r.feet.push({ front, near: i % 2 === 0, ph: (i === 0 || i === 3) ? 0 : 0.5, x: fx, z: ground(fx, 0), from: null, to: null, gz: ground(fx, 0) });
    }
    return r;
  }

  function step(r, t, dt, g) {
    const want = V * t - g * (0.07 + 0.05 * Math.sin(t * 0.9) + 0.02 * Math.sin(t * 2.3));
    r.x += (want - r.x) * Math.min(1, dt * 12);
    let zf = 0, zr = 0;
    for (const f of r.feet) {
      const ph = mod(t / T + f.ph, 1), hip = r.x + (f.front ? HALF : -HALF);
      if (ph < 0.5) {
        const s = ph * 2;
        if (!f.from) {
          const jitter = g * 0.035 * bumps(t * 3 + (f.front ? 1 : 5) + (f.near ? 2 : 0));
          const tx = safe(hip + V * T * 0.5 + jitter);
          f.from = { x: f.x, z: f.z }; f.to = { x: tx, z: ground(tx, g) };
        }
        const up = f.to.z > f.from.z;
        f.x = f.from.x + (f.to.x - f.from.x) * ease(up ? (s - 0.2) / 0.75 : s);
        f.z = f.from.z + (f.to.z - f.from.z) * ease(up ? s / 0.55 : (s - 0.35) / 0.65) + 0.055 * Math.sin(Math.PI * s);
        f.gz = f.from.z + (f.to.z - f.from.z) * ease(s);
      } else {
        if (f.from) { f.x = f.to.x; f.z = f.gz = f.to.z; f.from = null; }
      }
      if (f.front) zf += f.gz / 2; else zr += f.gz / 2;
    }
    const k = Math.min(1, dt * (9 - 4 * g));
    r.z += ((zf + zr) / 2 + STAND + g * 0.012 * Math.sin(t * 7.1) - r.z) * k;
    r.a += (Math.atan2(zf - zr, 2 * HALF) + g * 0.06 * Math.sin(t * 5.3) - r.a) * k;
  }

  let W = 0, H = 0, S = 1, cam = { x: 0, z: 0 }, col = {};
  const px = x => W * 0.42 + (x - cam.x) * S, py = z => H * 0.7 - (z - cam.z) * S;

  function colours() {
    const probe = document.createElement('i'); document.body.append(probe);
    for (const n of ['deep', 'robot', 'robot-far', 'ghost']) { probe.style.color = `var(--${n})`; col[n] = getComputedStyle(probe).color; }
    probe.remove();
  }
  function size() {
    const b = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    W = b.width; H = b.height; cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    cx.setTransform(d, 0, 0, d, 0, 0);
    S = Math.min(390, Math.max(190, W / 3.6), H / 0.98);
  }

  function leg(r, f, width, colour) {
    const s = f.front ? HALF : -HALF, hx = r.x + s * Math.cos(r.a), hz = r.z + s * Math.sin(r.a);
    let dx = f.x - hx, dz = f.z - hz, d = Math.hypot(dx, dz); const max = 2 * L - 0.004;
    if (d > max) { dx *= max / d; dz *= max / d; d = max; }
    const h = Math.sqrt(Math.max(0, L * L - d * d / 4));
    const kx = hx + dx / 2 + (dz / d) * h, kz = hz + dz / 2 - (dx / d) * h;    // knee points backwards
    cx.strokeStyle = colour; cx.lineCap = cx.lineJoin = 'round'; cx.lineWidth = width;
    cx.beginPath(); cx.moveTo(px(hx), py(hz)); cx.lineTo(px(kx), py(kz)); cx.lineTo(px(hx + dx), py(hz + dz)); cx.stroke();
  }

  function body(r, fill, stroke) {
    cx.save(); cx.translate(px(r.x), py(r.z)); cx.rotate(-r.a);
    const b = new Path2D();
    b.roundRect(-0.27 * S, -0.075 * S, 0.52 * S, 0.125 * S, 0.04 * S);
    const head = new Path2D();
    head.roundRect(0.235 * S, -0.06 * S, 0.12 * S, 0.09 * S, 0.03 * S);
    if (fill) { cx.fillStyle = fill; cx.fill(b); cx.fill(head); cx.fillStyle = col.ghost; cx.beginPath(); cx.arc(0.318 * S, -0.018 * S, 0.016 * S, 0, 7); cx.fill(); }
    if (stroke) { cx.strokeStyle = stroke; cx.lineWidth = 2; cx.stroke(b); cx.stroke(head); }
    cx.restore();
  }

  function draw(g) {
    cx.clearRect(0, 0, W, H);
    const a = cam.x - W * 0.42 / S - 0.1, z = cam.x + W * 0.58 / S + 0.1;
    cx.fillStyle = col.deep; cx.beginPath(); cx.moveTo(px(a), H + 2);
    for (let x = a; x <= z; x += 2 / S) cx.lineTo(px(x), py(ground(x, g)));
    cx.lineTo(px(z), H + 2); cx.closePath(); cx.fill();
    const w = 0.042 * S;
    for (const f of real.feet) if (!f.near) leg(real, f, w, col['robot-far']);
    body(real, col.robot);
    for (const f of real.feet) if (f.near) leg(real, f, w, col.robot);
    for (const f of sim.feet) leg(sim, f, 2, col.ghost);
    body(sim, null, col.ghost);
  }

  let t = 0.6 / V, sim = makeRobot(0.6), real = makeRobot(0.6), run = !matchMedia('(prefers-reduced-motion:reduce)').matches, seen = true, last = 0, tick = 0, g = gapEl.value / 100;
  function advance(dt) {
    g += (gapEl.value / 100 - g) * Math.min(1, dt * 5);
    t += dt; step(sim, t, dt, 0); step(real, t, dt, g);
    cam.x = V * t; cam.z += (ground(sim.x, 0) * 0.82 - cam.z) * Math.min(1, dt * 2.2);
  }
  function show() { errEl.textContent = (Math.hypot(sim.x - real.x, sim.z - real.z) * 100).toFixed(1) + ' cm'; }
  function frame(now) {
    const dt = Math.min(0.04, (now - last) / 1000 || 0); last = now;
    if (run && seen && W) { advance(dt / 2); advance(dt / 2); draw(g); if (++tick % 10 === 0) show(); }
    requestAnimationFrame(frame);
  }
  function still() { draw(g); show(); }
  btn.textContent = run ? 'Pause' : 'Play';
  btn.addEventListener('click', () => { run = !run; btn.textContent = run ? 'Pause' : 'Play'; });
  gapEl.addEventListener('input', () => { if (!run) { for (let i = 0; i < 120; i++) advance(0.01); still(); } });
  const restyle = () => { colours(); still(); };
  const ro = new ResizeObserver(() => { size(); still(); }); colours(); size(); ro.observe(cv);
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', restyle);
  new MutationObserver(restyle).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  new IntersectionObserver(e => { seen = e[0].isIntersecting; }).observe(cv);
  for (let i = 0; i < 300; i++) advance(0.01);
  still(); requestAnimationFrame(frame);
}
