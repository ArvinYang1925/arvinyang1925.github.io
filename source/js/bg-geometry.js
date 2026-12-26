/**
 * 背景幾何動畫：透視網格 + 少量光點連線 + 偶爾劃過的訊號
 * 想調整效果，改 SETTINGS 就好；顏色在 source/_data/styles.styl
 */
(() => {
  'use strict';

  const SETTINGS = {
    fps: 30,
    postStrength: 0.55, // 首頁以外的頁面，濃度乘上這個比例
    gridAlpha: 0.13,
    gridSpeed: 0.05, // 每秒前進幾格
    dots: 7,
    dotAlpha: 0.4,
    dotSpeed: 0.006, // 每秒移動畫面的幾分之幾
    linkAlpha: 0.2,
    linkDistance: 0.3, // 相對於畫面對角線
    signalAlpha: 0.6,
    signalEvery: [6, 10], // 秒
    signalDuration: 2.6
  };

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.id = 'bg-geometry';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const darkMode = matchMedia('(prefers-color-scheme: dark)');
  const isHome = Boolean(document.querySelector('.main-inner.index'));
  const rand = (min, max) => min + Math.random() * (max - min);

  let width = 0;
  let height = 0;
  let colors = {};
  let strength = 1;
  let time = 0;
  let last = 0;
  let frame = 0;
  let signal = null;
  let nextSignal = 2.5; // 第一道訊號早一點出現

  // 位置用 0~1 表示，視窗縮放時不會跑掉
  const dots = Array.from({ length: SETTINGS.dots }, () => {
    const angle = rand(0, Math.PI * 2);
    const speed = SETTINGS.dotSpeed * rand(0.6, 1.4);
    return { x: Math.random(), y: Math.random(), vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r: rand(1.4, 2.4) };
  });

  const rgba = (name, alpha) => `rgba(${colors[name]}, ${Math.max(0, alpha * strength).toFixed(3)})`;

  function readColors() {
    const css = getComputedStyle(document.documentElement);
    const get = name => css.getPropertyValue(name).trim();
    colors = { line: get('--bg-line'), dot: get('--bg-dot'), signal: get('--bg-signal') };
    strength = (parseFloat(get('--bg-strength')) || 1) * (isHome ? 1 : SETTINGS.postStrength);
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  // 消失點放在畫面右上外側，網格就會自然傾斜
  const vanishing = () => ({ x: width * 1.12, y: height * 0.16 });

  // 第 n 條縱深線在畫面底部的 x 座標
  const railX = n => vanishing().x + n * Math.max(150, width * 0.17);

  function line(x1, y1, x2, y2) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }

  function drawGrid() {
    const vp = vanishing();
    const depth = height - vp.y;
    const tilt = width * 0.018;
    const fade = ctx.createLinearGradient(0, vp.y, 0, height);
    fade.addColorStop(0, rgba('line', 0));
    fade.addColorStop(0.12, rgba('line', 0));
    fade.addColorStop(0.6, rgba('line', SETTINGS.gridAlpha));
    fade.addColorStop(1, rgba('line', SETTINGS.gridAlpha));
    ctx.strokeStyle = fade;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let n = -16; n <= 3; n++) line(vp.x, vp.y, railX(n), height);
    const offset = (time * SETTINGS.gridSpeed) % 1;
    for (let i = 0; i < 14; i++) {
      const y = vp.y + depth * 4 / (i + 4 - offset);
      line(0, y + tilt, width, y - tilt);
    }
    ctx.stroke();
  }

  function drawDots() {
    const reach = Math.hypot(width, height) * SETTINGS.linkDistance;
    ctx.lineWidth = 1;
    for (let i = 0; i < dots.length; i++) {
      for (let j = i + 1; j < dots.length; j++) {
        const a = dots[i];
        const b = dots[j];
        const near = 1 - Math.hypot((a.x - b.x) * width, (a.y - b.y) * height) / reach;
        if (near <= 0) continue;
        ctx.strokeStyle = rgba('line', SETTINGS.linkAlpha * Math.min(1, near * 2));
        ctx.beginPath();
        line(a.x * width, a.y * height, b.x * width, b.y * height);
        ctx.stroke();
      }
    }
    for (const dot of dots) {
      const x = dot.x * width;
      const y = dot.y * height;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, dot.r * 3);
      glow.addColorStop(0, rgba('dot', SETTINGS.dotAlpha));
      glow.addColorStop(0.35, rgba('dot', SETTINGS.dotAlpha * 0.7));
      glow.addColorStop(1, rgba('dot', 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, dot.r * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function newSignal() {
    if (Math.random() < 0.5) {
      // 沿著縱深線，從遠處滑向畫面底部
      return { start: time, rail: Math.round(rand(-7, -2)) };
    }
    // 近乎水平地橫越畫面
    return { start: time, y: rand(0.08, 0.85), slope: rand(-0.03, 0.05) };
  }

  function drawSignal() {
    const t = (time - signal.start) / SETTINGS.signalDuration;
    if (t >= 1) {
      signal = null;
      nextSignal = time + rand(...SETTINGS.signalEvery);
      return;
    }
    let from;
    let to;
    if (signal.rail === undefined) {
      from = { x: 0, y: signal.y * height };
      to = { x: width, y: signal.y * height + signal.slope * width };
    } else {
      from = vanishing();
      to = { x: railX(signal.rail), y: height };
    }
    const at = p => ({ x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p });
    const head = at(t * 1.3);
    const tail = at(Math.max(0, t * 1.3 - 0.3));
    const alpha = SETTINGS.signalAlpha * Math.sin(Math.PI * t);
    const trail = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
    trail.addColorStop(0, rgba('signal', 0));
    trail.addColorStop(1, rgba('signal', alpha));
    ctx.strokeStyle = trail;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    line(tail.x, tail.y, head.x, head.y);
    ctx.stroke();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    drawGrid();
    drawDots();
    if (signal) drawSignal();
  }

  function update(seconds) {
    time += seconds;
    for (const dot of dots) {
      dot.x += dot.vx * seconds;
      dot.y += dot.vy * seconds;
      if ((dot.x < 0 && dot.vx < 0) || (dot.x > 1 && dot.vx > 0)) dot.vx *= -1;
      if ((dot.y < 0 && dot.vy < 0) || (dot.y > 1 && dot.vy > 0)) dot.vy *= -1;
    }
    if (!signal && time >= nextSignal) signal = newSignal();
  }

  function loop(now) {
    frame = requestAnimationFrame(loop);
    const elapsed = now - last;
    if (elapsed < 1000 / SETTINGS.fps - 2) return;
    last = now;
    update(Math.min(elapsed, 100) / 1000);
    draw();
  }

  // 分頁在背景、或訪客要求減少動態效果時，不跑動畫
  function sync() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (reduceMotion.matches) signal = null;
    draw();
    if (!document.hidden && !reduceMotion.matches) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  }

  window.addEventListener('resize', () => {
    resize();
    draw();
  });
  document.addEventListener('visibilitychange', sync);
  reduceMotion.addEventListener('change', sync);
  darkMode.addEventListener('change', () => {
    readColors();
    draw();
  });

  readColors();
  resize();
  sync();
})();
