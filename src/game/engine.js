import { GameAudio } from './audio.js';

// ───────────────────────── ثابت‌های دنیای بازی ─────────────────────────
const STEP = 1 / 60;
const SEGMENT_LENGTH = 200;
const RUMBLE_LENGTH = 3;
const ROAD_WIDTH = 2000;
const LANES = 3;
const CAMERA_HEIGHT = 1000;
const FIELD_OF_VIEW = 100;
const DRAW_DISTANCE = 240;
const FOG_DENSITY = 4;
const FOG_COLOR = '#5b1d7d';
const CAMERA_DEPTH = 1 / Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180);
const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;

const MAX_SPEED = SEGMENT_LENGTH / STEP; // 12000
const ACCEL = MAX_SPEED / 4.6;
const BREAKING = -MAX_SPEED / 1.6;
const DECEL = -MAX_SPEED / 7;
const OFF_ROAD_DECEL = -MAX_SPEED / 1.8;
const OFF_ROAD_LIMIT = MAX_SPEED / 3.2;
const CENTRIFUGAL = 0.3;
const NITRO_MULT = 1.38;
const TOP_KMH = 300;
const LANE_OFFSETS = [-0.66, 0, 0.66];

const COLORS = {
  LIGHT: { road: '#30235a', grass: '#1b113c', rumble: '#ff2d95', lane: '#ffffff' },
  DARK: { road: '#281d4b', grass: '#150d31', rumble: '#22d3ee', lane: null },
};
const TREE_TINTS = ['#0b0518', '#110a2d', '#170d38', '#0e0724'];
const PALM_RIMS = ['#ff2d95', '#22d3ee', '#a855f7'];
const ARCH_TEXTS = ['NEED FOR REACT', 'TURBO ZONE', 'NITRO x2', 'MAX SPEED', 'DRIFT KING'];

const CAR_COLORS = [
  { light: '#f9a8d4', body: '#db2777', dark: '#831843' },
  { light: '#67e8f9', body: '#0891b2', dark: '#164e63' },
  { light: '#fde047', body: '#eab308', dark: '#854d0e' },
  { light: '#fdba74', body: '#ea580c', dark: '#7c2d12' },
  { light: '#c4b5fd', body: '#7c3aed', dark: '#3b0764' },
  { light: '#e2e8f0', body: '#94a3b8', dark: '#334155' },
  { light: '#86efac', body: '#16a34a', dark: '#14532d' },
];
const PLAYER_COLORS = { light: '#ffc9d4', body: '#f43f5e', dark: '#5c0d2a' };
const BOARD_TEXTS = ['NITRO', 'TURBO', 'MAX SPEED', 'DRIFT', 'GO GO GO', 'NEED 4 REACT'];

const KEYMAP = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ShiftLeft: 'nitro',
  ShiftRight: 'nitro',
  Space: 'nitro',
  KeyP: 'pause',
  Escape: 'pause',
};

// ───────────────────────── توابع کمکی ─────────────────────────
const interpolate = (a, b, p) => a + (b - a) * p;
const easeIn = (a, b, p) => a + (b - a) * p * p;
const easeInOut = (a, b, p) => a + (b - a) * (-Math.cos(p * Math.PI) / 2 + 0.5);
const limit = (v, min, max) => Math.max(min, Math.min(v, max));
const percentRemaining = (n, total) => (n % total) / total;
const exponentialFog = (d, density) => 1 / Math.pow(Math.E, d * d * density);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function accelerate(v, accel, dt, max = MAX_SPEED) {
  return limit(v + accel * dt, 0, Math.max(max, 0));
}
function increase(start, inc, max) {
  let r = start + inc;
  while (r >= max) r -= max;
  while (r < 0) r += max;
  return r;
}
function wrapDelta(d, len) {
  d = ((d % len) + len) % len;
  return d > len / 2 ? d - len : d;
}
function findSegment(segments, z) {
  const len = segments.length * SEGMENT_LENGTH;
  z = ((z % len) + len) % len;
  return segments[Math.floor(z / SEGMENT_LENGTH)];
}
function project(p, cameraX, cameraY, cameraZ, cameraDepth, width, height, roadWidth) {
  p.camera.x = -cameraX;
  p.camera.y = (p.world.y || 0) - cameraY;
  p.camera.z = p.world.z - cameraZ;
  p.screen.scale = cameraDepth / p.camera.z;
  p.screen.x = Math.round(width / 2 + (p.screen.scale * p.camera.x * width) / 2);
  p.screen.y = Math.round(height / 2 - (p.screen.scale * p.camera.y * height) / 2);
  p.screen.w = Math.round((p.screen.scale * roadWidth * width) / 2);
}
const rumbleWidth = (w, lanes) => w / Math.max(6, 2 * lanes);
const laneMarkerWidth = (w, lanes) => w / Math.max(32, 8 * lanes);

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function rr(ctx, x, y, w, h, r) {
  r = Math.min(Math.max(0, r), w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ───────────────────────── هاله‌های نور کش‌شده (Bloom) ─────────────────────────
const GLOW_SIZE = 96;
const glowCache = new Map();
function getGlow(color) {
  let g = glowCache.get(color);
  if (g) return g;
  g = document.createElement('canvas');
  g.width = g.height = GLOW_SIZE;
  const c = g.getContext('2d');
  const half = GLOW_SIZE / 2;
  const grad = c.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, color);
  grad.addColorStop(0.28, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalAlpha = 1;
  c.fillStyle = grad;
  c.beginPath();
  c.arc(half, half, half, 0, Math.PI * 2);
  c.fill();
  // محو تدریجی برای حذف لبه سخت
  c.globalCompositeOperation = 'destination-in';
  const mask = c.createRadialGradient(half, half, 0, half, half, half);
  const stops = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 1];
  stops.forEach((s, i) => mask.addColorStop(s, `rgba(0,0,0,${(1 - s * s).toFixed(3)})`));
  c.fillStyle = mask;
  c.beginPath();
  c.arc(half, half, half, 0, Math.PI * 2);
  c.fill();
  glowCache.set(color, g);
  return g;
}

// هاله نور افزایشی (Additive)
function glow(ctx, x, y, rx, ry, color, alpha = 1) {
  if (alpha <= 0.003 || rx <= 0.2 || ry <= 0.2) return;
  const g = getGlow(color);
  const prevA = ctx.globalAlpha;
  const prevOp = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, prevA * alpha);
  ctx.drawImage(g, x - rx, y - ry, rx * 2, ry * 2);
  ctx.globalAlpha = prevA;
  ctx.globalCompositeOperation = prevOp;
}

// تبدیل رنگ hex به rgba با آلفا
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ───────────────────────── ساخت پیست ─────────────────────────
function buildTrack() {
  const segments = [];
  const lastY = () => (segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y);

  const addSegment = (curve, y) => {
    const n = segments.length;
    segments.push({
      index: n,
      p1: { world: { y: lastY(), z: n * SEGMENT_LENGTH }, camera: {}, screen: {} },
      p2: { world: { y, z: (n + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
      curve,
      sprites: [],
      cars: [],
      pickups: [],
      color: Math.floor(n / RUMBLE_LENGTH) % 2 ? COLORS.DARK : COLORS.LIGHT,
      clip: 0,
      fog: 1,
      looped: false,
    });
  };
  const addRoad = (enter, hold, leave, curve, y) => {
    const startY = lastY();
    const endY = startY + y * SEGMENT_LENGTH;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++)
      addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    for (let n = 0; n < hold; n++)
      addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    for (let n = 0; n < leave; n++)
      addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  };
  const straight = (n) => addRoad(n, n, n, 0, 0);
  const curve = (n, c, h = 0) => addRoad(n, n, n, c, h);
  const hill = (n, h) => addRoad(n, n, n, 0, h);
  const sCurves = () => {
    addRoad(20, 20, 20, -2, 20);
    addRoad(20, 20, 20, 3, 30);
    addRoad(20, 20, 20, -3, -30);
    addRoad(20, 20, 20, 2, -20);
  };

  straight(14);
  for (let i = 0; i < 26; i++) {
    const r = Math.random();
    if (r < 0.24) straight(Math.floor(rnd(18, 44)));
    else if (r < 0.66)
      curve(Math.floor(rnd(26, 56)), pick([-1, 1]) * rnd(2, 5.2), pick([0, 0, 15, 30, -15]));
    else if (r < 0.86) sCurves();
    else hill(Math.floor(rnd(26, 50)), pick([-1, 1]) * rnd(18, 42));
  }
  // برگشت نرم به ارتفاع صفر برای بسته شدن حلقه
  const y0 = lastY();
  const nFlat = 80;
  for (let n = 0; n < nFlat; n++) addSegment(0, easeInOut(y0, 0, n / nFlat));
  addSegment(0, 0);

  const trackLength = segments.length * SEGMENT_LENGTH;

  // ── دکور کنار جاده ──
  const makeTree = (offset, size) =>
    Math.random() < 0.6
      ? {
          kind: 'palm',
          offset,
          size,
          tint: pick(TREE_TINTS),
          rim: pick(PALM_RIMS),
          leanSign: Math.random() < 0.5 ? -1 : 1,
        }
      : { kind: 'tree', offset, size, tint: pick(TREE_TINTS) };

  const CRYSTAL_COLORS = ['#22d3ee', '#a855f7', '#ff2d95', '#38bdf8'];
  const ROCK_RIMS = ['#ff2d95', '#22d3ee', '#c084fc'];
  const LANTERN_COLORS = ['#ff9a5c', '#ffb347', '#22d3ee', '#ff6bb5'];

  segments.forEach((seg, i) => {
    // خط شروع/پایان شطرنجی
    if (i === 4 || i === 5) seg.start = true;

    // دروازه شروع/پایان
    if (i === 2) {
      seg.sprites.push({ kind: 'gantry', offset: 0, size: 0.95 });
    }

    // تیرهای چراغ نئونی دو طرف جاده
    if (i % 9 === 4) {
      const col = i % 18 === 4 ? '#22d3ee' : '#ff2d95';
      seg.sprites.push({ kind: 'post', offset: -1.42, size: 0.62, color: col, armDir: 1 });
      seg.sprites.push({ kind: 'post', offset: 1.42, size: 0.62, color: col, armDir: -1 });
    }

    // درخت‌ها و نخل‌ها
    if (i > 4 && Math.random() < 0.4) {
      const side = Math.random() < 0.5 ? -1 : 1;
      seg.sprites.push(makeTree(side * rnd(2.35, 4.3), rnd(0.9, 1.4)));
      if (Math.random() < 0.32) {
        seg.sprites.push(makeTree(-side * rnd(2.4, 4.6), rnd(0.8, 1.5)));
      }
    }

    // کریستال‌های نئونی نزدیک لبه جاده
    if (i > 10 && i % 7 === 2 && i % 9 !== 4 && Math.random() < 0.42) {
      const side = Math.random() < 0.5 ? -1 : 1;
      seg.sprites.push({
        kind: 'crystal',
        offset: side * rnd(2.0, 2.6),
        size: rnd(0.42, 0.66),
        color: pick(CRYSTAL_COLORS),
        variant: Math.floor(Math.random() * 3),
      });
      if (Math.random() < 0.28) {
        seg.sprites.push({
          kind: 'crystal',
          offset: -side * rnd(1.95, 2.45),
          size: rnd(0.38, 0.58),
          color: pick(CRYSTAL_COLORS),
          variant: Math.floor(Math.random() * 3),
        });
      }
    }

    // صخره‌های سینت‌ویو
    if (i > 15 && i % 10 === 7 && i % 9 !== 4 && Math.abs(seg.curve) < 1.5 && Math.random() < 0.34) {
      const side = Math.random() < 0.5 ? -1 : 1;
      seg.sprites.push({
        kind: 'rock',
        offset: side * rnd(3.1, 4.3),
        size: rnd(0.8, 1.25),
        variant: Math.floor(Math.random() * 3),
        color: pick(ROCK_RIMS),
      });
    }

    // تابلوهای شورون در پیچ‌ها (سمت بیرونی پیچ)
    if (Math.abs(seg.curve) > 2.0 && i % 12 === 0 && i % 9 !== 4) {
      const dir = Math.sign(seg.curve);
      seg.sprites.push({
        kind: 'sign',
        offset: -dir * 1.78,
        size: 0.48,
        dir,
        color: Math.abs(seg.curve) > 3.4 ? '#ff2d95' : '#fde047',
      });
    }

    // بیلبورد
    if (i > 40 && i % 120 === 50) {
      const side = i % 240 === 50 ? -1 : 1;
      seg.sprites.push({
        kind: 'board',
        offset: side * rnd(2.25, 2.6),
        size: 0.78,
        color: side < 0 ? '#22d3ee' : '#ff2d95',
        text: pick(BOARD_TEXTS),
        style: Math.floor(Math.random() * 3),
      });
    }

    // طاق نئونی روی جاده
    if (i > 70 && i % 190 === 20) {
      seg.sprites.push({
        kind: 'arch',
        offset: 0,
        size: 0.92,
        color: pick(['#ff2d95', '#22d3ee', '#a855f7', '#fde047']),
        text: pick(ARCH_TEXTS),
      });
    }

    // جایگاه تماشاگران
    if (i > 100 && i % 210 === 90) {
      const side = i % 420 === 90 ? -1 : 1;
      seg.sprites.push({
        kind: 'grandstand',
        offset: side * rnd(3.5, 3.9),
        size: rnd(0.95, 1.15),
        variant: i % 2,
        color: side < 0 ? '#ff2d95' : '#22d3ee',
      });
    }

    // فانوس‌های شناور
    if (i > 20 && i % 13 === 6 && i % 9 !== 4 && i % 10 !== 7 && Math.random() < 0.45) {
      const side = Math.random() < 0.5 ? -1 : 1;
      seg.sprites.push({
        kind: 'lantern',
        offset: side * rnd(2.3, 3.0),
        size: rnd(0.68, 0.9),
        color: pick(LANTERN_COLORS),
        variant: Math.random() < 0.5 ? 0 : 1,
      });
    }
  });

  return { segments, trackLength };
}

// ───────────────────────── رسم اجزای صحنه ─────────────────────────
function renderSegment(ctx, W, lanes, x1, y1, w1, x2, y2, w2, fog, color, seg) {
  const r1 = rumbleWidth(w1, lanes);
  const r2 = rumbleWidth(w2, lanes);
  const l1 = laneMarkerWidth(w1, lanes);
  const l2 = laneMarkerWidth(w2, lanes);
  const h = y1 - y2 + 1;

  // چمن
  ctx.fillStyle = color.grass;
  ctx.fillRect(-30, y2, W + 60, h);

  // هاله نئونی اطراف رامبل
  ctx.globalAlpha = 0.26;
  const gr1 = r1 * 2.6;
  const gr2 = r2 * 2.6;
  polygon(ctx, x1 - w1 - gr1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - gr2, y2, color.rumble);
  polygon(ctx, x1 + w1 + gr1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + gr2, y2, color.rumble);
  ctx.globalAlpha = 1;

  // رامبل (حاشیه نئونی) + مغزه روشن
  polygon(ctx, x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, color.rumble);
  polygon(ctx, x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, color.rumble);
  ctx.globalAlpha = 0.4;
  const cr1 = r1 * 0.34;
  const cr2 = r2 * 0.34;
  const cm1 = r1 * 0.64;
  const cm2 = r2 * 0.64;
  polygon(ctx, x1 - w1 - cm1 - cr1, y1, x1 - w1 - cm1 + cr1, y1, x2 - w2 - cm2 + cr2, y2, x2 - w2 - cm2 - cr2, y2, '#ffffff');
  polygon(ctx, x1 + w1 + cm1 - cr1, y1, x1 + w1 + cm1 + cr1, y1, x2 + w2 + cm2 + cr2, y2, x2 + w2 + cm2 - cr2, y2, '#ffffff');
  ctx.globalAlpha = 1;

  // آسفالت
  polygon(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, color.road);

  // سایه‌روشن حاشیه آسفالت (شانه تیره)
  ctx.globalAlpha = 0.32;
  const s1 = w1 * 0.16;
  const s2 = w2 * 0.16;
  polygon(ctx, x1 - w1, y1, x1 - w1 + s1, y1, x2 - w2 + s2, y2, x2 - w2, y2, '#100724');
  polygon(ctx, x1 + w1 - s1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 - s2, y2, '#100724');
  ctx.globalAlpha = 1;

  // خطوط روشن لبه جاده
  ctx.globalAlpha = 0.5;
  const e1 = Math.max(1, l1 * 0.6);
  const e2 = Math.max(0.5, l2 * 0.6);
  polygon(ctx, x1 - w1, y1, x1 - w1 + e1, y1, x2 - w2 + e2, y2, x2 - w2, y2, '#ffe9ff');
  polygon(ctx, x1 + w1 - e1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 - e2, y2, '#ffe9ff');
  ctx.globalAlpha = 1;

  // خط‌چین بین لاین‌ها (با هاله)
  if (color.lane) {
    const lw1 = (w1 * 2) / lanes;
    const lw2 = (w2 * 2) / lanes;
    let lx1 = x1 - w1 + lw1;
    let lx2 = x2 - w2 + lw2;
    for (let lane = 1; lane < lanes; lane++) {
      ctx.globalAlpha = 0.22;
      polygon(
        ctx,
        lx1 - l1 * 1.3, y1, lx1 + l1 * 1.3, y1,
        lx2 + l2 * 1.3, y2, lx2 - l2 * 1.3, y2,
        '#ffd6f5'
      );
      ctx.globalAlpha = 1;
      polygon(
        ctx,
        lx1 - l1 / 2, y1, lx1 + l1 / 2, y1,
        lx2 + l2 / 2, y2, lx2 - l2 / 2, y2,
        color.lane
      );
      lx1 += lw1;
      lx2 += lw2;
    }
  }

  // نقشه نقطه‌گذاری بیلینیِر روی سطح جاده (u عرض ۰..۱، v طول ۰..۱)
  const mapPt = (u, v) => {
    const nx = x1 - w1 + 2 * w1 * u;
    const fx = x2 - w2 + 2 * w2 * u;
    return [nx + (fx - nx) * v, y1 + (y2 - y1) * v];
  };

  // خط شروع/پایان شطرنجی
  if (seg && seg.start) {
    const cols = 10;
    const rows = 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u0 = c / cols;
        const u1 = (c + 1) / cols;
        const v0 = r / rows;
        const v1 = (r + 1) / rows;
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0b0518';
        ctx.beginPath();
        let p = mapPt(u0, v0);
        ctx.moveTo(p[0], p[1]);
        p = mapPt(u1, v0);
        ctx.lineTo(p[0], p[1]);
        p = mapPt(u1, v1);
        ctx.lineTo(p[0], p[1]);
        p = mapPt(u0, v1);
        ctx.lineTo(p[0], p[1]);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // فلش‌های شورون روی جاده در پیچ‌های تند
  if (seg && color.lane && Math.abs(seg.curve) > 2.2) {
    const dir = Math.sign(seg.curve);
    const a = Math.min(0.6, 0.2 + (Math.abs(seg.curve) - 2.2) * 0.16) * Math.max(0.15, Math.min(1, fog));
    ctx.fillStyle = dir > 0 ? `rgba(255,214,102,${a.toFixed(3)})` : `rgba(103,232,249,${a.toFixed(3)})`;
    const chev = [
      [0.4, 0.82], [0.53, 0.82], [0.68, 0.52], [0.53, 0.22], [0.4, 0.22], [0.52, 0.52],
    ];
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      chev.forEach(([u, v], i) => {
        const uu = dir > 0 ? u + k * 0.16 - 0.02 : 1 - (u + k * 0.16 - 0.02);
        const p = mapPt(uu, Math.min(0.9, v));
        if (i === 0) ctx.moveTo(p[0], p[1]);
        else ctx.lineTo(p[0], p[1]);
      });
      ctx.closePath();
      ctx.fill();
    }
  }

  // مه فاصله
  if (fog < 1) {
    ctx.globalAlpha = 1 - fog;
    ctx.fillStyle = FOG_COLOR;
    ctx.fillRect(-30, y2, W + 60, h);
    ctx.globalAlpha = 1;
  }
}

// ───────────────────────── اسپرایت‌های کش‌شده (بیت‌مپ) ─────────────────────────
const SPR_U = 64;
const spriteCache = new Map();

function makeBitmap(key, dw, dh, ax, ay, drawFn, res = 2) {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(dw * res);
  cv.height = Math.ceil(dh * res);
  const c = cv.getContext('2d');
  c.setTransform(res, 0, 0, res, ax * res, ay * res);
  drawFn(c, res);
  return { canvas: cv, w: dw, h: dh, ax, ay };
}

// رسم متن با هاله نئونی
function neonText(c, text, x, y, size, color, glowColor, maxW) {
  c.save();
  c.font = `900 ${size}px "Arial Black", Impact, "Segoe UI", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.shadowColor = glowColor || color;
  c.shadowBlur = size * 0.55;
  c.fillStyle = color;
  c.fillText(text, x, y, maxW);
  c.shadowBlur = size * 0.18;
  c.fillStyle = '#ffffff';
  c.globalAlpha = 0.85;
  c.fillText(text, x, y, maxW);
  c.restore();
}

function getSpriteBitmap(sp) {
  const U = SPR_U;
  let key = sp.kind;
  let spec;

  if (sp.kind === 'palm') {
    const tint = sp.tint || '#140a33';
    const rim = sp.rim || '#ff2d95';
    const lean = sp.leanSign || 1;
    key = `palm|${tint}|${rim}|${lean}`;
    spec = {
      w: 3.3 * U,
      h: 3.9 * U,
      ax: 1.5 * U,
      ay: 3.65 * U,
      draw: (c) => {
        const h = 2.35 * U;
        const leanX = lean * 0.42 * U;
        const tx = leanX;
        const ty = -h * 0.92;
        // سایه پای تنه
        c.fillStyle = 'rgba(0,0,0,0.45)';
        c.beginPath();
        c.ellipse(0, 0, 0.32 * U, 0.08 * U, 0, 0, Math.PI * 2);
        c.fill();
        // تنه خمیده به صورت چندضلعی باریک‌شونده
        const pts = [];
        for (let i = 0; i <= 12; i++) {
          const t = i / 12;
          const mt = 1 - t;
          const x = mt * mt * 0 + 2 * mt * t * (leanX * 0.12) + t * t * tx;
          const y = 2 * mt * t * (-h * 0.5) + t * t * ty;
          const wd = (0.115 - t * 0.06) * U;
          pts.push([x, y, wd]);
        }
        c.beginPath();
        c.moveTo(pts[0][0] - pts[0][2], pts[0][1]);
        for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0] - pts[i][2], pts[i][1]);
        for (let i = pts.length - 1; i >= 0; i--) c.lineTo(pts[i][0] + pts[i][2], pts[i][1]);
        c.closePath();
        const tg = c.createLinearGradient(-0.2 * U, 0, 0.3 * U, 0);
        tg.addColorStop(0, '#090414');
        tg.addColorStop(0.55, '#241247');
        tg.addColorStop(0.82, '#3a1d6b');
        tg.addColorStop(1, '#0c0518');
        c.fillStyle = tg;
        c.fill();
        // شیارهای تنه
        c.strokeStyle = 'rgba(6,2,18,0.7)';
        c.lineWidth = Math.max(1, 0.028 * U);
        for (let i = 1; i < 10; i++) {
          const p = pts[i];
          c.beginPath();
          c.moveTo(p[0] - p[2] * 0.9, p[1]);
          c.quadraticCurveTo(p[0], p[1] + 0.045 * U, p[0] + p[2] * 0.9, p[1] - 0.01 * U);
          c.stroke();
        }
        // رگه نئونی روی تنه
        c.strokeStyle = rgba(rim, 0.55);
        c.lineWidth = Math.max(1.2, 0.032 * U);
        c.beginPath();
        c.moveTo(pts[1][0] + pts[1][2], pts[1][1]);
        for (let i = 2; i < pts.length; i++) c.lineTo(pts[i][0] + pts[i][2] * 0.85, pts[i][1]);
        c.stroke();

        // برگ‌ها: لایه پشتی تیره + لایه جلویی با گرادیان و نوک نئونی
        const crown = [tx, ty];
        for (let pass = 0; pass < 2; pass++) {
          const fronds = pass === 0 ? 9 : 8;
          for (let i = 0; i < fronds; i++) {
            const span = pass === 0 ? 1.96 : 1.78;
            const a =
              -Math.PI * (span / 2) +
              (i / (fronds - 1)) * Math.PI * span +
              lean * 0.05;
            const len =
              (pass === 0 ? 0.78 : 0.86) * U + ((i * 5) % 3) * 0.12 * U + (pass === 1 ? 0.05 * U : 0);
            const droop = (0.16 + Math.abs(Math.cos(a)) * 0.32 + (pass === 0 ? 0.06 : 0)) * U;
            const ex = crown[0] + Math.cos(a) * len;
            const ey = crown[1] + Math.sin(a) * len * 0.62 + droop;
            const mx = crown[0] + Math.cos(a) * len * 0.56;
            const my = crown[1] + Math.sin(a) * len * 0.56 - 0.13 * U;
            const bladeW = (pass === 0 ? 0.2 : 0.23) * U;
            c.beginPath();
            c.moveTo(crown[0], crown[1]);
            c.quadraticCurveTo(mx, my - bladeW, ex, ey);
            c.quadraticCurveTo(mx, my + bladeW * 0.82, crown[0], crown[1]);
            c.closePath();
            const lg = c.createLinearGradient(crown[0], crown[1], ex, ey);
            if (pass === 0) {
              lg.addColorStop(0, '#090418');
              lg.addColorStop(1, '#170d38');
            } else {
              lg.addColorStop(0, '#0f0928');
              lg.addColorStop(0.55, tint);
              lg.addColorStop(0.86, rgba(rim, 0.3));
              lg.addColorStop(1, rgba(rim, 0.6));
            }
            c.fillStyle = lg;
            c.fill();
            if (pass === 1) {
              // رگه میانی و لبه بالایی برگ
              c.strokeStyle = 'rgba(4,2,12,0.42)';
              c.lineWidth = Math.max(1, 0.02 * U);
              c.beginPath();
              c.moveTo(crown[0], crown[1]);
              c.quadraticCurveTo(mx, my, ex, ey);
              c.stroke();
              c.strokeStyle = rgba(rim, 0.28);
              c.lineWidth = Math.max(1, 0.016 * U);
              c.beginPath();
              c.moveTo(crown[0], crown[1]);
              c.quadraticCurveTo(mx, my - bladeW, ex, ey);
              c.stroke();
            }
          }
        }
        // نارگیل‌ها
        c.fillStyle = '#1d0e38';
        for (const [ox, oy] of [[-0.09, 0.07], [0.08, 0.08], [0, 0.14]]) {
          c.beginPath();
          c.arc(crown[0] + ox * U, crown[1] + oy * U, 0.085 * U, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = rgba(rim, 0.5);
        c.beginPath();
        c.arc(crown[0] - 0.06 * U, crown[1] + 0.02 * U, 0.09 * U, 0, Math.PI * 2);
        c.fill();
      },
    };
  } else if (sp.kind === 'tree') {
    const tint = sp.tint || '#110a2d';
    key = `tree|${tint}`;
    spec = {
      w: 1.7 * U,
      h: 2.8 * U,
      ax: 0.85 * U,
      ay: 2.55 * U,
      draw: (c) => {
        const h = 2.5 * U;
        const w = 1.15 * U;
        c.fillStyle = 'rgba(0,0,0,0.4)';
        c.beginPath();
        c.ellipse(0, 0, 0.34 * U, 0.075 * U, 0, 0, Math.PI * 2);
        c.fill();
        const tr = c.createLinearGradient(-0.1 * U, 0, 0.1 * U, 0);
        tr.addColorStop(0, '#07030f');
        tr.addColorStop(0.6, '#2a1550');
        tr.addColorStop(1, '#0a0418');
        c.fillStyle = tr;
        c.fillRect(-0.075 * U, -h * 0.32, 0.15 * U, h * 0.32);
        for (let i = 0; i < 5; i++) {
          const ty = -h * 0.2 - i * h * 0.17;
          const tw = w * (0.58 - i * 0.1);
          const th = h * 0.34;
          c.fillStyle = tint;
          c.beginPath();
          c.moveTo(0, ty - th);
          c.lineTo(tw, ty);
          c.lineTo(-tw, ty);
          c.closePath();
          c.fill();
          // نیمه روشن‌تر
          c.fillStyle = 'rgba(180,150,255,0.08)';
          c.beginPath();
          c.moveTo(0, ty - th);
          c.lineTo(0, ty);
          c.lineTo(tw, ty);
          c.closePath();
          c.fill();
          // لبه نئونی سمت چپ
          c.strokeStyle = 'rgba(255,80,170,0.4)';
          c.lineWidth = Math.max(1, 0.028 * U);
          c.beginPath();
          c.moveTo(0, ty - th);
          c.lineTo(-tw, ty);
          c.stroke();
        }
        // ستاره کوچک بالای درخت
        c.fillStyle = '#ffe9ff';
        c.beginPath();
        c.arc(0, -h * 1.0, 0.045 * U, 0, Math.PI * 2);
        c.fill();
      },
    };
  } else if (sp.kind === 'post') {
    const col = sp.color || '#ff2d95';
    const dir = sp.armDir || 1;
    key = `post|${col}|${dir}`;
    spec = {
      w: 2.05 * U,
      h: 3.6 * U,
      ax: (dir > 0 ? 0.5 : 1.55) * U,
      ay: 3.3 * U,
      draw: (c) => {
        const h = 2.85 * U;
        // پایه
        c.fillStyle = 'rgba(0,0,0,0.45)';
        c.beginPath();
        c.ellipse(0, 0, 0.3 * U, 0.07 * U, 0, 0, Math.PI * 2);
        c.fill();
        const base = c.createLinearGradient(-0.2 * U, 0, 0.2 * U, 0);
        base.addColorStop(0, '#160b2e');
        base.addColorStop(0.5, '#42226f');
        base.addColorStop(1, '#100823');
        c.fillStyle = base;
        rr(c, -0.19 * U, -0.24 * U, 0.38 * U, 0.24 * U, 0.05 * U);
        c.fill();
        // تیرک
        const pole = c.createLinearGradient(-0.075 * U, 0, 0.075 * U, 0);
        pole.addColorStop(0, '#1a0f33');
        pole.addColorStop(0.32, '#5e37a0');
        pole.addColorStop(0.6, '#2d1a55');
        pole.addColorStop(1, '#100823');
        c.fillStyle = pole;
        rr(c, -0.07 * U, -h, 0.14 * U, h - 0.12 * U, 0.035 * U);
        c.fill();
        // نوارهای نئونی روی تیرک
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 10;
        c.fillStyle = col;
        c.fillRect(-0.026 * U, -h + 0.2 * U, 0.052 * U, h * 0.44);
        c.fillRect(-0.11 * U, -0.5 * U, 0.22 * U, 0.05 * U);
        c.fillRect(-0.1 * U, -0.36 * U, 0.2 * U, 0.035 * U);
        c.restore();
        // بازوی خمیده به سمت جاده
        const armLen = 1.05 * U;
        c.strokeStyle = '#2a1550';
        c.lineWidth = 0.13 * U;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(0, -h + 0.08 * U);
        c.quadraticCurveTo(dir * armLen * 0.45, -h - 0.38 * U, dir * armLen, -h - 0.16 * U);
        c.stroke();
        c.strokeStyle = '#5b34a0';
        c.lineWidth = 0.05 * U;
        c.beginPath();
        c.moveTo(0, -h + 0.02 * U);
        c.quadraticCurveTo(dir * armLen * 0.45, -h - 0.43 * U, dir * armLen, -h - 0.21 * U);
        c.stroke();
        // چراغ
        const lx = dir * armLen;
        const ly = -h - 0.16 * U;
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 26;
        const lg = c.createLinearGradient(0, ly - 0.07 * U, 0, ly + 0.12 * U);
        lg.addColorStop(0, '#ffffff');
        lg.addColorStop(0.4, col);
        lg.addColorStop(1, rgba(col, 0.65));
        c.fillStyle = lg;
        rr(c, lx - 0.34 * U, ly - 0.06 * U, 0.68 * U, 0.17 * U, 0.07 * U);
        c.fill();
        c.restore();
        c.fillStyle = '#fff6ff';
        rr(c, lx - 0.2 * U, ly - 0.015 * U, 0.4 * U, 0.06 * U, 0.03 * U);
        c.fill();
        // هاله زیر چراغ
        const hg = c.createRadialGradient(lx, ly + 0.05 * U, 0, lx, ly + 0.05 * U, 0.55 * U);
        hg.addColorStop(0, rgba(col, 0.35));
        hg.addColorStop(1, rgba(col, 0));
        c.fillStyle = hg;
        c.fillRect(lx - 0.6 * U, ly - 0.5 * U, 1.2 * U, 1.1 * U);
      },
    };
  } else if (sp.kind === 'board') {
    const col = sp.color || '#ff2d95';
    const text = sp.text || 'NITRO';
    const style = sp.style || 0;
    key = `board|${col}|${text}|${style}`;
    spec = {
      w: 3.9 * U,
      h: 3.0 * U,
      ax: 1.95 * U,
      ay: 2.72 * U,
      draw: (c) => {
        const w = 3.3 * U;
        const h = 1.55 * U;
        const bx = -w / 2;
        const by = -h - 0.95 * U;
        // سایه زمین
        c.fillStyle = 'rgba(0,0,0,0.4)';
        c.beginPath();
        c.ellipse(0, 0, 1.25 * U, 0.12 * U, 0, 0, Math.PI * 2);
        c.fill();
        // پایه‌ها و مهاربند
        c.strokeStyle = '#1c0e3a';
        c.lineWidth = 0.075 * U;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(bx + w * 0.2, by + h);
        c.lineTo(bx + w * 0.2, 0);
        c.moveTo(bx + w * 0.8, by + h);
        c.lineTo(bx + w * 0.8, 0);
        c.moveTo(bx + w * 0.22, by + h);
        c.lineTo(bx + w * 0.56, 0);
        c.moveTo(bx + w * 0.78, by + h);
        c.lineTo(bx + w * 0.44, 0);
        c.stroke();
        c.strokeStyle = '#3b1e73';
        c.lineWidth = 0.022 * U;
        c.beginPath();
        c.moveTo(bx + w * 0.2, by + h);
        c.lineTo(bx + w * 0.2, 0);
        c.moveTo(bx + w * 0.8, by + h);
        c.lineTo(bx + w * 0.8, 0);
        c.stroke();

        // قاب نئونی
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 22;
        c.fillStyle = '#0c0520';
        rr(c, bx, by, w, h, 0.1 * U);
        c.fill();
        c.restore();
        // صفحه نمایش
        c.save();
        rr(c, bx + 0.08 * U, by + 0.08 * U, w - 0.16 * U, h - 0.16 * U, 0.06 * U);
        c.clip();
        if (style === 0) {
          const grad = c.createLinearGradient(bx, by, bx + w, by + h);
          grad.addColorStop(0, '#241046');
          grad.addColorStop(0.5, '#5b187e');
          grad.addColorStop(1, '#170a36');
          c.fillStyle = grad;
        } else if (style === 1) {
          const grad = c.createLinearGradient(0, by, 0, by + h);
          grad.addColorStop(0, '#3a0f5e');
          grad.addColorStop(0.55, '#c02684');
          grad.addColorStop(1, '#ff8a5c');
          c.fillStyle = grad;
        } else {
          const grad = c.createLinearGradient(bx, by, bx + w, by + h);
          grad.addColorStop(0, '#062338');
          grad.addColorStop(0.5, '#0e4a6e');
          grad.addColorStop(1, '#170a36');
          c.fillStyle = grad;
        }
        c.fillRect(bx, by, w, h);
        // خورشید کوچک و خطوط پرسپکتیو در پس‌زمینه
        if (style === 1) {
          c.fillStyle = '#ffe066';
          c.beginPath();
          c.arc(bx + w * 0.82, by + h * 0.46, h * 0.34, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = 'rgba(58,15,94,0.75)';
          for (let i = 0; i < 4; i++) c.fillRect(bx + w * 0.5, by + h * (0.5 + i * 0.09), w * 0.6, h * 0.03);
        } else {
          c.strokeStyle = rgba(col, 0.22);
          c.lineWidth = 1;
          for (let i = 1; i < 6; i++) {
            c.beginPath();
            c.moveTo(bx + (w * i) / 6, by);
            c.lineTo(bx + (w * i) / 6, by + h);
            c.stroke();
          }
          for (let i = 1; i < 3; i++) {
            c.beginPath();
            c.moveTo(bx, by + (h * i) / 3);
            c.lineTo(bx + w, by + (h * i) / 3);
            c.stroke();
          }
        }
        // نوارهای اسکن
        c.fillStyle = 'rgba(0,0,0,0.12)';
        for (let i = 0; i < 16; i++) c.fillRect(bx, by + i * (h / 16), w, 1.5);
        c.restore();

        // کادر داخلی و گوشه‌ها
        c.strokeStyle = rgba(col, 0.9);
        c.lineWidth = 0.03 * U;
        rr(c, bx + 0.08 * U, by + 0.08 * U, w - 0.16 * U, h - 0.16 * U, 0.06 * U);
        c.stroke();
        // متن
        neonText(c, text, 0, by + h * 0.42, h * 0.36, '#ffffff', col, w * 0.8);
        // زیرنویس
        c.save();
        c.font = `800 ${Math.max(7, h * 0.1)}px "Segoe UI", Tahoma, sans-serif`;
        c.textAlign = 'center';
        c.fillStyle = rgba(col, 0.95);
        c.fillText('★  N E O N   L E A G U E  ★', 0, by + h * 0.7, w * 0.82);
        c.restore();
        // چراغ‌های بالای بیلبورد
        for (const fx of [-0.28, 0, 0.28]) {
          c.fillStyle = '#2b1554';
          c.fillRect(fx * w - 0.09 * U, by - 0.12 * U, 0.18 * U, 0.07 * U);
          c.fillStyle = '#fff3b0';
          rr(c, fx * w - 0.06 * U, by - 0.07 * U, 0.12 * U, 0.05 * U, 0.02 * U);
          c.fill();
        }
        // نوار نئونی زیر قاب
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 12;
        c.fillStyle = col;
        c.fillRect(bx + w * 0.12, by + h + 0.03 * U, w * 0.76, 0.045 * U);
        c.restore();
      },
    };
  } else if (sp.kind === 'arch') {
    const col = sp.color || '#ff2d95';
    const text = sp.text || 'TURBO ZONE';
    key = `arch|${col}|${text}`;
    spec = {
      w: 3.5 * U,
      h: 2.65 * U,
      ax: 1.75 * U,
      ay: 2.48 * U,
      draw: (c) => {
        const hw = 1.4 * U;
        const h = 1.86 * U;
        const bh = 0.42 * U;
        const by = -h - bh * 0.2;
        // پایه‌ها
        for (const side of [-1, 1]) {
          const px = side * hw;
          c.fillStyle = 'rgba(0,0,0,0.45)';
          c.beginPath();
          c.ellipse(px, 0, 0.24 * U, 0.06 * U, 0, 0, Math.PI * 2);
          c.fill();
          const pg = c.createLinearGradient(px - 0.11 * U, 0, px + 0.11 * U, 0);
          pg.addColorStop(0, '#170b31');
          pg.addColorStop(0.45, '#4d2688');
          pg.addColorStop(1, '#0f0722');
          c.fillStyle = pg;
          rr(c, px - 0.105 * U, -h, 0.21 * U, h, 0.03 * U);
          c.fill();
          // نوار نئونی
          c.save();
          c.shadowColor = col;
          c.shadowBlur = 14;
          c.fillStyle = col;
          c.fillRect(px - 0.036 * U, -h + 0.1 * U, 0.072 * U, h - 0.2 * U);
          c.restore();
          // نوارهای تیره
          c.fillStyle = 'rgba(6,2,22,0.65)';
          for (let k = 0; k < 5; k++) {
            c.fillRect(px - 0.105 * U, -h * (0.12 + k * 0.2), 0.21 * U, 0.05 * U);
          }
          // پنل بالای پایه
          c.fillStyle = '#231048';
          rr(c, px - 0.16 * U, -h - 0.14 * U, 0.32 * U, 0.2 * U, 0.04 * U);
          c.fill();
        }
        // تیر افقی
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 26;
        const bg = c.createLinearGradient(0, by, 0, by + bh);
        bg.addColorStop(0, '#3a1a6e');
        bg.addColorStop(0.5, '#251048');
        bg.addColorStop(1, '#12082b');
        c.fillStyle = bg;
        rr(c, -hw - 0.16 * U, by, (hw + 0.16 * U) * 2, bh, 0.07 * U);
        c.fill();
        c.restore();
        // حاشیه‌های نئونی
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 16;
        c.fillStyle = col;
        const edge = 0.05 * U;
        c.fillRect(-hw - 0.12 * U, by + 0.02 * U, (hw + 0.12 * U) * 2, edge);
        c.fillRect(-hw - 0.12 * U, by + bh - edge - 0.02 * U, (hw + 0.12 * U) * 2, edge);
        // نوارهای مورب تزئینی دو سر تیر
        for (const side of [-1, 1]) {
          c.save();
          c.translate(side * (hw - 0.02 * U), by + bh * 0.5);
          c.rotate(side * 0.5);
          c.fillStyle = rgba(col, 0.85);
          c.fillRect(-0.03 * U, -bh * 0.42, 0.06 * U, bh * 0.84);
          c.fillRect(0.07 * U, -bh * 0.42, 0.06 * U, bh * 0.84);
          c.restore();
        }
        c.restore();
        // چراغ‌های کوچک زیر تیر
        for (let k = -3; k <= 3; k++) {
          const lx = k * hw * 0.27;
          c.save();
          c.shadowColor = '#fde047';
          c.shadowBlur = 10;
          c.fillStyle = '#fff3b0';
          c.beginPath();
          c.arc(lx, by + bh + 0.06 * U, 0.035 * U, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
        // متن
        neonText(c, text, 0, by + bh * 0.52, bh * 0.56, '#ffffff', col, hw * 1.62);
      },
    };
  } else if (sp.kind === 'gantry') {
    const col = '#22d3ee';
    key = 'gantry';
    spec = {
      w: 4.9 * U,
      h: 3.35 * U,
      ax: 2.45 * U,
      ay: 3.05 * U,
      draw: (c) => {
        const hw = 2.05 * U;
        const h = 2.62 * U;
        const bh = 0.62 * U;
        const by = -h;
        // پایه‌ها با شطرنجی
        for (const side of [-1, 1]) {
          const px = side * hw;
          const pw = 0.3 * U;
          c.fillStyle = '#f8fafc';
          c.fillRect(px - pw / 2, -h, pw, h);
          const cell = pw / 2;
          c.fillStyle = '#141126';
          for (let r = 0; r < Math.ceil(h / cell); r++) {
            for (let q = 0; q < 2; q++) {
              if ((r + q) % 2 === 0) c.fillRect(px - pw / 2 + q * cell, -h + r * cell, cell, cell);
            }
          }
          // لبه نئونی پایه
          c.save();
          c.shadowColor = side < 0 ? '#ff2d95' : '#22d3ee';
          c.shadowBlur = 14;
          c.fillStyle = side < 0 ? '#ff2d95' : '#22d3ee';
          c.fillRect(px + side * (pw / 2), -h + 0.1 * U, 0.035 * U * side, h - 0.2 * U);
          c.restore();
        }
        // تیر بالا
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 24;
        const bg = c.createLinearGradient(0, by - bh, 0, by);
        bg.addColorStop(0, '#2c1258');
        bg.addColorStop(0.5, '#1a0b3c');
        bg.addColorStop(1, '#0d0522');
        c.fillStyle = bg;
        rr(c, -hw - 0.28 * U, by - bh, (hw + 0.28 * U) * 2, bh, 0.08 * U);
        c.fill();
        c.restore();
        // نوار شطرنجی بالا و پایین تیر
        const sq = 0.1 * U;
        for (let q = 0; q < Math.floor((hw * 2 + 0.4 * U) / sq); q++) {
          c.fillStyle = q % 2 === 0 ? '#f8fafc' : '#141126';
          c.fillRect(-hw - 0.2 * U + q * sq, by - bh + 0.02 * U, sq, sq * 0.62);
          c.fillStyle = q % 2 === 0 ? '#141126' : '#f8fafc';
          c.fillRect(-hw - 0.2 * U + q * sq, by - sq * 0.62 - 0.02 * U, sq, sq * 0.62);
        }
        // چراغ‌های استارت
        for (let i = 0; i < 5; i++) {
          const lx = (i - 2) * 0.3 * U;
          const ly = by - bh * 0.5;
          c.save();
          c.shadowColor = i < 2 ? '#ff2d55' : i < 4 ? '#fde047' : '#4ade80';
          c.shadowBlur = 16;
          c.fillStyle = '#160a30';
          c.beginPath();
          c.arc(lx, ly, 0.115 * U, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = i < 2 ? '#ff2d55' : i < 4 ? '#fde047' : '#4ade80';
          c.beginPath();
          c.arc(lx, ly, 0.08 * U, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
        // متن
        neonText(c, 'START · FINISH', 0, by + bh * 0.3, bh * 0.3, '#ffffff', col, hw * 1.5);
        // حاشیه‌های نئونی
        c.save();
        c.shadowColor = '#ff2d95';
        c.shadowBlur = 16;
        c.fillStyle = '#ff2d95';
        c.fillRect(-hw - 0.26 * U, by - bh - 0.01 * U, (hw + 0.26 * U) * 2, 0.045 * U);
        c.fillStyle = '#22d3ee';
        c.fillRect(-hw - 0.26 * U, by + 0.0 * U, (hw + 0.26 * U) * 2, 0.045 * U);
        c.restore();
      },
    };
  } else if (sp.kind === 'sign') {
    const col = sp.color || '#fde047';
    const dir = sp.dir || 1;
    key = `sign|${col}|${dir}`;
    spec = {
      w: 1.2 * U,
      h: 1.9 * U,
      ax: 0.6 * U,
      ay: 1.72 * U,
      draw: (c) => {
        c.fillStyle = 'rgba(0,0,0,0.4)';
        c.beginPath();
        c.ellipse(0, 0, 0.2 * U, 0.05 * U, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#221040';
        c.fillRect(-0.04 * U, -0.95 * U, 0.08 * U, 0.95 * U);
        const bw = 0.82 * U;
        const bh = 0.92 * U;
        const bx = -bw / 2;
        const by = -1.6 * U;
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 14;
        c.fillStyle = '#0e0622';
        rr(c, bx, by, bw, bh, 0.07 * U);
        c.fill();
        c.restore();
        c.strokeStyle = col;
        c.lineWidth = 0.035 * U;
        rr(c, bx + 0.03 * U, by + 0.03 * U, bw - 0.06 * U, bh - 0.06 * U, 0.05 * U);
        c.stroke();
        // شورون‌ها
        c.save();
        c.strokeStyle = col;
        c.lineWidth = 0.085 * U;
        c.lineJoin = 'miter';
        c.lineCap = 'butt';
        c.shadowColor = col;
        c.shadowBlur = 8;
        for (let i = 0; i < 3; i++) {
          const oy = by + bh * (0.24 + i * 0.26);
          const s = dir;
          c.beginPath();
          c.moveTo(-s * 0.16 * U, oy - 0.1 * U);
          c.lineTo(s * 0.14 * U, oy);
          c.lineTo(-s * 0.16 * U, oy + 0.1 * U);
          c.stroke();
        }
        c.restore();
      },
    };
  } else if (sp.kind === 'crystal') {
    const col = sp.color || '#22d3ee';
    const variant = sp.variant || 0;
    key = `crystal|${col}|${variant}`;
    spec = {
      w: 2.4 * U,
      h: 2.1 * U,
      ax: 1.2 * U,
      ay: 1.8 * U,
      draw: (c) => {
        const shards =
          variant === 0
            ? [[-0.45, 0.62, 0.28, -0.16], [0.1, 1.05, 0.34, 0.08], [0.55, 0.55, 0.24, 0.2], [-0.08, 0.5, 0.22, 0.02]]
            : variant === 1
            ? [[-0.3, 0.9, 0.32, -0.1], [0.34, 0.68, 0.26, 0.14], [0.02, 0.45, 0.2, 0.0]]
            : [[-0.55, 0.5, 0.24, -0.12], [-0.02, 1.12, 0.34, 0.02], [0.5, 0.7, 0.28, 0.16], [0.2, 0.42, 0.18, 0.05]];
        // هاله زمینی
        const hg = c.createRadialGradient(0, 0, 0, 0, 0, 1.05 * U);
        hg.addColorStop(0, rgba(col, 0.45));
        hg.addColorStop(1, rgba(col, 0));
        c.fillStyle = hg;
        c.beginPath();
        c.ellipse(0, 0, 1.05 * U, 0.3 * U, 0, 0, Math.PI * 2);
        c.fill();
        for (const [sx, sh, sw, tilt] of shards) {
          c.save();
          c.translate(sx * U, 0);
          c.rotate(tilt);
          const H = sh * U;
          const W = sw * U;
          const tipX = W * 0.25;
          c.save();
          c.shadowColor = col;
          c.shadowBlur = 18;
          c.beginPath();
          c.moveTo(-W, 0);
          c.lineTo(-W * 0.85, -H * 0.72);
          c.lineTo(tipX, -H);
          c.lineTo(W * 0.9, -H * 0.68);
          c.lineTo(W, 0);
          c.closePath();
          const gr = c.createLinearGradient(-W, 0, W, -H);
          gr.addColorStop(0, rgba(col, 0.55));
          gr.addColorStop(0.5, '#ffffff');
          gr.addColorStop(1, rgba(col, 0.85));
          c.fillStyle = gr;
          c.fill();
          c.restore();
          // وجه سایه‌دار
          c.fillStyle = 'rgba(10,4,36,0.45)';
          c.beginPath();
          c.moveTo(tipX, -H);
          c.lineTo(W * 0.9, -H * 0.68);
          c.lineTo(W, 0);
          c.lineTo(W * 0.05, 0);
          c.closePath();
          c.fill();
          // رگه‌های درونی
          c.strokeStyle = 'rgba(255,255,255,0.75)';
          c.lineWidth = Math.max(1, 0.022 * U);
          c.beginPath();
          c.moveTo(tipX, -H);
          c.lineTo(-W * 0.15, -H * 0.4);
          c.lineTo(W * 0.05, 0);
          c.stroke();
          c.restore();
        }
        // جرقه‌های ریز
        c.fillStyle = '#ffffff';
        for (const [dx, dy, r] of [[-0.7, 1.0, 0.03], [0.75, 1.25, 0.025], [0.25, 1.45, 0.02], [-0.4, 1.35, 0.022]]) {
          c.beginPath();
          c.arc(dx * U, -dy * U, r * U, 0, Math.PI * 2);
          c.fill();
        }
      },
    };
  } else if (sp.kind === 'rock') {
    const variant = sp.variant || 0;
    const rim = sp.color || '#ff2d95';
    key = `rock|${variant}|${rim}`;
    spec = {
      w: 4.6 * U,
      h: 1.95 * U,
      ax: 2.3 * U,
      ay: 1.72 * U,
      draw: (c) => {
        const shapes = [
          [[-2.1, 0], [-1.85, -0.7], [-1.2, -1.05], [-0.55, -1.0], [0.1, -1.35], [0.85, -1.28], [1.4, -0.82], [1.95, -0.55], [2.12, 0]],
          [[-2.15, 0], [-1.9, -0.5], [-1.3, -0.62], [-0.8, -1.3], [-0.1, -1.55], [0.6, -1.42], [1.05, -0.95], [1.6, -0.75], [1.95, -0.35], [2.12, 0]],
          [[-2.1, 0], [-1.8, -0.85], [-1.05, -1.18], [-0.3, -1.1], [0.45, -1.0], [1.15, -1.2], [1.75, -0.72], [2.1, 0]],
        ];
        const pts = shapes[variant % shapes.length];
        // سایه
        c.fillStyle = 'rgba(0,0,0,0.4)';
        c.beginPath();
        c.ellipse(0, 0, 2.05 * U, 0.14 * U, 0, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        pts.forEach(([x, y], i) => {
          if (i === 0) c.moveTo(x * U, y * U);
          else c.lineTo(x * U, y * U);
        });
        c.closePath();
        const gr = c.createLinearGradient(0, -1.55 * U, 0, 0);
        gr.addColorStop(0, '#7a2c9a');
        gr.addColorStop(0.45, '#45207a');
        gr.addColorStop(1, '#180b36');
        c.fillStyle = gr;
        c.fill();
        // وجوه تیره‌تر
        c.save();
        c.clip();
        c.fillStyle = 'rgba(12,4,36,0.45)';
        c.beginPath();
        c.moveTo(0.1 * U, -1.6 * U);
        c.lineTo(0.75 * U, -1.38 * U);
        c.lineTo(1.7 * U, -0.8 * U);
        c.lineTo(2.2 * U, 0.1 * U);
        c.lineTo(0.35 * U, 0.1 * U);
        c.closePath();
        c.fill();
        // لایه‌های افقی سنگ
        c.strokeStyle = 'rgba(255,170,230,0.16)';
        c.lineWidth = 1.4;
        for (let i = 1; i < 6; i++) {
          const yy = -i * 0.24 * U;
          c.beginPath();
          c.moveTo(-2.2 * U, yy);
          c.lineTo(2.2 * U, yy + 0.05 * U);
          c.stroke();
        }
        c.restore();
        // لبه نئونی
        c.save();
        c.shadowColor = rim;
        c.shadowBlur = 12;
        c.strokeStyle = rgba(rim, 0.85);
        c.lineWidth = 0.04 * U;
        c.beginPath();
        pts.forEach(([x, y], i) => {
          if (i === 0) c.moveTo(x * U, y * U);
          else c.lineTo(x * U, y * U);
        });
        c.stroke();
        c.restore();
      },
    };
  } else if (sp.kind === 'grandstand') {
    const variant = sp.variant || 0;
    const col = sp.color || '#22d3ee';
    key = `grandstand|${variant}|${col}`;
    spec = {
      w: 5.0 * U,
      h: 2.5 * U,
      ax: 2.5 * U,
      ay: 2.15 * U,
      draw: (c) => {
        const W = 4.5 * U;
        const H = 1.85 * U;
        // ساختار پله‌ای
        c.fillStyle = 'rgba(0,0,0,0.45)';
        c.beginPath();
        c.ellipse(0, 0, 2.3 * U, 0.12 * U, 0, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.moveTo(-W / 2, 0);
        c.lineTo(-W / 2, -H * 0.42);
        c.lineTo(-W * 0.28, -H * 0.55);
        c.lineTo(-W * 0.28, -H * 0.72);
        c.lineTo(-W * 0.08, -H * 0.85);
        c.lineTo(-W * 0.08, -H);
        c.lineTo(W * 0.08, -H);
        c.lineTo(W * 0.08, -H * 0.85);
        c.lineTo(W * 0.28, -H * 0.72);
        c.lineTo(W * 0.28, -H * 0.55);
        c.lineTo(W / 2, -H * 0.42);
        c.lineTo(W / 2, 0);
        c.closePath();
        const g = c.createLinearGradient(0, -H, 0, 0);
        g.addColorStop(0, '#3d1d73');
        g.addColorStop(0.5, '#241048');
        g.addColorStop(1, '#110826');
        c.fillStyle = g;
        c.fill();
        // ردیف تماشاگرها (نقطه‌های رنگی)
        let s = 7 + variant * 131;
        const rnd2 = () => ((s = (s * 16807) % 2147483647) / 2147483647);
        const crowdCols = ['#ffd6f0', '#7df3ff', '#fde047', '#ff8fb3', '#c4b5fd', '#ffffff'];
        for (let row = 0; row < 6; row++) {
          const yy = -H * (0.16 + row * 0.135);
          const halfW = W * (0.46 - Math.max(0, row - 2) * 0.07);
          const step = 0.13 * U;
          for (let x = -halfW; x <= halfW; x += step) {
            if (rnd2() < 0.72) {
              c.fillStyle = crowdCols[Math.floor(rnd2() * crowdCols.length)];
              c.globalAlpha = 0.75 + rnd2() * 0.25;
              c.beginPath();
              c.arc(x + (rnd2() - 0.5) * 0.04 * U, yy, 0.038 * U, 0, Math.PI * 2);
              c.fill();
            }
          }
        }
        c.globalAlpha = 1;
        // سکوی جلو با نوار نئونی
        c.fillStyle = '#150a30';
        c.fillRect(-W / 2, -H * 0.36, W, H * 0.36);
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 12;
        c.fillStyle = col;
        c.fillRect(-W / 2, -H * 0.36, W, 0.05 * U);
        c.fillStyle = rgba(col, 0.5);
        for (let i = 0; i < 9; i++) {
          c.save();
          c.translate(-W / 2 + (i + 0.5) * (W / 9), -H * 0.18);
          c.rotate(-0.5);
          c.fillRect(-0.06 * U, -H * 0.13, 0.12 * U, H * 0.26);
          c.restore();
        }
        c.restore();
        // سقف و تیرک‌ها
        c.strokeStyle = '#1d0e3e';
        c.lineWidth = 0.07 * U;
        c.beginPath();
        c.moveTo(-W * 0.42, -H * 0.95);
        c.lineTo(-W * 0.36, 0);
        c.moveTo(W * 0.42, -H * 0.95);
        c.lineTo(W * 0.36, 0);
        c.stroke();
        const rg = c.createLinearGradient(0, -H * 1.25, 0, -H * 0.95);
        rg.addColorStop(0, '#5a2a9a');
        rg.addColorStop(1, '#241048');
        c.fillStyle = rg;
        c.beginPath();
        c.moveTo(-W * 0.5, -H * 1.08);
        c.lineTo(W * 0.5, -H * 1.08);
        c.lineTo(W * 0.42, -H * 0.92);
        c.lineTo(-W * 0.42, -H * 0.92);
        c.closePath();
        c.fill();
        c.save();
        c.shadowColor = '#ff2d95';
        c.shadowBlur = 10;
        c.fillStyle = '#ff2d95';
        c.fillRect(-W * 0.5, -H * 1.1, W, 0.045 * U);
        c.restore();
        // چراغ‌های سقف
        for (let i = 0; i < 7; i++) {
          const lx = -W * 0.4 + (i * W * 0.8) / 6;
          c.save();
          c.shadowColor = '#fff3b0';
          c.shadowBlur = 10;
          c.fillStyle = '#fff8d6';
          c.beginPath();
          c.arc(lx, -H * 0.98, 0.03 * U, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
      },
    };
  } else if (sp.kind === 'lantern') {
    const col = sp.color || '#ff9a5c';
    const variant = sp.variant || 0;
    key = `lantern|${col}|${variant}`;
    spec = {
      w: 1.8 * U,
      h: 3.1 * U,
      ax: 0.9 * U,
      ay: 2.92 * U,
      draw: (c) => {
        const cy = -2.2 * U - (variant === 1 ? 0.2 * U : 0);
        const r = 0.44 * U;
        // هاله
        const hg = c.createRadialGradient(0, cy, r * 0.2, 0, cy, r * 2.4);
        hg.addColorStop(0, rgba(col, 0.5));
        hg.addColorStop(1, rgba(col, 0));
        c.fillStyle = hg;
        c.fillRect(-r * 2.5, cy - r * 2.5, r * 5, r * 5);
        // بدنه فانوس
        const bg = c.createLinearGradient(-r, 0, r, 0);
        bg.addColorStop(0, '#2a0f3f');
        bg.addColorStop(0.35, col);
        bg.addColorStop(0.55, '#fff3c4');
        bg.addColorStop(0.75, col);
        bg.addColorStop(1, '#2a0f3f');
        c.fillStyle = bg;
        c.beginPath();
        c.ellipse(0, cy, r * 0.82, r, 0, 0, Math.PI * 2);
        c.fill();
        // نوارهای تیره
        c.fillStyle = 'rgba(20,6,40,0.55)';
        c.beginPath();
        c.ellipse(0, cy - r * 0.25, r * 0.8, r * 0.1, 0, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.ellipse(0, cy + r * 0.3, r * 0.78, r * 0.09, 0, 0, Math.PI * 2);
        c.fill();
        // درپوش‌ها
        c.fillStyle = '#2b1554';
        rr(c, -r * 0.42, cy - r * 1.12, r * 0.84, r * 0.2, r * 0.06);
        c.fill();
        rr(c, -r * 0.34, cy + r * 0.95, r * 0.68, r * 0.16, r * 0.05);
        c.fill();
        // آویز تزئینی
        c.strokeStyle = 'rgba(255,230,180,0.6)';
        c.lineWidth = Math.max(1, 0.03 * U);
        c.beginPath();
        c.moveTo(0, cy + r * 1.1);
        c.lineTo(0, cy + r * 1.7);
        c.stroke();
        c.fillStyle = '#ffe9b0';
        for (const [dx, dy, rr2] of [[-0.75, -0.6, 0.03], [0.7, -0.9, 0.025], [0.55, 0.6, 0.02]]) {
          c.beginPath();
          c.arc(dx * r, cy + dy * r, rr2 * U, 0, Math.PI * 2);
          c.fill();
        }
      },
    };
  } else {
    // پشتیبان
    return null;
  }

  let bmp = spriteCache.get(key);
  if (!bmp) {
    bmp = makeBitmap(key, spec.w, spec.h, spec.ax, spec.ay, spec.draw);
    spriteCache.set(key, bmp);
  }
  return bmp;
}

function drawSprite(ctx, sp, x, y, unit, clipY, fog) {
  if (y > clipY + 6 || fog <= 0.02) return;
  const bmp = getSpriteBitmap(sp);
  if (!bmp) return;
  const s = unit / SPR_U;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fog));
  ctx.drawImage(bmp.canvas, x - bmp.ax * s, y - bmp.ay * s, bmp.w * s, bmp.h * s);
  ctx.restore();
}

function drawPickup(ctx, x, y, unit, t, fog) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fog));
  const bob = Math.sin(t * 5 + x * 0.01) * unit * 0.12;
  const w = unit * 0.4;
  const h = unit * 0.66;
  const cx = x;
  const cy = y - unit * 0.6 + bob;

  // حلقه نور روی زمین
  ctx.strokeStyle = 'rgba(56,189,248,0.6)';
  ctx.lineWidth = Math.max(1, unit * 0.035);
  ctx.beginPath();
  ctx.ellipse(cx, y, unit * (0.34 + 0.05 * Math.sin(t * 4)), unit * 0.09, 0, 0, Math.PI * 2);
  ctx.stroke();

  // هاله آبی
  const halo = ctx.createRadialGradient(cx, cy, w * 0.2, cx, cy, w * 1.7);
  halo.addColorStop(0, 'rgba(56,189,248,0.5)');
  halo.addColorStop(1, 'rgba(56,189,248,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - w * 1.8, cy - w * 1.8, w * 3.6, w * 3.6);

  // بدنه کپسول
  const bg = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  bg.addColorStop(0, '#075985');
  bg.addColorStop(0.35, '#38bdf8');
  bg.addColorStop(0.55, '#bae6fd');
  bg.addColorStop(0.75, '#0ea5e9');
  bg.addColorStop(1, '#082f49');
  ctx.fillStyle = bg;
  rr(ctx, cx - w / 2, cy - h / 2, w, h, w * 0.3);
  ctx.fill();

  // سرپوش زرد
  ctx.fillStyle = '#fde047';
  rr(ctx, cx - w * 0.22, cy - h * 0.68, w * 0.44, h * 0.2, w * 0.08);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(cx - w * 0.14, cy - h * 0.64, w * 0.28, h * 0.045);

  // آذرخش سفید
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(cx + w * 0.07, cy - h * 0.24);
  ctx.lineTo(cx - w * 0.16, cy + h * 0.05);
  ctx.lineTo(cx - w * 0.01, cy + h * 0.05);
  ctx.lineTo(cx - w * 0.08, cy + h * 0.28);
  ctx.lineTo(cx + w * 0.17, cy - h * 0.04);
  ctx.lineTo(cx + w * 0.02, cy - h * 0.04);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ───────────────────────── ماشین‌ها: آثار هنری کش‌شده با جزئیات کامل ─────────────────────────
const CAR_DW = 276;
const CAR_DH = 226;
const CAR_AX = 138;
const CAR_AY = 196;
const CAR_W = 200;
const carCache = new Map();

const carHeightFactor = (kind) => (kind === 'van' ? 0.74 : kind === 'sport' ? 0.585 : 0.625);
const PLATE_NUMS = ['24', '58', '73', '86', '12', '47', '69', '95'];

function paintCar(c, kind, col, hero) {
  const w = CAR_W;
  const h = w * carHeightFactor(kind);
  const sport = kind === 'sport' || hero;
  const van = kind === 'van';

  // ── بدنه اصلی ──
  const shoulderY = -h * (van ? 0.72 : 0.705);
  const topHalf = (van ? 0.415 : 0.375) * w;
  const bodyPath = () => {
    c.beginPath();
    c.moveTo(-0.45 * w, -h * 0.128);
    c.bezierCurveTo(-0.55 * w, -h * 0.165, -0.565 * w, -h * 0.3, -0.535 * w, -h * 0.47);
    c.bezierCurveTo(-0.525 * w, -h * 0.6, -0.48 * w, -h * 0.675, -topHalf, shoulderY);
    c.lineTo(topHalf, shoulderY);
    c.bezierCurveTo(0.48 * w, -h * 0.675, 0.525 * w, -h * 0.6, 0.535 * w, -h * 0.47);
    c.bezierCurveTo(0.565 * w, -h * 0.3, 0.55 * w, -h * 0.165, 0.45 * w, -h * 0.128);
    c.closePath();
  };
  bodyPath();
  const bg = c.createLinearGradient(0, shoulderY, 0, -h * 0.12);
  bg.addColorStop(0, col.light);
  bg.addColorStop(0.16, col.body);
  bg.addColorStop(0.58, col.body);
  bg.addColorStop(0.84, col.dark);
  bg.addColorStop(0.97, '#1a0a24');
  bg.addColorStop(1, '#0d0516');
  c.fillStyle = bg;
  c.fill();

  // جلوه‌های سطح رنگ (فقط داخل بدنه)
  c.save();
  bodyPath();
  c.clip();
  // بازتاب افق نئونی
  const refl = c.createLinearGradient(0, -h * 0.62, 0, -h * 0.18);
  refl.addColorStop(0, 'rgba(255,110,170,0)');
  refl.addColorStop(0.55, 'rgba(255,120,175,0.2)');
  refl.addColorStop(0.85, 'rgba(140,120,255,0.16)');
  refl.addColorStop(1, 'rgba(80,220,255,0.14)');
  c.fillStyle = refl;
  c.fillRect(-w, -h * 0.65, 2 * w, h * 0.5);
  // نوار براق افقی
  const band = c.createLinearGradient(0, shoulderY, 0, shoulderY + h * 0.16);
  band.addColorStop(0, 'rgba(255,255,255,0.32)');
  band.addColorStop(0.4, 'rgba(255,255,255,0.08)');
  band.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = band;
  c.fillRect(-w, shoulderY, 2 * w, h * 0.18);
  // نور لبه چپ (فیروزه‌ای) و راست (صورتی)
  let rg = c.createLinearGradient(-0.58 * w, 0, -0.26 * w, 0);
  rg.addColorStop(0, 'rgba(110,225,255,0.34)');
  rg.addColorStop(1, 'rgba(110,225,255,0)');
  c.fillStyle = rg;
  c.fillRect(-w, -h, 0.6 * w, h * 1.2);
  rg = c.createLinearGradient(0.58 * w, 0, 0.26 * w, 0);
  rg.addColorStop(0, 'rgba(255,95,180,0.34)');
  rg.addColorStop(1, 'rgba(255,95,180,0)');
  c.fillStyle = rg;
  c.fillRect(0.38 * w, -h, 0.6 * w, h * 1.2);
  // سایه پایین
  const bot = c.createLinearGradient(0, -h * 0.26, 0, -h * 0.12);
  bot.addColorStop(0, 'rgba(6,2,16,0)');
  bot.addColorStop(1, 'rgba(6,2,16,0.62)');
  c.fillStyle = bot;
  c.fillRect(-w, -h * 0.28, 2 * w, h * 0.17);
  // برق‌های نقطه‌ای
  c.fillStyle = 'rgba(255,255,255,0.17)';
  c.beginPath();
  c.ellipse(-0.19 * w, shoulderY + h * 0.06, 0.2 * w, h * 0.03, -0.05, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.ellipse(0.36 * w, -h * 0.42, 0.026 * w, h * 0.11, 0.12, 0, Math.PI * 2);
  c.fill();
  // نوارهای مسابقه‌ای ماشین قهرمان
  if (hero) {
    c.fillStyle = 'rgba(255,250,252,0.92)';
    c.fillRect(-0.115 * w, -h * 1.2, 0.058 * w, h * 1.3);
    c.fillRect(0.057 * w, -h * 1.2, 0.058 * w, h * 1.3);
    c.fillStyle = 'rgba(34,211,238,0.55)';
    c.fillRect(-0.13 * w, -h * 1.2, 0.012 * w, h * 1.3);
    c.fillRect(0.118 * w, -h * 1.2, 0.012 * w, h * 1.3);
  }
  // قوس گلگیر اسپرت
  if (sport) {
    for (const side of [-1, 1]) {
      c.strokeStyle = 'rgba(0,0,0,0.26)';
      c.lineWidth = w * 0.012;
      c.beginPath();
      c.ellipse(side * 0.44 * w, -h * 0.225, 0.145 * w, h * 0.095, 0, Math.PI * 1.04, Math.PI * 1.96);
      c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.16)';
      c.lineWidth = w * 0.006;
      c.beginPath();
      c.ellipse(side * 0.44 * w, -h * 0.215, 0.15 * w, h * 0.1, 0, Math.PI * 1.1, Math.PI * 1.9);
      c.stroke();
    }
  }
  c.restore();

  // لبه روشن بالای صندوق
  c.strokeStyle = 'rgba(255,255,255,0.4)';
  c.lineWidth = Math.max(1.2, w * 0.008);
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-topHalf * 0.94, shoulderY + h * 0.006);
  c.lineTo(topHalf * 0.94, shoulderY + h * 0.006);
  c.stroke();

  // خط درز صندوق
  c.strokeStyle = 'rgba(6,2,16,0.4)';
  c.lineWidth = Math.max(1, w * 0.006);
  c.beginPath();
  c.moveTo(-0.33 * w, shoulderY + h * 0.015);
  c.quadraticCurveTo(-0.3 * w, -h * 0.6, -0.27 * w, -h * 0.585);
  c.moveTo(0.33 * w, shoulderY + h * 0.015);
  c.quadraticCurveTo(0.3 * w, -h * 0.6, 0.27 * w, -h * 0.585);
  c.stroke();

  // ── اتاقک و سقف ──
  const cabTop = -h * (van ? 1.0 : 0.998);
  const cabBase = -h * (van ? 0.66 : 0.665);
  const cabHB = (van ? 0.445 : sport ? 0.41 : 0.39) * w;
  const cabHT = (van ? 0.39 : sport ? 0.285 : 0.275) * w;
  const cabPath = () => {
    c.beginPath();
    c.moveTo(-cabHB, cabBase + h * 0.035);
    c.quadraticCurveTo(-cabHB * 0.985, -h * 0.87, -cabHT, -h * 0.958);
    c.quadraticCurveTo(-cabHT * 0.62, cabTop - h * 0.018, 0, cabTop);
    c.quadraticCurveTo(cabHT * 0.62, cabTop - h * 0.018, cabHT, -h * 0.958);
    c.quadraticCurveTo(cabHB * 0.985, -h * 0.87, cabHB, cabBase + h * 0.035);
    c.closePath();
  };
  cabPath();
  const cg = c.createLinearGradient(0, cabTop, 0, cabBase);
  cg.addColorStop(0, col.light);
  cg.addColorStop(0.22, col.body);
  cg.addColorStop(0.7, col.dark);
  cg.addColorStop(1, '#12071c');
  c.fillStyle = cg;
  c.fill();
  c.save();
  cabPath();
  c.clip();
  // سقف تیره/کربنی برای اسپرت و قهرمان
  if (sport) {
    const rg2 = c.createLinearGradient(0, cabTop, 0, cabTop + h * 0.2);
    rg2.addColorStop(0, 'rgba(10,6,22,0.75)');
    rg2.addColorStop(1, 'rgba(10,6,22,0)');
    c.fillStyle = rg2;
    c.fillRect(-cabHB, cabTop - h * 0.05, cabHB * 2, h * 0.26);
  }
  let crg = c.createLinearGradient(-cabHB, 0, -cabHT * 0.2, 0);
  crg.addColorStop(0, 'rgba(110,225,255,0.32)');
  crg.addColorStop(1, 'rgba(110,225,255,0)');
  c.fillStyle = crg;
  c.fillRect(-cabHB, cabTop - h * 0.05, cabHB, h * 1.4);
  crg = c.createLinearGradient(cabHB, 0, cabHT * 0.2, 0);
  crg.addColorStop(0, 'rgba(255,95,180,0.32)');
  crg.addColorStop(1, 'rgba(255,95,180,0)');
  c.fillStyle = crg;
  c.fillRect(0, cabTop - h * 0.05, cabHB, h * 1.4);
  if (hero) {
    c.fillStyle = 'rgba(255,250,252,0.92)';
    c.fillRect(-0.115 * w, cabTop - h * 0.05, 0.058 * w, h * 0.5);
    c.fillRect(0.057 * w, cabTop - h * 0.05, 0.058 * w, h * 0.5);
  }
  c.restore();
  // هایلایت سقف
  c.strokeStyle = 'rgba(255,255,255,0.36)';
  c.lineWidth = Math.max(1.2, w * 0.008);
  c.beginPath();
  c.moveTo(-cabHT * 0.6, cabTop + h * 0.012);
  c.quadraticCurveTo(0, cabTop - h * 0.01, cabHT * 0.6, cabTop + h * 0.012);
  c.stroke();

  // آنتن کوسه‌ای (سواری/اسپرت)
  if (!van) {
    c.fillStyle = col.dark;
    c.beginPath();
    c.moveTo(-0.02 * w, cabTop + h * 0.004);
    c.quadraticCurveTo(0.02 * w, cabTop - h * 0.075, 0.085 * w, cabTop - h * 0.03);
    c.lineTo(0.07 * w, cabTop + h * 0.004);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.25)';
    c.lineWidth = Math.max(1, w * 0.004);
    c.beginPath();
    c.moveTo(0.01 * w, cabTop - h * 0.02);
    c.quadraticCurveTo(0.04 * w, cabTop - h * 0.055, 0.08 * w, cabTop - h * 0.03);
    c.stroke();
  }

  // آینه‌های بغل
  for (const side of [-1, 1]) {
    const mx = side < 0 ? -0.56 * w : 0.455 * w;
    c.fillStyle = col.dark;
    rr(c, mx, -h * 0.745, 0.105 * w, h * 0.06, 0.025 * w);
    c.fill();
    c.fillStyle = col.body;
    rr(c, mx + 0.008 * w, -h * 0.742, 0.075 * w, h * 0.028, 0.02 * w);
    c.fill();
    c.fillStyle = 'rgba(120,220,255,0.4)';
    rr(c, mx + 0.014 * w, -h * 0.734, 0.03 * w, h * 0.012, 0.01 * w);
    c.fill();
  }

  // ── شیشه عقب ──
  const winTop = -h * (van ? 0.955 : 0.938);
  const winBot = -h * 0.688;
  const wHB = cabHB - 0.078 * w;
  const wHT = cabHT - 0.045 * w;
  const winPath = () => {
    c.beginPath();
    c.moveTo(-wHB, winBot);
    c.quadraticCurveTo(-wHB * 0.93, winTop + h * 0.04, -wHT, winTop);
    c.lineTo(wHT, winTop);
    c.quadraticCurveTo(wHB * 0.93, winTop + h * 0.04, wHB, winBot);
    c.closePath();
  };
  winPath();
  const wgl = c.createLinearGradient(0, winTop, 0, winBot);
  wgl.addColorStop(0, '#26367c');
  wgl.addColorStop(0.35, '#17245e');
  wgl.addColorStop(0.62, '#3d2168');
  wgl.addColorStop(0.85, '#160d34');
  wgl.addColorStop(1, '#070a1e');
  c.fillStyle = wgl;
  c.fill();
  c.save();
  winPath();
  c.clip();
  // بازتاب نئونی روی شیشه
  c.fillStyle = 'rgba(255,130,190,0.2)';
  c.beginPath();
  c.moveTo(-wHB, winTop + h * 0.11);
  c.lineTo(wHB, winTop + h * 0.14);
  c.lineTo(wHB, winTop + h * 0.19);
  c.lineTo(-wHB, winTop + h * 0.16);
  c.closePath();
  c.fill();
  c.fillStyle = 'rgba(120,220,255,0.18)';
  c.beginPath();
  c.moveTo(-wHT - 0.02 * w, winTop + h * 0.005);
  c.lineTo(-wHT + 0.085 * w, winTop);
  c.lineTo(-wHB * 0.35, winBot);
  c.lineTo(-wHB * 0.82, winBot);
  c.closePath();
  c.fill();
  c.fillStyle = 'rgba(255,255,255,0.14)';
  c.beginPath();
  c.moveTo(wHT * 0.32, winTop);
  c.lineTo(wHT * 0.5, winTop);
  c.lineTo(-wHB * 0.08, winBot);
  c.lineTo(-wHB * 0.22, winBot);
  c.closePath();
  c.fill();
  // پشتی‌های صندلی داخل کابین
  for (const side of [-1, 1]) {
    c.fillStyle = 'rgba(4,5,16,0.88)';
    rr(c, side * 0.125 * w - 0.05 * w, winBot - h * 0.145, 0.1 * w, h * 0.15, 0.03 * w);
    c.fill();
    c.fillStyle = 'rgba(140,170,255,0.16)';
    rr(c, side * 0.125 * w - 0.038 * w, winBot - h * 0.14, 0.076 * w, h * 0.022, 0.012 * w);
    c.fill();
  }
  // آینه وسط
  c.fillStyle = 'rgba(5,6,18,0.85)';
  rr(c, -0.055 * w, winTop + h * 0.012, 0.11 * w, h * 0.032, 0.012 * w);
  c.fill();
  // خطوط بخارزدای شیشه
  c.strokeStyle = 'rgba(255,255,255,0.07)';
  c.lineWidth = 1;
  for (let i = 1; i <= 4; i++) {
    const yy = winBot - ((winBot - winTop) * i) / 5;
    c.beginPath();
    c.moveTo(-wHB, yy);
    c.lineTo(wHB, yy);
    c.stroke();
  }
  // برف‌پاک‌کن (ون و سواری)
  if (van) {
    c.strokeStyle = 'rgba(6,4,16,0.9)';
    c.lineWidth = Math.max(1.5, w * 0.014);
    c.beginPath();
    c.moveTo(0, winBot - h * 0.01);
    c.lineTo(-0.17 * w, winBot - h * 0.13);
    c.stroke();
    c.lineWidth = Math.max(1.5, w * 0.01);
    c.beginPath();
    c.moveTo(-0.21 * w, winBot - h * 0.095);
    c.lineTo(-0.13 * w, winBot - h * 0.17);
    c.stroke();
  }
  c.restore();
  // قاب لاستیکی دور شیشه
  winPath();
  c.strokeStyle = 'rgba(7,4,18,0.9)';
  c.lineWidth = Math.max(1.2, w * 0.009);
  c.stroke();
  // خط تزئینی کروم پایین شیشه
  if (sport) {
    const ch = c.createLinearGradient(-wHB, 0, wHB, 0);
    ch.addColorStop(0, 'rgba(180,190,220,0.2)');
    ch.addColorStop(0.5, 'rgba(240,245,255,0.75)');
    ch.addColorStop(1, 'rgba(180,190,220,0.2)');
    c.fillStyle = ch;
    c.fillRect(-wHB, winBot, wHB * 2, Math.max(1.2, h * 0.016));
  }

  // چراغ ترمز بالا (میانی)
  c.save();
  c.shadowColor = '#ff2d55';
  c.shadowBlur = 8;
  c.fillStyle = 'rgba(255,60,90,0.8)';
  rr(c, -0.085 * w, winTop + h * 0.004, 0.17 * w, Math.max(1.5, h * 0.022), h * 0.01);
  c.fill();
  c.restore();

  // ── چراغ‌های عقب ──
  const lyC = -h * 0.56;
  const lh = h * 0.086;
  if (van) {
    // چراغ‌های عمودی ون
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? -0.47 * w : 0.385 * w;
      const cw = 0.085 * w;
      c.fillStyle = '#120b20';
      rr(c, x0 - 0.012 * w, -h * 0.685, cw + 0.024 * w, h * 0.37, 0.02 * w);
      c.fill();
      c.save();
      c.shadowColor = '#ff3355';
      c.shadowBlur = 14;
      for (let k = 0; k < 4; k++) {
        const seg = k === 0 ? '#ffd9df' : '#ff2d55';
        const lg = c.createLinearGradient(0, -h * 0.665 + k * h * 0.088, 0, -h * 0.665 + (k + 1) * h * 0.088);
        if (k === 0) {
          lg.addColorStop(0, '#fff5f5');
          lg.addColorStop(1, '#cbd5e1');
        } else {
          lg.addColorStop(0, '#ffc2cf');
          lg.addColorStop(0.4, '#ff3a5c');
          lg.addColorStop(1, '#9f1239');
        }
        c.fillStyle = k === 0 ? seg : lg;
        rr(c, x0, -h * 0.67 + k * h * 0.088, cw, h * 0.072, 0.015 * w);
        c.fill();
      }
      c.restore();
    }
  } else if (sport) {
    // نوار نور یکپارچه اسپرت
    c.fillStyle = '#0d0618';
    rr(c, -0.505 * w, lyC - lh * 0.6, 1.01 * w, lh * 1.26, lh * 0.4);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.1)';
    c.lineWidth = 1;
    rr(c, -0.505 * w, lyC - lh * 0.6, 1.01 * w, lh * 1.26, lh * 0.4);
    c.stroke();
    c.save();
    c.shadowColor = '#ff2d55';
    c.shadowBlur = 20;
    // نوار افقی
    const hb = c.createLinearGradient(0, lyC - lh * 0.3, 0, lyC + lh * 0.3);
    hb.addColorStop(0, '#ffd6de');
    hb.addColorStop(0.35, '#ff3d63');
    hb.addColorStop(1, '#8f0f2d');
    c.fillStyle = hb;
    rr(c, -0.465 * w, lyC - lh * 0.26, 0.93 * w, lh * 0.52, lh * 0.26);
    c.fill();
    // قلاب‌های عمودی دو سر
    for (const side of [-1, 1]) {
      const hx = side < 0 ? -0.472 * w : 0.43 * w;
      const hg = c.createLinearGradient(0, lyC - lh * 0.52, 0, lyC + lh * 0.52);
      hg.addColorStop(0, '#ffd6de');
      hg.addColorStop(0.5, '#ff3d63');
      hg.addColorStop(1, '#9f1239');
      c.fillStyle = hg;
      rr(c, hx, lyC - lh * 0.52, 0.042 * w, lh * 1.04, lh * 0.18);
      c.fill();
    }
    c.restore();
    // مغزه سفید داغ
    c.strokeStyle = 'rgba(255,245,250,0.75)';
    c.lineWidth = Math.max(1, lh * 0.12);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-0.44 * w, lyC - lh * 0.08);
    c.lineTo(0.44 * w, lyC - lh * 0.08);
    c.stroke();
    // لکه‌های LED
    c.fillStyle = 'rgba(255,255,255,0.85)';
    for (const k of [-0.32, -0.16, 0.16, 0.32]) {
      c.beginPath();
      c.arc(k * w, lyC + lh * 0.06, Math.max(0.8, lh * 0.07), 0, Math.PI * 2);
      c.fill();
    }
    // سایه دودی بالای نوار
    c.fillStyle = 'rgba(10,4,22,0.35)';
    rr(c, -0.49 * w, lyC - lh * 0.55, 0.98 * w, lh * 0.32, lh * 0.16);
    c.fill();
  } else {
    // چراغ‌های سواری
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? -0.475 * w : 0.185 * w;
      const cw = 0.29 * w;
      c.fillStyle = '#150a20';
      rr(c, x0 - 0.014 * w, lyC - lh * 0.64, cw + 0.028 * w, lh * 1.28, lh * 0.42);
      c.fill();
      c.save();
      c.shadowColor = '#ff2d55';
      c.shadowBlur = 16;
      const lg = c.createLinearGradient(0, lyC - lh / 2, 0, lyC + lh / 2);
      lg.addColorStop(0, '#ffd6de');
      lg.addColorStop(0.32, '#ff3d63');
      lg.addColorStop(0.8, '#c81e46');
      lg.addColorStop(1, '#7f1129');
      c.fillStyle = lg;
      rr(c, x0, lyC - lh / 2, cw, lh, lh * 0.4);
      c.fill();
      c.restore();
      // دیودهای راهنما
      c.fillStyle = 'rgba(255,244,248,0.85)';
      for (let k = 0; k < 3; k++) {
        rr(c, x0 + 0.025 * w + k * 0.082 * w, lyC - lh * 0.2, 0.058 * w, lh * 0.18, lh * 0.09);
        c.fill();
      }
      // گرادیان دودی
      const sm = c.createLinearGradient(x0, 0, x0 + cw, 0);
      sm.addColorStop(side < 0 ? 0 : 0.6, 'rgba(10,4,22,0)');
      sm.addColorStop(side < 0 ? 0.6 : 1, 'rgba(10,4,22,0.4)');
      sm.addColorStop(side < 0 ? 1 : 0, 'rgba(10,4,22,0)');
      c.fillStyle = 'rgba(12,5,24,0.22)';
      rr(c, x0, lyC - lh / 2, cw, lh * 0.3, lh * 0.14);
      c.fill();
    }
    // نوار اتصال وسط
    c.fillStyle = '#12081e';
    rr(c, -0.18 * w, lyC - lh * 0.25, 0.36 * w, lh * 0.5, lh * 0.2);
    c.fill();
    c.fillStyle = 'rgba(255,60,95,0.5)';
    c.fillRect(-0.14 * w, lyC - lh * 0.04, 0.28 * w, Math.max(1, lh * 0.08));
  }

  // ── نشان و پلاک ──
  // نشان مرکزی روی صندوق
  const embY = shoulderY + h * 0.055;
  if (!sport) {
    const eg = c.createLinearGradient(-0.035 * w, 0, 0.035 * w, 0);
    eg.addColorStop(0, '#cbd5e1');
    eg.addColorStop(0.5, '#ffffff');
    eg.addColorStop(1, '#94a3b8');
    c.fillStyle = eg;
    c.beginPath();
    c.ellipse(0, embY, 0.036 * w, h * 0.024, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#0f172a';
    c.beginPath();
    c.ellipse(0, embY, 0.022 * w, h * 0.015, 0, 0, Math.PI * 2);
    c.fill();
  } else {
    // نشان اسپرت (شورون کوچک)
    c.fillStyle = 'rgba(210,220,245,0.85)';
    c.beginPath();
    c.moveTo(-0.03 * w, embY - h * 0.02);
    c.lineTo(0.03 * w, embY - h * 0.02);
    c.lineTo(0, embY + h * 0.022);
    c.closePath();
    c.fill();
  }
  // نوشته مدل
  c.save();
  c.font = `800 ${Math.max(7, w * 0.036)}px "Segoe UI", Tahoma, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = 'rgba(235,240,255,0.75)';
  if (van) c.fillText('NFR CARGO', 0.3 * w, -h * 0.65);
  else if (sport) c.fillText(hero ? 'REACT GT-R' : 'GT', 0.27 * w, shoulderY + h * 0.05);
  else c.fillText('SEDAN', 0.29 * w, shoulderY + h * 0.052);
  c.restore();

  // حفره پلاک و پلاک
  const py = -h * 0.46;
  const pw = 0.26 * w;
  const ph = h * 0.092;
  c.fillStyle = '#0d0618';
  rr(c, -pw / 2 - 0.025 * w, py - 0.016 * h, pw + 0.05 * w, ph + 0.032 * h, 0.018 * w);
  c.fill();
  const plg = c.createLinearGradient(0, py, 0, py + ph);
  plg.addColorStop(0, '#ffffff');
  plg.addColorStop(1, '#c7d2e3');
  c.fillStyle = plg;
  rr(c, -pw / 2, py, pw, ph, 0.012 * w);
  c.fill();
  // نوار آبی پلاک
  c.fillStyle = '#1d4ed8';
  c.fillRect(-pw / 2, py, 0.05 * w, ph);
  c.fillStyle = 'rgba(255,255,255,0.85)';
  c.fillRect(-pw / 2 + 0.012 * w, py + ph * 0.25, 0.026 * w, ph * 0.5);
  // شماره پلاک
  let pn = 0;
  for (let i = 0; i < col.body.length; i++) pn = (pn + col.body.charCodeAt(i) * (i + 3)) % PLATE_NUMS.length;
  c.save();
  c.fillStyle = '#0f172a';
  c.font = `900 ${Math.max(7, ph * 0.78)}px "Arial Black", Tahoma, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(hero ? '07' : PLATE_NUMS[pn], 0.02 * w, py + ph * 0.54);
  c.restore();
  // چراغ کوچک پلاک
  c.fillStyle = 'rgba(255,255,255,0.5)';
  c.fillRect(-0.04 * w, py - 0.02 * h, 0.08 * w, Math.max(1, h * 0.012));

  // ── سپر و دیفیوزر ──
  // درز سپر
  c.strokeStyle = 'rgba(5,2,14,0.5)';
  c.lineWidth = Math.max(1.2, w * 0.007);
  c.beginPath();
  c.moveTo(-0.46 * w, -h * 0.33);
  c.quadraticCurveTo(0, -h * 0.31, 0.46 * w, -h * 0.33);
  c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.14)';
  c.lineWidth = Math.max(1, w * 0.005);
  c.beginPath();
  c.moveTo(-0.42 * w, -h * 0.318);
  c.quadraticCurveTo(0, -h * 0.3, 0.42 * w, -h * 0.318);
  c.stroke();
  // بدنه سپر با تیرگی ملایم
  c.save();
  c.beginPath();
  rr(c, -0.47 * w, -h * 0.325, 0.94 * w, h * 0.2, 0.04 * w);
  c.clip();
  const bsg = c.createLinearGradient(0, -h * 0.33, 0, -h * 0.125);
  bsg.addColorStop(0, 'rgba(255,255,255,0.1)');
  bsg.addColorStop(0.2, 'rgba(10,4,24,0)');
  bsg.addColorStop(0.72, 'rgba(10,4,24,0.3)');
  bsg.addColorStop(1, 'rgba(8,3,18,0.72)');
  c.fillStyle = bsg;
  c.fillRect(-0.5 * w, -h * 0.34, w, h * 0.22);
  // برق لبه‌های سپر
  let brg = c.createLinearGradient(-0.5 * w, 0, -0.25 * w, 0);
  brg.addColorStop(0, 'rgba(110,225,255,0.28)');
  brg.addColorStop(1, 'rgba(110,225,255,0)');
  c.fillStyle = brg;
  c.fillRect(-0.5 * w, -h * 0.34, 0.3 * w, h * 0.22);
  brg = c.createLinearGradient(0.5 * w, 0, 0.25 * w, 0);
  brg.addColorStop(0, 'rgba(255,95,180,0.28)');
  brg.addColorStop(1, 'rgba(255,95,180,0)');
  c.fillStyle = brg;
  c.fillRect(0.2 * w, -h * 0.34, 0.3 * w, h * 0.22);
  c.restore();

  // رفلکتورها (سواری/ون)
  if (!sport) {
    c.save();
    c.shadowColor = '#ff2d55';
    c.shadowBlur = 6;
    c.fillStyle = 'rgba(255,70,100,0.8)';
    for (const side of [-1, 1]) {
      rr(c, side * 0.355 * w - 0.05 * w, -h * 0.255, 0.1 * w, h * 0.028, h * 0.014);
      c.fill();
    }
    c.restore();
  }

  // دیفیوزر
  c.beginPath();
  c.moveTo(-0.355 * w, -h * 0.115);
  c.lineTo(0.355 * w, -h * 0.115);
  c.lineTo(0.4 * w, -h * 0.045);
  c.lineTo(-0.4 * w, -h * 0.045);
  c.closePath();
  const dg = c.createLinearGradient(0, -h * 0.12, 0, -h * 0.04);
  dg.addColorStop(0, '#1d1434');
  dg.addColorStop(1, '#07030f');
  c.fillStyle = dg;
  c.fill();
  c.save();
  c.clip();
  // بافت کربن برای قهرمان
  if (hero) {
    c.strokeStyle = 'rgba(255,255,255,0.07)';
    c.lineWidth = 1;
    for (let i = -12; i < 12; i++) {
      c.beginPath();
      c.moveTo(i * 0.05 * w, -h * 0.12);
      c.lineTo(i * 0.05 * w + 0.12 * w, -h * 0.04);
      c.stroke();
      c.beginPath();
      c.moveTo(i * 0.05 * w + 0.12 * w, -h * 0.12);
      c.lineTo(i * 0.05 * w, -h * 0.04);
      c.stroke();
    }
  }
  // پره‌های دیفیوزر
  c.fillStyle = 'rgba(150,135,205,0.4)';
  for (const px of [-0.22, -0.075, 0.075, 0.22]) {
    c.beginPath();
    c.moveTo(px * w - 0.01 * w, -h * 0.118);
    c.lineTo(px * w + 0.01 * w, -h * 0.118);
    c.lineTo(px * w + 0.018 * w, -h * 0.045);
    c.lineTo(px * w - 0.018 * w, -h * 0.045);
    c.closePath();
    c.fill();
  }
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,0.14)';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-0.355 * w, -h * 0.115);
  c.lineTo(0.355 * w, -h * 0.115);
  c.stroke();

  // اگزوزها
  const pipes = sport ? [-0.285, -0.205, 0.205, 0.285] : van ? [-0.29] : [-0.26, 0.26];
  for (const px of pipes) {
    const ex = px * w;
    const ey = -h * 0.1;
    const er = (sport ? 0.03 : 0.036) * w;
    const eg = c.createRadialGradient(ex, ey, er * 0.1, ex, ey, er);
    eg.addColorStop(0, '#05020b');
    eg.addColorStop(0.55, '#1d1533');
    eg.addColorStop(0.82, '#8d84b5');
    eg.addColorStop(1, '#e8e2ff');
    c.fillStyle = eg;
    c.beginPath();
    c.arc(ex, ey, er, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(10,4,22,0.9)';
    c.lineWidth = Math.max(1, er * 0.25);
    c.beginPath();
    c.arc(ex, ey, er * 0.96, 0, Math.PI * 2);
    c.stroke();
  }

  // ── بال عقب اسپرت / قهرمان ──
  if (sport) {
    const sy = -h * 0.88;
    for (const side of [-1, 1]) {
      const sx = side * 0.27 * w - 0.022 * w;
      c.fillStyle = '#120a20';
      rr(c, sx, -h * 0.9, 0.044 * w, h * 0.16, 0.012 * w);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.18)';
      c.fillRect(sx + 0.008 * w, -h * 0.9, 0.007 * w, h * 0.15);
    }
    // تیغه اصلی
    c.save();
    c.shadowColor = hero ? '#ff2d95' : 'rgba(0,0,0,0.5)';
    c.shadowBlur = hero ? 12 : 6;
    const wg = c.createLinearGradient(0, sy - h * 0.06, 0, sy + h * 0.03);
    wg.addColorStop(0, col.light);
    wg.addColorStop(0.35, col.body);
    wg.addColorStop(1, col.dark);
    c.fillStyle = wg;
    rr(c, -0.55 * w, sy - h * 0.06, 1.1 * w, h * 0.078, h * 0.026);
    c.fill();
    c.restore();
    // هایلایت لبه بالایی بال
    c.strokeStyle = 'rgba(255,255,255,0.4)';
    c.lineWidth = Math.max(1.2, w * 0.007);
    c.beginPath();
    c.moveTo(-0.53 * w, sy - h * 0.052);
    c.lineTo(0.53 * w, sy - h * 0.052);
    c.stroke();
    if (hero) {
      c.fillStyle = 'rgba(255,250,252,0.92)';
      c.fillRect(-0.115 * w, sy - h * 0.06, 0.058 * w, h * 0.078);
      c.fillRect(0.057 * w, sy - h * 0.06, 0.058 * w, h * 0.078);
    }
    // صفحه‌های انتهایی بال
    for (const side of [-1, 1]) {
      const ex = side < 0 ? -0.575 * w : 0.53 * w;
      const epg = c.createLinearGradient(0, sy - h * 0.095, 0, sy + h * 0.085);
      epg.addColorStop(0, col.light);
      epg.addColorStop(0.5, col.body);
      epg.addColorStop(1, col.dark);
      c.fillStyle = epg;
      rr(c, ex, sy - h * 0.095, 0.045 * w, h * 0.185, 0.012 * w);
      c.fill();
      c.fillStyle = hero ? '#22d3ee' : 'rgba(255,255,255,0.55)';
      rr(c, ex + 0.015 * w, sy - h * 0.078, 0.015 * w, h * 0.15, 0.007 * w);
      c.fill();
    }
  }

  // ── جزئیات ون ──
  if (van) {
    // درز درهای عقب
    c.strokeStyle = 'rgba(4,2,12,0.55)';
    c.lineWidth = Math.max(1.5, w * 0.009);
    c.beginPath();
    c.moveTo(0, -h * 0.68);
    c.lineTo(0, -h * 0.075);
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.14)';
    c.lineWidth = Math.max(1, w * 0.004);
    c.beginPath();
    c.moveTo(0.012 * w, -h * 0.67);
    c.lineTo(0.012 * w, -h * 0.09);
    c.stroke();
    // دستگیره‌ها
    for (const side of [-1, 1]) {
      c.fillStyle = '#1b1230';
      rr(c, side * 0.085 * w - 0.02 * w, -h * 0.37, 0.04 * w, h * 0.035, 0.01 * w);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.2)';
      c.fillRect(side * 0.085 * w - 0.015 * w, -h * 0.365, 0.03 * w, Math.max(1, h * 0.008));
    }
    // ریل سقف و بار
    const railY = cabTop - h * 0.035;
    c.fillStyle = '#1a1033';
    c.fillRect(-0.34 * w, railY, 0.68 * w, Math.max(1.5, h * 0.022));
    for (const rx of [-0.3, 0, 0.3]) {
      c.fillRect(rx * w - 0.012 * w, railY, 0.024 * w, h * 0.04);
    }
    const bx = -0.2 * w;
    const bgc = c.createLinearGradient(0, railY - h * 0.1, 0, railY);
    bgc.addColorStop(0, '#4b2e8a');
    bgc.addColorStop(0.4, '#2a1752');
    bgc.addColorStop(1, '#140a2b');
    c.fillStyle = bgc;
    rr(c, bx, railY - h * 0.095, 0.3 * w, h * 0.095, 0.016 * w);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.25)';
    c.lineWidth = 1;
    rr(c, bx, railY - h * 0.095, 0.3 * w, h * 0.095, 0.016 * w);
    c.stroke();
    c.fillStyle = '#ff2d95';
    c.fillRect(bx + 0.075 * w, railY - h * 0.095, 0.022 * w, h * 0.095);
    c.fillRect(bx + 0.2 * w, railY - h * 0.095, 0.022 * w, h * 0.095);
    // نردبان کنار در
    c.strokeStyle = '#1a1033';
    c.lineWidth = Math.max(1.5, w * 0.011);
    c.beginPath();
    c.moveTo(0.315 * w, -h * 0.98);
    c.lineTo(0.315 * w, -h * 0.26);
    c.moveTo(0.385 * w, -h * 0.98);
    c.lineTo(0.385 * w, -h * 0.26);
    c.stroke();
    c.lineWidth = Math.max(1, w * 0.008);
    for (let i = 0; i < 7; i++) {
      const yy = -h * (0.92 - i * 0.1);
      c.beginPath();
      c.moveTo(0.315 * w, yy);
      c.lineTo(0.385 * w, yy);
      c.stroke();
    }
    // گل‌گیرها
    c.fillStyle = '#0b0616';
    for (const side of [-1, 1]) {
      rr(c, side * 0.49 * w - 0.07 * w, -h * 0.05, 0.14 * w, h * 0.085, 0.01 * w);
      c.fill();
    }
  }

  // ── جزئیات ماشین قهرمان ──
  if (hero) {
    // کانال هوای روی سقف
    c.fillStyle = '#120a20';
    rr(c, -0.055 * w, cabTop - h * 0.048, 0.11 * w, h * 0.05, 0.02 * w);
    c.fill();
    c.fillStyle = '#22d3ee';
    rr(c, -0.04 * w, cabTop - h * 0.042, 0.08 * w, h * 0.012, 0.006 * w);
    c.fill();
    // نوار نئونی زیر سپر
    c.save();
    c.shadowColor = '#22d3ee';
    c.shadowBlur = 10;
    c.fillStyle = 'rgba(34,211,238,0.85)';
    rr(c, -0.4 * w, -h * 0.047, 0.8 * w, Math.max(1.5, h * 0.016), h * 0.008);
    c.fill();
    c.restore();
    // چراغ باران وسط دیفیوزر
    c.save();
    c.shadowColor = '#ff2d55';
    c.shadowBlur = 10;
    c.fillStyle = '#ff3b5c';
    rr(c, -0.02 * w, -h * 0.125, 0.04 * w, h * 0.05, h * 0.012);
    c.fill();
    c.restore();
    // نوارهای سفید روی صفحه‌های انتهایی بال
    c.fillStyle = 'rgba(255,250,252,0.9)';
    for (const side of [-1, 1]) {
      const ex = side < 0 ? -0.575 * w : 0.53 * w;
      c.fillRect(ex, -h * 0.6 + h * 0.03, 0.045 * w, h * 0.015);
    }
  }
}

function getCarBitmap(kind, col, hero) {
  const key = `${kind}|${col.body}|${hero ? 'h' : 't'}`;
  let bmp = carCache.get(key);
  if (bmp) return bmp;
  const res = hero ? 3 : 1.8;
  bmp = makeBitmap(
    key,
    CAR_DW,
    CAR_DH,
    CAR_AX,
    CAR_AY,
    (c) => paintCar(c, kind, col, hero),
    res
  );
  carCache.set(key, bmp);
  return bmp;
}

// چرخ‌های عقب: زیر گلگیر می‌نشینند و آج متحرک چرخششان را نشان می‌دهد
function drawWheels(ctx, w, h, kind, rot) {
  const sport = kind === 'sport';
  const van = kind === 'van';
  const tw = (sport ? 0.16 : van ? 0.145 : 0.15) * w; // عرض لاستیک در نمای عقب
  const outer = (sport ? 0.58 : van ? 0.566 : 0.568) * w; // لبه بیرونی
  const top = -h * 0.32;
  const th = h * 0.316; // تا نزدیک سطح زمین
  const r = tw * 0.34;
  const step = tw * 0.36; // فاصله آج‌ها
  const off = ((rot % step) + step) % step;

  for (const side of [-1, 1]) {
    const x0 = side > 0 ? outer - tw : -outer;
    ctx.save();
    rr(ctx, x0, top, tw, th, r);
    ctx.clip();

    // بدنه لاستیک
    const tg = ctx.createLinearGradient(x0, 0, x0 + tw, 0);
    tg.addColorStop(0, '#0b0716');
    tg.addColorStop(0.3, '#2a1f45');
    tg.addColorStop(0.52, '#171029');
    tg.addColorStop(0.8, '#0d0818');
    tg.addColorStop(1, '#040208');
    ctx.fillStyle = tg;
    ctx.fillRect(x0, top, tw, th);

    // آج متحرک: بلوک‌های مورب که با چرخش به سمت بالا می‌روند
    const bandH = step * 0.52;
    const bands = Math.ceil(th / step) + 3;
    const ag = ctx.createLinearGradient(x0, 0, x0 + tw, 0);
    ag.addColorStop(0, 'rgba(200,185,255,0.1)');
    ag.addColorStop(0.26, 'rgba(224,212,255,0.42)');
    ag.addColorStop(0.5, 'rgba(110,90,170,0.1)');
    ag.addColorStop(0.74, 'rgba(224,212,255,0.38)');
    ag.addColorStop(1, 'rgba(200,185,255,0.1)');
    ctx.fillStyle = ag;
    for (let k = -2; k < bands; k++) {
      const y = top + k * step - off;
      ctx.beginPath();
      ctx.moveTo(x0, y + bandH * 0.22);
      ctx.lineTo(x0 + tw, y);
      ctx.lineTo(x0 + tw, y + bandH * 0.84);
      ctx.lineTo(x0, y + bandH * 1.06);
      ctx.closePath();
      ctx.fill();
    }

    // شیارهای طولی (ثابت، حس حجم لاستیک)
    ctx.fillStyle = 'rgba(3,1,8,0.6)';
    ctx.fillRect(x0 + tw * 0.3, top, tw * 0.07, th);
    ctx.fillRect(x0 + tw * 0.63, top, tw * 0.07, th);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(x0 + tw * 0.3 + tw * 0.07, top, Math.max(1, tw * 0.02), th);
    ctx.fillRect(x0 + tw * 0.63 + tw * 0.07, top, Math.max(1, tw * 0.02), th);

    // سایه پایین و روشنایی لبه بیرونی
    const sh = ctx.createLinearGradient(0, top + th * 0.52, 0, top + th);
    sh.addColorStop(0, 'rgba(0,0,0,0)');
    sh.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = sh;
    ctx.fillRect(x0, top + th * 0.5, tw, th * 0.5);
    const edge = ctx.createLinearGradient(x0, 0, x0 + tw, 0);
    edge.addColorStop(side > 0 ? 0.82 : 0, 'rgba(0,0,0,0)');
    edge.addColorStop(side > 0 ? 1 : 0.18, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = edge;
    ctx.fillRect(x0, top, tw, th);
    ctx.restore();

    // خط دور لاستیک برای خوانایی روی آسفیلت تیره
    rr(ctx, x0, top, tw, th, r);
    ctx.strokeStyle = 'rgba(190,172,255,0.3)';
    ctx.lineWidth = Math.max(1, w * 0.004);
    ctx.stroke();
  }
}

function drawCar(ctx, cx, baseY, w, col, opts = {}) {
  const kind = opts.kind || 'car';
  const hero = !!opts.hero;
  const t = opts.t || 0;
  const bmp = getCarBitmap(kind, col, hero);
  const s = w / CAR_W;
  const h = w * carHeightFactor(kind);

  ctx.save();
  ctx.translate(cx, baseY);

  // سایه زمین
  ctx.save();
  ctx.scale(1, 0.16);
  const sg = ctx.createRadialGradient(0, 0, w * 0.1, 0, 0, w * 0.64);
  sg.addColorStop(0, 'rgba(0,0,0,0.72)');
  sg.addColorStop(0.6, 'rgba(0,0,0,0.44)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.64, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // چرخ‌ها قبل از بدنه تا داخل گلگیر بنشینند
  drawWheels(ctx, w, h, kind, opts.wheelRot || 0);

  // بدنه کش‌شده
  ctx.drawImage(bmp.canvas, -CAR_AX * s, -CAR_AY * s, CAR_DW * s, CAR_DH * s);

  // هاله ترمز (افزایشی)
  if (opts.brake) {
    const ly = -h * 0.56;
    const xs = kind === 'van' ? [-0.42, 0.42] : kind === 'sedan' ? [-0.33, 0.33] : [-0.34, 0.34];
    for (const px of xs) {
      glow(ctx, px * w, ly, w * 0.3, h * 0.2, '#ff2d55', 0.75);
    }
    glow(ctx, 0, -h * 0.945, w * 0.16, h * 0.08, '#ff2d55', 0.6);
  }

  // شعله نیترو (افزایشی)
  if (opts.boost) {
    const sport = kind === 'sport' || hero;
    const pipes = hero ? [-0.285, -0.205, 0.205, 0.285] : sport ? [-0.24, 0.24] : [-0.26, 0.26];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < pipes.length; i++) {
      const px = pipes[i];
      const fx = px * w;
      const fy = -h * 0.085;
      const flick =
        0.8 + 0.2 * Math.sin(t * 41 + i * 2.1) * Math.sin(t * 17 + i * 0.9 + 0.6);
      const main = i === 0 || i === pipes.length - 1 || !hero;
      const len = h * (hero ? 0.62 : 0.8) * flick * (main ? 1 : 0.68);
      const bw = w * (sport ? 0.062 : 0.07) * (main ? 1 : 0.85);
      const wob = Math.sin(t * 30 + i * 1.9) * bw * 0.45;
      // هاله شعله
      glow(ctx, fx, fy + len * 0.2, w * 0.085, len * 0.42, '#38bdf8', 0.42);
      glow(ctx, fx, fy + len * 0.05, w * 0.045, len * 0.2, '#ffffff', 0.2);
      // زبان بیرونی: ریشه باریک، شکم در یک‌سوم، نوک کشیده
      const rootW = bw * 0.5;
      const fg = ctx.createLinearGradient(0, fy, 0, fy + len);
      fg.addColorStop(0, 'rgba(240,250,255,0.92)');
      fg.addColorStop(0.14, 'rgba(125,211,252,0.92)');
      fg.addColorStop(0.42, 'rgba(96,165,250,0.72)');
      fg.addColorStop(0.7, 'rgba(168,85,247,0.46)');
      fg.addColorStop(0.88, 'rgba(244,114,182,0.26)');
      fg.addColorStop(1, 'rgba(255,45,149,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(fx - rootW, fy);
      ctx.bezierCurveTo(fx - bw * 1.12, fy + len * 0.2, fx - bw * 0.55 + wob, fy + len * 0.62, fx + wob, fy + len);
      ctx.bezierCurveTo(fx + bw * 0.55 + wob, fy + len * 0.62, fx + bw * 1.12, fy + len * 0.2, fx + rootW, fy);
      ctx.closePath();
      ctx.fill();
      // مغزه سفید باریک
      const cl = len * 0.48;
      const fg2 = ctx.createLinearGradient(0, fy, 0, fy + cl);
      fg2.addColorStop(0, 'rgba(255,255,255,0.95)');
      fg2.addColorStop(0.5, 'rgba(186,230,253,0.7)');
      fg2.addColorStop(1, 'rgba(125,211,252,0)');
      ctx.fillStyle = fg2;
      ctx.beginPath();
      ctx.moveTo(fx - rootW * 0.5, fy);
      ctx.quadraticCurveTo(fx - bw * 0.48, fy + cl * 0.38, fx + wob * 0.35, fy + cl);
      ctx.quadraticCurveTo(fx + bw * 0.48, fy + cl * 0.38, fx + rootW * 0.5, fy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // هاله آبی زیر ماشین
    glow(ctx, 0, -h * 0.06, w * 0.85, h * 0.42, '#38bdf8', 0.42);
  }

  ctx.restore();
}

// ───────────────────────── کلاس اصلی بازی ─────────────────────────
export class RacingGame {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.handlers = handlers;
    this.audio = new GameAudio();

    this.keys = { left: false, right: false, up: false, down: false, nitro: false };
    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
    this.running = false;
    this.paused = false;
    this.over = false;
    this.time = 0;
    this.acc = 0;
    this.lastTime = 0;
    this.lastEmit = 0;
    this.messages = [];
    this.particles = [];
    this.boosting = false;
    this.steerVisual = 0;

    this._onKeyDown = (e) => this.handleKey(e, true);
    this._onKeyUp = (e) => this.handleKey(e, false);
    this._onBlur = () => this.releaseKeys();
    this._loop = this.loop.bind(this);

    this.seedWorld();
    this.resize();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(canvas);
  }

  // ── ساخت دنیا (پیست + ترافیک + پیکاپ‌ها) ──
  seedWorld() {
    const { segments, trackLength } = buildTrack();
    this.segments = segments;
    this.trackLength = trackLength;

    this.cars = [];
    for (let i = 0; i < 42; i++) {
      const offset = pick(LANE_OFFSETS) + rnd(-0.07, 0.07);
      const z = rnd(0.035, 0.995) * trackLength;
      const kind = pick(['car', 'car', 'car', 'sport', 'sport', 'van']);
      const speed =
        MAX_SPEED *
        (kind === 'van' ? rnd(0.28, 0.46) : kind === 'sport' ? rnd(0.42, 0.66) : rnd(0.32, 0.58));
      const car = {
        offset,
        baseOffset: offset,
        z,
        speed,
        color: pick(CAR_COLORS),
        kind,
        width: kind === 'van' ? 0.41 : kind === 'sport' ? 0.37 : 0.35,
        percent: 0,
        prevRel: null,
        segment: null,
      };
      car.segment = segments[Math.floor(z / SEGMENT_LENGTH) % segments.length];
      car.segment.cars.push(car);
      this.cars.push(car);
    }

    // پیش‌رسم بیت‌مپ ماشین‌ها برای جلوگیری از افت فریم در اولین ظاهر شدن
    for (const car of this.cars) getCarBitmap(car.kind, car.color, false);
    getCarBitmap('sport', PLAYER_COLORS, true);

    this.pickups = [];
    for (let i = 0; i < 26; i++) {
      const segIndex = Math.floor(rnd(0.04, 0.97) * segments.length);
      const seg = segments[segIndex];
      const p = {
        z: segIndex * SEGMENT_LENGTH + rnd(0.2, 0.8) * SEGMENT_LENGTH,
        offset: pick(LANE_OFFSETS),
        active: true,
        timer: 0,
        segment: seg,
      };
      seg.pickups.push(p);
      this.pickups.push(p);
    }
  }

  // ── سیستم ذرات (جرقه، دود، حلقه انرژی) ──
  particle(p) {
    if (this.particles.length >= 280) return;
    p.maxLife = p.life;
    this.particles.push(p);
  }

  burst(x, y, count, colors) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI * (0.12 + Math.random() * 0.76);
      const sp = rnd(140, 560);
      this.particle({
        type: 'spark',
        x: x + rnd(-46, 46),
        y: y + rnd(-14, 14),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: rnd(0.3, 0.75),
        size: rnd(1.5, 3.6),
        color: pick(colors),
        gravity: 950,
        drag: 0.9,
      });
    }
    for (let i = 0; i < 6; i++) {
      this.particle({
        type: 'smoke',
        x: x + rnd(-56, 56),
        y: y + rnd(-24, 4),
        vx: rnd(-50, 50),
        vy: rnd(-80, -12),
        life: rnd(0.6, 1.15),
        size: rnd(14, 24),
        grow: 44,
        color: '#b9a8e0',
        drag: 1.2,
      });
    }
  }

  updateParticles(dt) {
    const ps = this.particles;
    let n = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.gravity) p.vy += p.gravity * dt;
      if (p.drag) {
        p.vx *= 1 - Math.min(0.9, p.drag * dt);
        p.vy *= 1 - Math.min(0.9, p.drag * dt);
      }
      if (p.grow) p.size += p.grow * dt;
      ps[n++] = p;
    }
    ps.length = n;
  }

  drawParticles(ctx) {
    const ps = this.particles;
    if (!ps.length) return;
    ctx.save();
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      const k = Math.max(0, Math.min(1, p.life / p.maxLife));
      if (p.type === 'spark') {
        ctx.globalAlpha = k;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        ctx.stroke();
      } else if (p.type === 'ember') {
        ctx.globalAlpha = k * 0.45;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = k;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.85, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'smoke') {
        ctx.globalAlpha = k * 0.26;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'ring') {
        ctx.globalAlpha = k;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, 5 * k);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ── اندازه بوم و پس‌زمینه کش‌شده ──
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const W = Math.max(320, Math.floor(rect.width || 1280));
    const H = Math.max(240, Math.floor(rect.height || 720));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (W === this.width && H === this.height && dpr === this.dpr && this.backdrop) return;
    this.width = W;
    this.height = H;
    this.dpr = dpr;
    this.canvas.width = Math.floor(W * dpr);
    this.canvas.height = Math.floor(H * dpr);
    this.buildBackdrop();
  }

  buildBackdrop() {
    const W = this.width;
    const H = this.height;
    const dpr = this.dpr;
    const BW = Math.ceil(W * 1.3);
    const horizon = H * 0.5;
    this.backdropHorizon = horizon;
    this.backdropWidth = BW;
    this.backdropBase = (W - BW) / 2;

    const mk = () => {
      const cv = document.createElement('canvas');
      cv.width = Math.floor(BW * dpr);
      cv.height = Math.floor(H * dpr);
      const c = cv.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      return [cv, c];
    };

    let seed = 20241;
    const srnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    // ═══════════ لایه دور: آسمان، ستاره‌ها، سیاره، خورشید ═══════════
    const [far, g] = mk();

    const sky = g.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#020010');
    sky.addColorStop(0.22, '#0a0426');
    sky.addColorStop(0.44, '#260d58');
    sky.addColorStop(0.64, '#64197e');
    sky.addColorStop(0.8, '#c02e84');
    sky.addColorStop(0.92, '#ff6a80');
    sky.addColorStop(1, '#ffb469');
    g.fillStyle = sky;
    g.fillRect(0, 0, BW, horizon + 2);

    // سحابی‌های رنگی
    const blob = (bx, by, br, col, a) => {
      const rg = g.createRadialGradient(bx, by, 0, bx, by, br);
      rg.addColorStop(0, rgba(col, a));
      rg.addColorStop(1, rgba(col, 0));
      g.fillStyle = rg;
      g.fillRect(bx - br, by - br, br * 2, br * 2);
    };
    blob(BW * 0.2, horizon * 0.28, BW * 0.3, '#7c3aed', 0.22);
    blob(BW * 0.78, horizon * 0.2, BW * 0.34, '#0ea5e9', 0.14);
    blob(BW * 0.55, horizon * 0.5, BW * 0.4, '#db2777', 0.16);
    blob(BW * 0.08, horizon * 0.72, BW * 0.26, '#f97316', 0.12);

    // نوار کهکشانی مورب با غبار ستاره‌ای
    g.save();
    g.translate(BW * 0.5, horizon * 0.36);
    g.rotate(-0.38);
    const milky = g.createLinearGradient(-BW * 0.6, 0, BW * 0.6, 0);
    milky.addColorStop(0, 'rgba(120,80,220,0)');
    milky.addColorStop(0.4, 'rgba(170,120,255,0.16)');
    milky.addColorStop(0.6, 'rgba(255,130,200,0.16)');
    milky.addColorStop(1, 'rgba(120,80,220,0)');
    g.fillStyle = milky;
    g.beginPath();
    g.ellipse(0, 0, BW * 0.62, horizon * 0.085, 0, 0, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 160; i++) {
      const mx = (srnd() - 0.5) * BW * 1.1;
      const my = (srnd() - 0.5) * horizon * 0.16;
      g.globalAlpha = 0.25 + srnd() * 0.6;
      g.fillStyle = srnd() < 0.5 ? '#f5d0fe' : '#bae6fd';
      g.fillRect(mx, my, 1.2, 1.2);
    }
    g.restore();
    g.globalAlpha = 1;

    // ستاره‌ها
    for (let i = 0; i < 260; i++) {
      const sx = srnd() * BW;
      const sy = srnd() * srnd() * horizon * 0.78;
      const r = 0.35 + srnd() * srnd() * srnd() * 2.4;
      const fade = 1 - sy / (horizon * 0.95);
      g.globalAlpha = Math.min(1, (0.18 + srnd() * 0.82) * fade);
      g.fillStyle = i % 7 === 0 ? '#f9a8d4' : i % 7 === 1 ? '#a5f3fc' : i % 7 === 2 ? '#fde68a' : '#f1f5ff';
      g.beginPath();
      g.arc(sx, sy, r, 0, Math.PI * 2);
      g.fill();
      if (r > 1.35) {
        const rg = g.createRadialGradient(sx, sy, 0, sx, sy, r * 5);
        rg.addColorStop(0, 'rgba(255,255,255,0.45)');
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = rg;
        g.fillRect(sx - r * 5, sy - r * 5, r * 10, r * 10);
      }
      if (i % 23 === 0) {
        g.globalAlpha = 0.65;
        g.fillStyle = '#ffffff';
        g.fillRect(sx - r * 6, sy - 0.55, r * 12, 1.1);
        g.fillRect(sx - 0.55, sy - r * 6, 1.1, r * 12);
      }
    }
    g.globalAlpha = 1;

    // سیاره حلقه‌دار
    const plX = BW * 0.14;
    const plY = horizon * 0.27;
    const plR = Math.max(16, Math.min(BW, H) * 0.052);
    g.save();
    g.translate(plX, plY);
    g.rotate(-0.32);
    g.strokeStyle = 'rgba(253,186,116,0.55)';
    g.lineWidth = plR * 0.16;
    g.beginPath();
    g.ellipse(0, 0, plR * 2.05, plR * 0.56, 0, Math.PI, Math.PI * 2);
    g.stroke();
    g.restore();
    const pg = g.createRadialGradient(plX - plR * 0.4, plY - plR * 0.4, plR * 0.1, plX, plY, plR);
    pg.addColorStop(0, '#fde68a');
    pg.addColorStop(0.45, '#fb923c');
    pg.addColorStop(0.8, '#c026d3');
    pg.addColorStop(1, '#4c1d95');
    g.fillStyle = pg;
    g.beginPath();
    g.arc(plX, plY, plR, 0, Math.PI * 2);
    g.fill();
    // نوارهای جو سیاره
    g.save();
    g.beginPath();
    g.arc(plX, plY, plR, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = 'rgba(76,29,149,0.35)';
    g.fillRect(plX - plR, plY - plR * 0.15, plR * 2, plR * 0.16);
    g.fillRect(plX - plR, plY + plR * 0.26, plR * 2, plR * 0.12);
    g.restore();
    g.save();
    g.translate(plX, plY);
    g.rotate(-0.32);
    g.strokeStyle = 'rgba(254,215,170,0.85)';
    g.lineWidth = plR * 0.16;
    g.beginPath();
    g.ellipse(0, 0, plR * 2.05, plR * 0.56, 0, 0, Math.PI);
    g.stroke();
    g.restore();

    // ابرهای بالایی ثابت
    const softCloud = (cx, cy, cw, ch, col, a) => {
      const cg = g.createLinearGradient(cx - cw, cy, cx + cw, cy);
      cg.addColorStop(0, rgba(col, 0));
      cg.addColorStop(0.5, rgba(col, a));
      cg.addColorStop(1, rgba(col, 0));
      g.fillStyle = cg;
      g.beginPath();
      g.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
      g.fill();
    };
    for (let i = 0; i < 12; i++) {
      softCloud(
        srnd() * BW,
        horizon * (0.14 + srnd() * 0.56),
        90 + srnd() * 220,
        5 + srnd() * 10,
        srnd() < 0.5 ? '#ff7ab0' : '#8b7bff',
        0.08 + srnd() * 0.1
      );
    }

    // خورشید سینت‌ویو
    const R = Math.min(BW, H) * 0.215;
    const sunX = BW * 0.5;
    const sunY = horizon - R * 0.32;
    const halo = g.createRadialGradient(sunX, sunY, R * 0.4, sunX, sunY, R * 2.9);
    halo.addColorStop(0, 'rgba(255,120,140,0.58)');
    halo.addColorStop(0.42, 'rgba(255,80,150,0.2)');
    halo.addColorStop(1, 'rgba(255,80,150,0)');
    g.fillStyle = halo;
    g.fillRect(sunX - R * 3, sunY - R * 3, R * 6, R * 6);
    // حلقه‌های نور نزدیک به لبه خورشید
    for (let k = 1; k <= 2; k++) {
      g.strokeStyle = `rgba(255,190,210,${0.24 - k * 0.09})`;
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(sunX, sunY, R * (1.07 + k * 0.055), Math.PI * 1.2, Math.PI * 1.8);
      g.stroke();
    }
    // قرص خورشید با برش‌های افقی
    g.save();
    g.beginPath();
    g.rect(sunX - R * 1.3, sunY - R * 1.3, R * 2.6, horizon - (sunY - R * 1.3));
    g.clip();
    g.save();
    g.beginPath();
    g.arc(sunX, sunY, R, 0, Math.PI * 2);
    g.clip();
    const sunG = g.createLinearGradient(0, sunY - R, 0, sunY + R);
    sunG.addColorStop(0, '#fff7b0');
    sunG.addColorStop(0.3, '#ffc04d');
    sunG.addColorStop(0.62, '#ff5f86');
    sunG.addColorStop(1, '#b81a8f');
    g.fillStyle = sunG;
    g.fillRect(sunX - R, sunY - R, 2 * R, 2 * R);
    // هایلایت بالای قرص
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = R * 0.035;
    g.beginPath();
    g.arc(sunX, sunY, R * 0.9, Math.PI * 1.12, Math.PI * 1.55);
    g.stroke();
    // برش‌های افقی
    g.fillStyle = 'rgba(58,14,92,0.92)';
    for (let i = 0; i < 9; i++) {
      const tt = i / 9;
      const gy2 = sunY + R * (0.02 + tt * 0.98);
      g.fillRect(sunX - R, gy2, 2 * R, R * (0.016 + tt * 0.075));
    }
    g.restore();
    g.restore();
    // هاله ریز زیر خورشید روی افق
    const sunBase = g.createRadialGradient(sunX, horizon, 0, sunX, horizon, R * 1.9);
    sunBase.addColorStop(0, 'rgba(255,170,120,0.5)');
    sunBase.addColorStop(1, 'rgba(255,120,120,0)');
    g.fillStyle = sunBase;
    g.fillRect(sunX - R * 2, horizon - R * 0.52, R * 4, R * 1.1);

    // زمین پایه
    const ground = g.createLinearGradient(0, horizon, 0, H);
    ground.addColorStop(0, '#301257');
    ground.addColorStop(0.22, '#190d35');
    ground.addColorStop(1, '#0a0520');
    g.fillStyle = ground;
    g.fillRect(0, horizon, BW, H - horizon);

    // ═══════════ لایه میانی: کوه‌ها، شهر، سازه‌های شاخص ═══════════
    const [mid, m] = mk();

    // خط منحنی نرم روی نقاط کنترل (میان‌نقطه‌ها با quadratic)
    const curveTo = (pts) => {
      for (let i = 1; i < pts.length - 1; i++) {
        const xc = (pts[i][0] + pts[i + 1][0]) / 2;
        const yc = (pts[i][1] + pts[i + 1][1]) / 2;
        m.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc);
      }
      const last = pts[pts.length - 1];
      m.lineTo(last[0], last[1]);
    };

    // کوه‌های دور (خط‌الرأس نرم و پیوسته)
    {
      const pts = [];
      let mx = -60;
      let hy = horizon - H * 0.105;
      while (mx < BW + 100) {
        pts.push([mx, hy]);
        mx += 80 + srnd() * 90;
        hy += (srnd() - 0.5) * H * 0.075;
        hy = Math.max(horizon - H * 0.19, Math.min(horizon - H * 0.055, hy));
      }
      const mg = m.createLinearGradient(0, horizon - H * 0.2, 0, horizon);
      mg.addColorStop(0, '#8a2fa8');
      mg.addColorStop(0.55, '#5c2287');
      mg.addColorStop(1, '#3a1268');
      m.fillStyle = mg;
      m.beginPath();
      m.moveTo(pts[0][0], horizon + 4);
      m.lineTo(pts[0][0], pts[0][1]);
      curveTo(pts);
      m.lineTo(pts[pts.length - 1][0], horizon + 4);
      m.closePath();
      m.fill();
      // لبه روشن بالای خط‌الرأس
      m.strokeStyle = 'rgba(255,170,220,0.42)';
      m.lineWidth = 1.5;
      m.beginPath();
      m.moveTo(pts[0][0], pts[0][1]);
      curveTo(pts);
      m.stroke();
    }

    // تپه‌های نزدیک‌تر
    {
      const pts = [];
      let mx = -60;
      let hy = horizon - H * 0.042;
      while (mx < BW + 100) {
        pts.push([mx, hy]);
        mx += 70 + srnd() * 80;
        hy += (srnd() - 0.5) * H * 0.036;
        hy = Math.max(horizon - H * 0.075, Math.min(horizon - H * 0.022, hy));
      }
      const mg = m.createLinearGradient(0, horizon - H * 0.085, 0, horizon);
      mg.addColorStop(0, '#34146a');
      mg.addColorStop(1, '#1a0a3c');
      m.fillStyle = mg;
      m.beginPath();
      m.moveTo(pts[0][0], horizon + 4);
      m.lineTo(pts[0][0], pts[0][1]);
      curveTo(pts);
      m.lineTo(pts[pts.length - 1][0], horizon + 4);
      m.closePath();
      m.fill();
      m.strokeStyle = 'rgba(34,211,238,0.26)';
      m.lineWidth = 1.2;
      m.beginPath();
      m.moveTo(pts[0][0], pts[0][1]);
      curveTo(pts);
      m.stroke();
    }

    const twinkles = [];

    // شهر لایه دور
    const drawCity = (minH, maxH, colA, colB, winCol, winA, density, antennas, neon) => {
      let bx = -10;
      while (bx < BW + 10) {
        const bw = 14 + srnd() * 40;
        const bh = minH + srnd() * (maxH - minH);
        const bg = m.createLinearGradient(0, horizon - bh, 0, horizon);
        bg.addColorStop(0, colA);
        bg.addColorStop(1, colB);
        m.fillStyle = bg;
        m.fillRect(bx, horizon - bh, bw, bh + 3);
        // پله‌بندی بالای ساختمان
        if (srnd() < 0.35) {
          const sw = bw * (0.35 + srnd() * 0.3);
          const sh = 4 + srnd() * 12;
          const sx = bx + (bw - sw) * srnd();
          m.fillRect(sx, horizon - bh - sh, sw, sh + 1);
        }
        // خط نئونی لبه بعضی ساختمان‌ها
        if (neon && srnd() < 0.38) {
          m.fillStyle = srnd() < 0.5 ? 'rgba(34,211,238,0.7)' : 'rgba(255,45,149,0.7)';
          m.fillRect(bx + 1, horizon - bh + 1, bw - 2, 1.5);
        }
        if (antennas && srnd() < 0.32) {
          const ax = bx + bw * (0.25 + srnd() * 0.5);
          const ah = 9 + srnd() * 24;
          m.fillStyle = colA;
          m.fillRect(ax, horizon - bh - ah, 1.6, ah);
          m.fillStyle = '#ff5c8a';
          m.fillRect(ax - 1, horizon - bh - ah - 2.5, 3.6, 3.6);
          if (srnd() < 0.55) {
            twinkles.push({
              x: ax + 0.6,
              y: horizon - bh - ah - 1,
              color: '#ff4d7d',
              r: 7 + srnd() * 5,
              phase: srnd() * 6.28,
              speed: 2 + srnd() * 2.5,
            });
          }
        }
        // پنجره‌ها
        for (let wy = horizon - bh + 5; wy < horizon - 5; wy += 6.5) {
          for (let wx = bx + 3; wx < bx + bw - 4; wx += 5.5) {
            const q = srnd();
            if (q < density) {
              m.globalAlpha = winA * (0.45 + srnd() * 0.55);
              m.fillStyle = srnd() < 0.12 ? (srnd() < 0.5 ? '#ff9ecb' : '#fde047') : winCol;
              m.fillRect(wx, wy, 2.3, 3);
              if (neon && q < density * 0.07) {
                twinkles.push({
                  x: wx + 1,
                  y: wy + 1.5,
                  color: srnd() < 0.5 ? '#7df3ff' : '#ffd6f0',
                  r: 4 + srnd() * 4,
                  phase: srnd() * 6.28,
                  speed: 1.5 + srnd() * 3,
                });
              }
            }
          }
        }
        m.globalAlpha = 1;
        bx += bw + srnd() * 5;
      }
    };
    drawCity(H * 0.075, H * 0.185, '#5c2289', '#40166d', '#ffd6f0', 0.5, 0.3, false, false);

    // سازه‌های شاخص
    const beams = [];

    // هرم نئونی
    {
      const px = BW * 0.2;
      const hBase = H * 0.205;
      const hw = hBase * 0.78;
      const by = horizon + 4;
      const pg = m.createLinearGradient(0, by - hBase, 0, by);
      pg.addColorStop(0, '#9b3fc4');
      pg.addColorStop(0.6, '#5b1f8f');
      pg.addColorStop(1, '#2c0f58');
      m.fillStyle = pg;
      m.beginPath();
      m.moveTo(px, by - hBase);
      m.lineTo(px - hw, by);
      m.lineTo(px + hw, by);
      m.closePath();
      m.fill();
      // وجه سایه‌دار
      m.fillStyle = 'rgba(20,6,48,0.42)';
      m.beginPath();
      m.moveTo(px, by - hBase);
      m.lineTo(px + hw * 0.12, by - hBase * 0.3);
      m.lineTo(px + hw, by);
      m.closePath();
      m.fill();
      // لبه‌های نئونی
      m.strokeStyle = 'rgba(255,45,149,0.9)';
      m.lineWidth = 2;
      m.beginPath();
      m.moveTo(px - hw, by);
      m.lineTo(px, by - hBase);
      m.stroke();
      m.strokeStyle = 'rgba(34,211,238,0.85)';
      m.beginPath();
      m.moveTo(px, by - hBase);
      m.lineTo(px + hw, by);
      m.moveTo(px, by - hBase);
      m.lineTo(px + hw * 0.12, by - hBase * 0.3);
      m.stroke();
      // چراغ نوک هرم
      m.fillStyle = '#fff3b0';
      m.beginPath();
      m.arc(px, by - hBase, 3, 0, Math.PI * 2);
      m.fill();
      twinkles.push({ x: px, y: by - hBase, color: '#ffe066', r: 12, phase: 0, speed: 1.6 });
      beams.push({
        x: px,
        y: by - hBase,
        len: H * 0.62,
        base: -Math.PI / 2,
        amp: 0.55,
        speed: 0.42,
        phase: 0.3,
        color: '#ff6bb5',
        alpha: 0.2,
      });
    }

    // برج سوزنی
    {
      const px = BW * 0.795;
      const topH = H * 0.3;
      const by = horizon + 4;
      m.strokeStyle = '#3a166e';
      m.lineWidth = 3;
      m.beginPath();
      m.moveTo(px - 14, by);
      m.lineTo(px - 4, by - topH * 0.36);
      m.moveTo(px + 14, by);
      m.lineTo(px + 4, by - topH * 0.36);
      m.stroke();
      const tg = m.createLinearGradient(px - 5, 0, px + 5, 0);
      tg.addColorStop(0, '#2a1158');
      tg.addColorStop(0.5, '#7a35b5');
      tg.addColorStop(1, '#240f50');
      m.fillStyle = tg;
      m.fillRect(px - 3.5, by - topH * 0.78, 7, topH * 0.78);
      // کپسول بالایی
      const pod = m.createLinearGradient(0, by - topH * 0.84, 0, by - topH * 0.68);
      pod.addColorStop(0, '#c084fc');
      pod.addColorStop(0.5, '#6d28a8');
      pod.addColorStop(1, '#2a1158');
      m.fillStyle = pod;
      m.beginPath();
      m.ellipse(px, by - topH * 0.76, 20, 9, 0, 0, Math.PI * 2);
      m.fill();
      m.fillStyle = 'rgba(125,243,255,0.85)';
      m.fillRect(px - 18, by - topH * 0.765, 36, 1.6);
      // دکل و چراغ
      m.fillStyle = '#4c1d95';
      m.fillRect(px - 1.2, by - topH, 2.4, topH * 0.2);
      m.fillStyle = '#ff4d6d';
      m.beginPath();
      m.arc(px, by - topH, 3, 0, Math.PI * 2);
      m.fill();
      twinkles.push({ x: px, y: by - topH, color: '#ff3b5c', r: 14, phase: 1.2, speed: 5 });
      beams.push({
        x: px,
        y: by - topH,
        len: H * 0.55,
        base: -Math.PI / 2,
        amp: 0.6,
        speed: 0.36,
        phase: 2.4,
        color: '#6bd8ff',
        alpha: 0.17,
      });
    }

    // چرخ فلک نئونی
    {
      const cx = BW * 0.64;
      const rad = Math.min(H * 0.095, W * 0.075);
      const cy = horizon - rad * 1.28;
      m.strokeStyle = '#2a1158';
      m.lineWidth = 3;
      m.beginPath();
      m.moveTo(cx - rad * 0.55, horizon + 4);
      m.lineTo(cx, cy);
      m.lineTo(cx + rad * 0.55, horizon + 4);
      m.stroke();
      m.strokeStyle = 'rgba(168,85,247,0.55)';
      m.lineWidth = 1.2;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        m.beginPath();
        m.moveTo(cx, cy);
        m.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        m.stroke();
      }
      m.strokeStyle = '#c084fc';
      m.lineWidth = 2.2;
      m.beginPath();
      m.arc(cx, cy, rad, 0, Math.PI * 2);
      m.stroke();
      m.strokeStyle = 'rgba(253,224,71,0.85)';
      m.lineWidth = 1.2;
      m.beginPath();
      m.arc(cx, cy, rad * 0.78, 0, Math.PI * 2);
      m.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.26;
        const bx = cx + Math.cos(a) * rad;
        const by = cy + Math.sin(a) * rad;
        m.fillStyle = ['#ff2d95', '#22d3ee', '#fde047', '#a855f7'][i % 4];
        m.beginPath();
        m.arc(bx, by, 3.2, 0, Math.PI * 2);
        m.fill();
        if (i % 3 === 0) {
          twinkles.push({
            x: bx,
            y: by,
            color: ['#ff2d95', '#22d3ee', '#fde047', '#a855f7'][i % 4],
            r: 7,
            phase: i * 0.9,
            speed: 3,
          });
        }
      }
      m.fillStyle = '#fff3b0';
      m.beginPath();
      m.arc(cx, cy, 3.4, 0, Math.PI * 2);
      m.fill();
    }

    // شهر نزدیک (پیش‌زمینه)
    drawCity(H * 0.035, H * 0.115, '#251148', '#160a30', '#7df3ff', 0.85, 0.24, true, true);

    // مه رنگی روی خط افق
    const haze = m.createLinearGradient(0, horizon - H * 0.13, 0, horizon + H * 0.06);
    haze.addColorStop(0, 'rgba(255,110,160,0)');
    haze.addColorStop(0.5, 'rgba(255,120,165,0.3)');
    haze.addColorStop(0.78, 'rgba(160,70,180,0.5)');
    haze.addColorStop(1, 'rgba(91,29,125,0.5)');
    m.fillStyle = haze;
    m.fillRect(0, horizon - H * 0.13, BW, H * 0.19);

    // ═══════════ لایه ابرهای متحرک ═══════════
    const [cloudLayer, cl] = mk();
    for (let i = 0; i < 18; i++) {
      const cx = (0.06 + srnd() * 0.88) * BW;
      const cy = horizon * (0.12 + srnd() * 0.5);
      const cw = 90 + srnd() * 210;
      const ch = 5 + srnd() * 12;
      const col = srnd() < 0.45 ? '#ff86b8' : srnd() < 0.75 ? '#9d8cff' : '#7dd3fc';
      softCloud(cx, cy, cw, ch, col, 0.1 + srnd() * 0.12);
      softCloud(cx + cw * 0.16, cy + ch * 0.6, cw * 0.6, ch * 0.8, col, 0.08 + srnd() * 0.08);
    }

    this.farLayer = far;
    this.cloudLayer = cloudLayer;
    this.midLayer = mid;
    this.sunPos = { x: sunX, y: sunY, r: R };
    this.beams = beams;
    this.twinkles = twinkles;
    this.backdrop = far; // سازگاری

    // وینیت
    const vg = this.ctx.createRadialGradient(
      W / 2, H * 0.56, Math.min(W, H) * 0.34,
      W / 2, H * 0.56, Math.max(W, H) * 0.74
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.72, 'rgba(8,2,24,0.22)');
    vg.addColorStop(1, 'rgba(6,1,20,0.64)');
    this.vignette = vg;

    // برق سطح جاده
    const sheen = this.ctx.createLinearGradient(0, H * 0.5, 0, H);
    sheen.addColorStop(0, 'rgba(255,94,150,0)');
    sheen.addColorStop(0.5, 'rgba(255,94,150,0.05)');
    sheen.addColorStop(0.82, 'rgba(124,58,237,0.07)');
    sheen.addColorStop(1, 'rgba(34,211,238,0.1)');
    this.sheen = sheen;
  }

  // ── رسم پس‌زمینه چندلایه با پارالاکس، نورافکن و ستاره‌های چشمک‌زن ──
  renderBackdrop(ctx, W, H, curve) {
    if (!this.farLayer) return;
    const BW = this.backdropWidth || W;
    const margin = Math.max(0, (BW - W) / 2);
    const base = (W - BW) / 2;
    const t = this.time;

    const shiftFar = limit((-this.playerX * 0.016 - curve * 0.004) * W, -margin, margin);
    const shiftCloud = limit((-this.playerX * 0.03 - curve * 0.008) * W, -margin, margin);
    const shiftMid = limit((-this.playerX * 0.052 - curve * 0.014) * W, -margin, margin);

    ctx.drawImage(this.farLayer, base + shiftFar, 0, BW, H);

    // هاله تپنده خورشید
    const sp = this.sunPos;
    if (sp) {
      glow(
        ctx,
        base + shiftFar + sp.x,
        sp.y,
        sp.r * 2.9,
        sp.r * 2.9,
        '#ff5c8a',
        0.2 + 0.07 * Math.sin(t * 1.4)
      );
    }

    // شهاب سنگ
    const ss = this.shootingStar;
    if (ss && ss.life > 0) {
      const k = 1 - ss.life / ss.max;
      const hx = ss.x + ss.vx * k;
      const hy = ss.y + ss.vy * k;
      const tx = hx - ss.vx * 0.16;
      const ty = hy - ss.vy * 0.16;
      const alpha = Math.sin(Math.min(1, k) * Math.PI);
      const lg = ctx.createLinearGradient(hx, hy, tx, ty);
      lg.addColorStop(0, `rgba(255,255,255,${(alpha * 0.95).toFixed(3)})`);
      lg.addColorStop(0.35, `rgba(190,230,255,${(alpha * 0.6).toFixed(3)})`);
      lg.addColorStop(1, 'rgba(190,230,255,0)');
      ctx.save();
      ctx.strokeStyle = lg;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.restore();
    }

    // ابرهای متحرک (پیوسته)
    if (this.cloudLayer) {
      const drift = (t * 9) % BW;
      let cxo = base + shiftCloud - drift;
      cxo = ((cxo % BW) + BW) % BW;
      if (cxo > 0) cxo -= BW;
      ctx.drawImage(this.cloudLayer, cxo, 0, BW, H);
      ctx.drawImage(this.cloudLayer, cxo + BW, 0, BW, H);
    }

    // نورافکن‌های متحرک (پشت خط شهر)
    if (this.beams) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const b of this.beams) {
        const bx = base + shiftMid + b.x;
        const ang = b.base + Math.sin(t * b.speed + b.phase) * b.amp;
        const len = b.len;
        const spread = 0.09;
        ctx.save();
        ctx.translate(bx, b.y);
        ctx.rotate(ang);
        const bg = ctx.createLinearGradient(0, 0, 0, -len);
        bg.addColorStop(0, rgba(b.color, b.alpha));
        bg.addColorStop(0.5, rgba(b.color, b.alpha * 0.4));
        bg.addColorStop(1, rgba(b.color, 0));
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.moveTo(-2, 0);
        ctx.lineTo(2, 0);
        ctx.lineTo(Math.tan(spread) * len, -len);
        ctx.lineTo(-Math.tan(spread) * len, -len);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.drawImage(this.midLayer, base + shiftMid, 0, BW, H);

    // چراغ‌های چشمک‌زن شهر
    if (this.twinkles) {
      ctx.save();
      for (const tw of this.twinkles) {
        const k = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * tw.speed + tw.phase), 2);
        glow(ctx, base + shiftMid + tw.x, tw.y, tw.r * 2.4, tw.r * 2.4, tw.color, k * 0.85);
      }
      ctx.restore();
    }
  }

  // ── چرخه حیات ──
  attach() {
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }
  detach() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }

  start() {
    this.attach();
    this.audio.init();
    this.seedWorld();
    this.position = 0;
    this.playerX = 0;
    this.speed = 0;
    this.nitro = 55;
    this.health = 100;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.topSpeed = 0;
    this.distance = 0;
    this.time = 0;
    this.over = false;
    this.paused = false;
    this.invuln = 0;
    this.shake = 0;
    this.rumble = 0;
    this.boosting = false;
    this.steerVisual = 0;
    this.messages = [];
    this.particles = [];
    this.acc = 0;
    this.lastTime = 0;
    this.lastEmit = 0;
    this.releaseKeys();

    this.running = true;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this._loop);
    this.emit();
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.detach();
    this._ro?.disconnect();
    this.audio.destroy();
  }

  setMuted(m) {
    this.audio.setMuted(m);
  }

  releaseKeys() {
    this.keys.left = this.keys.right = this.keys.up = this.keys.down = this.keys.nitro = false;
  }

  handleKey(e, down) {
    const map = KEYMAP[e.code];
    if (!map) return;
    if (map === 'pause') {
      e.preventDefault();
      if (down && !e.repeat) this.togglePause();
      return;
    }
    if (this.over) return;
    e.preventDefault();
    if (this.paused) return;
    if (down) this.audio.init(); // اگر مرورگر صدا را معلق کرده، با اولین کلید فعال شود
    if (map === 'nitro' && down && !this.keys.nitro && this.nitro > 1) {
      this.audio.play('boost');
    }
    this.keys[map] = down;
  }

  setControl(name, pressed) {
    if (this.over || this.paused) return;
    if (name in this.keys) {
      if (name === 'nitro' && pressed && !this.keys.nitro && this.nitro > 1) {
        this.audio.play('boost');
      }
      this.keys[name] = pressed;
    }
  }

  togglePause() {
    if (this.over) return;
    this.paused = !this.paused;
    this.releaseKeys();
    this.acc = 0;
    this.lastTime = 0;
    if (this.paused) {
      this.audio.silence();
    } else {
      this.audio.init();
    }
    this.handlers.onPause?.(this.paused);
  }

  resume() {
    if (this.paused) this.togglePause();
  }

  // ── به‌روزرسانی منطق بازی ──
  update(dt) {
    this.time += dt;
    if (this.invuln > 0) this.invuln -= dt;
    this.shake = Math.max(0, this.shake - dt * 2.6);

    const playerSegment = findSegment(this.segments, this.position + PLAYER_Z);
    const speedPercent = this.speed / MAX_SPEED;

    // نیترو
    const wantBoost =
      this.keys.nitro && this.nitro > 0.5 && this.speed > MAX_SPEED * 0.18;
    if (wantBoost && !this.boosting) this.audio.play('boost');
    this.boosting = wantBoost;
    if (this.boosting) this.nitro = Math.max(0, this.nitro - 30 * dt);
    else this.nitro = Math.min(100, this.nitro + 7 * dt);

    // گاز / ترمز
    const maxSpeed = MAX_SPEED * (this.boosting ? NITRO_MULT : 1);
    if (this.keys.up) {
      if (this.speed < maxSpeed)
        this.speed = accelerate(this.speed, ACCEL * (this.boosting ? 1.7 : 1), dt, maxSpeed);
    } else if (this.keys.down) {
      this.speed = accelerate(this.speed, BREAKING, dt);
    } else if (!this.boosting) {
      // بدون گاز: کاهش تدریجی سرعت؛ اگر بالاتر از سقف عادی باشد، پایین‌تر با نرخ بیشتری برمی‌گردد
      if (this.speed <= maxSpeed) this.speed = Math.max(0, this.speed + DECEL * dt);
    }
    if (this.boosting) {
      this.speed = accelerate(this.speed, ACCEL * (this.keys.up ? 0.5 : 1.3), dt, maxSpeed);
    }
    if (this.speed > maxSpeed) {
      this.speed = Math.max(maxSpeed, this.speed + DECEL * 2.5 * dt);
    }

    // فرمان
    const dx = dt * 2.1 * speedPercent;
    if (this.keys.left) this.playerX -= dx;
    else if (this.keys.right) this.playerX += dx;
    this.playerX -= dx * speedPercent * playerSegment.curve * CENTRIFUGAL;
    this.steerVisual +=
      ((this.keys.left ? -1 : this.keys.right ? 1 : 0) - this.steerVisual) * Math.min(1, dt * 10);

    // خارج از جاده
    const offRoad = Math.abs(this.playerX) > 1.04;
    if (offRoad) {
      if (this.speed > OFF_ROAD_LIMIT) this.speed = accelerate(this.speed, OFF_ROAD_DECEL, dt);
      this.rumble = Math.min(1, this.rumble + dt * 5);
    } else {
      this.rumble = Math.max(0, this.rumble - dt * 5);
    }
    this.playerX = limit(this.playerX, -1.85, 1.85);

    // جلو رفتن
    this.position = increase(this.position, dt * this.speed, this.trackLength);
    this.distance += dt * this.speed;
    const kmh = (this.speed / MAX_SPEED) * TOP_KMH;
    if (kmh > this.topSpeed) this.topSpeed = kmh;
    this.score += dt * (this.speed / MAX_SPEED) * 55;

    this.updateCars(dt);
    this.updatePickups(dt);

    // برخورد
    if (this.invuln <= 0) {
      const playerZ = this.position + PLAYER_Z;
      for (const car of this.cars) {
        const rel = wrapDelta(car.z - playerZ, this.trackLength);
        if (Math.abs(rel) < 300 && Math.abs(car.offset - this.playerX) < 0.42) {
          this.crash(car);
          break;
        }
      }
    }

    // ذرات: گردوخاک خارج از جاده و جرقه‌های نیترو
    const carW = Math.min(this.width * 0.25, this.height * 0.48);
    if (offRoad && this.speed > MAX_SPEED * 0.08 && Math.random() < 0.6) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.particle({
        type: 'smoke',
        x: this.width / 2 + side * carW * 0.42 + rnd(-10, 10),
        y: this.height * 0.935 + rnd(-6, 6),
        vx: -side * rnd(10, 70) + this.steerVisual * 50,
        vy: rnd(-70, 5),
        life: rnd(0.45, 0.8),
        size: rnd(carW * 0.04, carW * 0.07),
        grow: carW * 0.22,
        color: Math.random() < 0.5 ? '#8a6ab8' : '#4b3272',
        drag: 1.4,
      });
    }
    if (this.boosting && Math.random() < 0.9) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.particle({
        type: 'ember',
        x:
          this.width / 2 +
          this.steerVisual * this.width * 0.022 +
          side * carW * 0.27 +
          rnd(-5, 5),
        y: this.height * 0.945 + rnd(6, 20),
        vx: rnd(-55, 55) + this.steerVisual * 90,
        vy: rnd(160, 360),
        life: rnd(0.25, 0.5),
        size: rnd(1.4, 3.4),
        color: Math.random() < 0.55 ? '#38bdf8' : Math.random() < 0.5 ? '#f472b6' : '#ffffff',
        drag: 1.1,
      });
    }
    this.updateParticles(dt);

    // پیام‌های شناور
    for (const m of this.messages) m.t += dt;
    this.messages = this.messages.filter((m) => m.t < m.life);

    // شهاب سنگ گاه‌به‌گاه در آسمان
    if (this.shootingStar) {
      this.shootingStar.life -= dt;
      if (this.shootingStar.life <= 0) this.shootingStar = null;
    } else if (Math.random() < dt * 0.16) {
      const w = this.width;
      const h = this.height;
      const life = rnd(0.55, 0.85);
      this.shootingStar = {
        x: rnd(w * 0.45, w * 1.08),
        y: rnd(h * 0.03, h * 0.24),
        vx: rnd(-680, -420),
        vy: rnd(120, 260),
        life,
        max: life,
      };
    }

    // صدا
    this.audio.engine(Math.min(1.4, speedPercent), this.boosting);
  }

  updateCars(dt) {
    const { segments, trackLength } = this;
    const playerZ = this.position + PLAYER_Z;
    for (const car of this.cars) {
      const oldSeg = car.segment;
      car.z += dt * car.speed;
      if (car.z >= trackLength) car.z -= trackLength;
      const newSeg = findSegment(segments, car.z);
      if (newSeg !== oldSeg) {
        const i = oldSeg.cars.indexOf(car);
        if (i >= 0) oldSeg.cars.splice(i, 1);
        newSeg.cars.push(car);
        car.segment = newSeg;
      }
      car.percent = percentRemaining(car.z, SEGMENT_LENGTH);

      const rel = wrapDelta(car.z - playerZ, trackLength);
      if (
        car.prevRel !== null &&
        car.prevRel > 0 &&
        rel <= 0 &&
        this.speed > car.speed * 1.02
      ) {
        const gap = Math.abs(car.offset - this.playerX);
        if (this.invuln <= 0.05 && gap < 0.95 && this.speed > MAX_SPEED * 0.4) {
          this.combo = Math.min(25, this.combo + 1);
          if (this.combo > this.maxCombo) this.maxCombo = this.combo;
          const bonus = 80 * this.combo;
          this.score += bonus;
          this.nitro = Math.min(100, this.nitro + 5);
          this.addMessage(`×${this.combo} عبور نزدیک!  +${bonus}`, '#67e8f9', 18 + this.combo);
          this.audio.play('near');
          // خطوط باد کنار صفحه
          const w = this.width;
          const h = this.height;
          for (let i = 0; i < 6; i++) {
            const side = i % 2 ? 1 : -1;
            this.particle({
              type: 'spark',
              x: w / 2 + side * rnd(w * 0.16, w * 0.46),
              y: rnd(h * 0.3, h * 0.86),
              vx: side * rnd(20, 90),
              vy: rnd(650, 1050),
              life: rnd(0.16, 0.3),
              size: rnd(1.2, 2.4),
              color: '#bae6fd',
            });
          }
        }
      }
      car.prevRel = rel;
    }
  }

  updatePickups(dt) {
    const playerZ = this.position + PLAYER_Z;
    for (const p of this.pickups) {
      if (!p.active) {
        p.timer -= dt;
        if (p.timer <= 0) p.active = true;
        continue;
      }
      const rel = wrapDelta(p.z - playerZ, this.trackLength);
      if (Math.abs(rel) < 260 && Math.abs(p.offset - this.playerX) < 0.42) {
        p.active = false;
        p.timer = 12;
        this.nitro = Math.min(100, this.nitro + 34);
        this.score += 150;
        this.addMessage('نیترو +۳۴   +۱۵۰', '#38bdf8', 20);
        this.audio.play('pick');
        // حلقه انرژی و جرقه‌های آبی
        this.particle({
          type: 'ring',
          x: this.width * 0.5,
          y: this.height * 0.84,
          vx: 0,
          vy: 0,
          life: 0.45,
          size: 16,
          grow: 240,
          color: '#38bdf8',
        });
        for (let i = 0; i < 12; i++) {
          const a = -Math.PI * (0.1 + Math.random() * 0.8);
          const sp = rnd(160, 480);
          this.particle({
            type: 'spark',
            x: this.width * 0.5 + rnd(-40, 40),
            y: this.height * 0.84,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: rnd(0.3, 0.55),
            size: rnd(1.5, 3),
            color: pick(['#38bdf8', '#a5f3fc', '#ffffff']),
            gravity: 600,
            drag: 1,
          });
        }
      }
    }
  }

  crash(car) {
    const closing = Math.max(0, this.speed - car.speed) / MAX_SPEED;
    const dmg = Math.round(10 + closing * 34 + Math.random() * 6);
    this.health = Math.max(0, this.health - dmg);
    this.speed = Math.min(this.speed, car.speed) * 0.55;
    this.invuln = 1.3;
    this.shake = 1;
    this.combo = 0;
    this.playerX += (this.playerX >= car.offset ? 1 : -1) * 0.16;
    this.playerX = limit(this.playerX, -1.85, 1.85);
    this.addMessage(`برخورد!  -${dmg}`, '#fb7185', 26);
    this.audio.play('crash');
    // انفجار جرقه و دود
    this.burst(
      this.width / 2,
      this.height * 0.85,
      28,
      ['#fde047', '#fb923c', '#ffffff', '#ff2d55', '#38bdf8']
    );
    if (this.health <= 0) this.endGame();
  }

  addMessage(text, color, size = 22) {
    this.messages.push({ text, color, size, t: 0, life: 1.2 });
    if (this.messages.length > 4) this.messages.shift();
  }

  endGame() {
    if (this.over) return;
    this.over = true;
    this.boosting = false;
    this.releaseKeys();
    this.audio.silence();
    this.audio.play('over');
    const result = {
      score: Math.floor(this.score),
      distance: Math.floor(this.distance / 120),
      topSpeed: Math.round(this.topSpeed),
      maxCombo: this.maxCombo,
      time: Math.floor(this.time),
    };
    this.emit();
    this.handlers.onGameOver?.(result);
  }

  emit() {
    this.handlers.onState?.({
      speed: Math.round((this.speed / MAX_SPEED) * TOP_KMH),
      nitro: this.nitro,
      health: this.health,
      score: Math.floor(this.score),
      combo: this.combo,
      distance: Math.floor(this.distance / 120),
      boosting: this.boosting,
      offRoad: Math.abs(this.playerX) > 1.04,
      time: this.time,
    });
  }

  loop(ms) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._loop);
    const now = ms / 1000;
    const dt = this.lastTime ? Math.min(0.1, now - this.lastTime) : 0;
    this.lastTime = now;

    if (!this.paused && !this.over) {
      this.acc += dt;
      let guard = 0;
      while (this.acc >= STEP && guard++ < 8) {
        this.update(STEP);
        this.acc -= STEP;
        if (this.over) break;
      }
      if (guard >= 8) this.acc = 0;
    } else {
      this.acc = 0;
    }

    if (now - this.lastEmit > 0.05) {
      this.lastEmit = now;
      this.emit();
    }
    this.render();
  }

  // ── رندر ──
  render() {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    if (!this.segments) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const segments = this.segments;
    const trackLength = this.trackLength;
    const baseSegment = findSegment(segments, this.position);
    const basePercent = percentRemaining(this.position, SEGMENT_LENGTH);
    const playerSegment = findSegment(segments, this.position + PLAYER_Z);
    const playerPercent = percentRemaining(this.position + PLAYER_Z, SEGMENT_LENGTH);
    const playerY = interpolate(
      playerSegment.p1.world.y,
      playerSegment.p2.world.y,
      playerPercent
    );
    const speedPct = Math.min(1.4, this.speed / MAX_SPEED);
    const cameraDepth =
      CAMERA_DEPTH * (this.boosting ? 0.84 : 1) * (1 + Math.min(1, speedPct) * 0.04);

    let maxy = H;
    let x = 0;
    let dx = -(baseSegment.curve * basePercent);

    const shakeAmt = this.shake * 14 + this.rumble * 5;
    const shakeX = (Math.random() - 0.5) * shakeAmt;
    const shakeY = (Math.random() - 0.5) * shakeAmt * 0.8;

    // دوربین: لرزش + رول ملایم هنگام فرمان/پیچ + زوم با سرعت
    const sp = Math.max(0, Math.min(1, speedPct));
    const roll = limit(
      this.steerVisual * 0.017 - limit(playerSegment.curve, -5, 5) * 0.0038,
      -0.03,
      0.03
    );
    const zoom = 1.052 + sp * 0.012 + (this.boosting ? 0.012 : 0);
    ctx.save();
    ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
    ctx.rotate(roll);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2);

    // پس‌زمینه چندلایه با پارالاکس
    this.renderBackdrop(ctx, W, H, playerSegment.curve);

    for (let n = 0; n < DRAW_DISTANCE; n++) {
      const segment = segments[(baseSegment.index + n) % segments.length];
      segment.looped = segment.index < baseSegment.index;
      segment.fog = exponentialFog(n / DRAW_DISTANCE, FOG_DENSITY);
      segment.clip = maxy;

      const camZ = this.position - (segment.looped ? trackLength : 0);
      project(segment.p1, this.playerX * ROAD_WIDTH - x, playerY + CAMERA_HEIGHT, camZ, cameraDepth, W, H, ROAD_WIDTH);
      project(segment.p2, this.playerX * ROAD_WIDTH - x - dx, playerY + CAMERA_HEIGHT, camZ, cameraDepth, W, H, ROAD_WIDTH);

      x += dx;
      dx += segment.curve;

      if (
        segment.p1.camera.z <= cameraDepth ||
        segment.p2.screen.y >= segment.p1.screen.y ||
        segment.p2.screen.y >= maxy
      )
        continue;

      renderSegment(
        ctx, W, LANES,
        segment.p1.screen.x, segment.p1.screen.y, segment.p1.screen.w,
        segment.p2.screen.x, segment.p2.screen.y, segment.p2.screen.w,
        segment.fog, segment.color, segment
      );
      maxy = segment.p2.screen.y;
    }

    // برق سطح جاده (بازتاب نئونی)
    if (this.sheen) {
      ctx.fillStyle = this.sheen;
      ctx.fillRect(-30, H * 0.5, W + 60, H * 0.5);
    }

    // اسپرایت‌ها، ماشین‌ها و پیکاپ‌ها از دور به نزدیک
    for (let n = DRAW_DISTANCE - 1; n > 0; n--) {
      const segment = segments[(baseSegment.index + n) % segments.length];
      if (!segment.p1.camera || segment.p1.camera.z <= cameraDepth) continue;
      if (!segment.p2.screen || !segment.p1.screen) continue;

      const s1 = segment.p1.screen;
      const s2 = segment.p2.screen;
      const mx = (s1.x + s2.x) / 2;
      const my = (s1.y + s2.y) / 2;
      const mw = (s1.w + s2.w) / 2;

      for (const sp of segment.sprites) {
        const unit = mw * sp.size;
        // حذف اسپرایت‌های خیلی نزدیک که کل صفحه را می‌پوشانند
        // آستانه حذف نزدیک بر اساس عرض واقعی بیت‌مپ تا اسپرایت‌ها غول‌آسا نشوند
        const maxK =
          sp.kind === 'post'
            ? 0.145
            : sp.kind === 'arch' || sp.kind === 'gantry'
            ? 0.24
            : sp.kind === 'palm'
            ? 0.115
            : sp.kind === 'tree'
            ? 0.15
            : sp.kind === 'board'
            ? 0.105
            : sp.kind === 'crystal'
            ? 0.085
            : sp.kind === 'grandstand'
            ? 0.095
            : sp.kind === 'sign'
            ? 0.165
            : sp.kind === 'rock'
            ? 0.075
            : sp.kind === 'lantern'
            ? 0.085
            : 0.16;
        const maxU = W * maxK;
        if (unit < 1.2 || unit > maxU) continue;
        const sx = mx + sp.offset * mw;
        if (sx < -unit * 2.4 || sx > W + unit * 2.4) continue;
        const fg = segment.fog;
        // محو شدن نرم هنگام نزدیک شدن به دوربین تا اسپرایت‌ها ناگهانی حذف نشوند
        const nf =
          unit > maxU * 0.58 ? Math.max(0, (maxU - unit) / (maxU * 0.42)) : 1;
        const fa = fg * nf;
        // هاله‌های نور افزایشی روی صحنه
        if (fa > 0.04 && unit > 2.4) {
          if (sp.kind === 'post') {
            const lx = sx + sp.armDir * 1.05 * unit;
            const ly = my - 3.01 * unit;
            glow(ctx, lx, my + unit * 0.12, unit * 1.5, unit * 0.46, sp.color, 0.34 * fa);
            glow(ctx, lx, ly, unit * 0.72, unit * 0.55, sp.color, 0.55 * fa);
          } else if (sp.kind === 'crystal') {
            const pulse = 0.85 + 0.15 * Math.sin(this.time * 2.2 + sx * 0.02);
            glow(ctx, sx, my - unit * 0.35, unit * 1.25, unit * 0.95, sp.color, 0.42 * pulse * fa);
            glow(ctx, sx, my, unit * 1.15, unit * 0.34, sp.color, 0.32 * pulse * fa);
          } else if (sp.kind === 'lantern') {
            const cy = my - (sp.variant ? 2.42 : 2.2) * unit;
            const pulse = 0.85 + 0.15 * Math.sin(this.time * 2.6 + sx * 0.03);
            glow(ctx, sx, cy, unit * 0.95, unit * 0.95, sp.color, 0.55 * pulse * fa);
          } else if (sp.kind === 'arch') {
            glow(ctx, sx, my - 1.74 * unit, unit * 1.75, unit * 0.7, sp.color, 0.28 * fa);
          } else if (sp.kind === 'gantry') {
            glow(ctx, sx, my - 2.93 * unit, unit * 2.3, unit * 0.8, '#22d3ee', 0.26 * fa);
          } else if (sp.kind === 'sign') {
            glow(ctx, sx, my - 1.15 * unit, unit * 0.9, unit * 0.8, sp.color, 0.28 * fa);
          } else if (sp.kind === 'board') {
            glow(ctx, sx, my - 1.72 * unit, unit * 2.4, unit * 1.3, sp.color, 0.22 * fa);
          }
        }
        drawSprite(ctx, sp, sx, my, unit, segment.clip, fa);
      }

      for (const p of segment.pickups) {
        if (!p.active) continue;
        const pct = percentRemaining(p.z, SEGMENT_LENGTH);
        const px = interpolate(s1.x, s2.x, pct);
        const pw = interpolate(s1.w, s2.w, pct);
        const py = interpolate(s1.y, s2.y, pct);
        const xPos = px + p.offset * pw;
        if (xPos < -200 || xPos > W + 200) continue;
        const unit = pw;
        if (unit < 2 || unit > W * 0.32) continue;
        if (py > segment.clip + 6) continue;
        drawPickup(ctx, xPos, py, unit, this.time, segment.fog);
      }

      for (const car of segment.cars) {
        const pct = car.percent || 0;
        const cx = interpolate(s1.x, s2.x, pct);
        const cy = interpolate(s1.y, s2.y, pct);
        const cw = interpolate(s1.w, s2.w, pct);
        const xPos = cx + car.offset * cw;
        const carW = cw * (car.width || 0.36);
        if (xPos < -carW || xPos > W + carW || carW < 1.2) continue;
        if (cy > segment.clip + carW * 0.7) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, segment.fog));
        drawCar(ctx, xPos, cy, carW, car.color, {
          kind: car.kind,
          spoiler: car.kind === 'sport',
          wheelRot: car.z * 0.024,
        });
        ctx.restore();
      }
    }

    // ماشین بازیکن
    this.renderPlayer(ctx, W, H);

    // ذرات (جرقه، دود، حلقه انرژی)
    this.drawParticles(ctx);

    // خطوط سرعت: هنگام نیترو قوی، در سرعت بالا محو
    const lineStrength = this.boosting ? 1 : Math.max(0, sp - 0.55) * 0.7;
    if (lineStrength > 0.02) {
      ctx.save();
      ctx.strokeStyle = this.boosting ? '#bae6fd' : '#e9d5ff';
      ctx.lineCap = 'round';
      const cxp = W / 2;
      const cyp = H * 0.54;
      const count = this.boosting ? 40 : 18;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.35;
        const phase = (this.time * (1.5 + (i % 5) * 0.4) + i * 0.37) % 1;
        const r0 = Math.max(W, H) * (0.3 + phase * 0.45);
        const r1 = r0 + 50 + (i % 4) * 34;
        ctx.globalAlpha = (this.boosting ? 0.4 : 0.16) * lineStrength * (1 - phase);
        ctx.lineWidth = 1.5 + (i % 3);
        ctx.beginPath();
        ctx.moveTo(cxp + Math.cos(a) * r0, cyp + Math.sin(a) * r0 * 0.62);
        ctx.lineTo(cxp + Math.cos(a) * r1, cyp + Math.sin(a) * r1 * 0.62);
        ctx.stroke();
      }
      ctx.restore();
    }

    // پایان ترنسفورم دوربین
    ctx.restore();

    // ته‌رنگ آبی نیترو
    if (this.boosting) {
      ctx.save();
      const ng = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.2, W / 2, H * 0.55, H * 0.85);
      ng.addColorStop(0, 'rgba(56,189,248,0)');
      ng.addColorStop(1, 'rgba(56,189,248,0.24)');
      ctx.fillStyle = ng;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // وینیت
    if (this.vignette) {
      ctx.fillStyle = this.vignette;
      ctx.fillRect(0, 0, W, H);
    }

    // پیام‌های شناور
    if (this.messages.length) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let row = 0;
      for (const m of this.messages) {
        const k = m.t / m.life;
        const alpha = k < 0.12 ? k / 0.12 : 1 - Math.max(0, (k - 0.6) / 0.4);
        const y = H * 0.62 - k * 70 - row * 34;
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.font = `900 ${Math.round((m.size / 22) * Math.min(32, W * 0.032))}px Tahoma, "Segoe UI", sans-serif`;
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(5,2,20,0.85)';
        ctx.strokeText(m.text, W / 2, y);
        ctx.fillStyle = m.color;
        ctx.fillText(m.text, W / 2, y);
        row++;
      }
      ctx.restore();
    }

    // فلش قرمز آسیب
    if (this.invuln > 0.9) {
      ctx.fillStyle = `rgba(255,40,80,${(this.invuln - 0.9) * 2.2})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  renderPlayer(ctx, W, H) {
    // کمی کوچک‌تر و پایین‌تر تا جلوتر از دوربین دیده شود و دکور کنار جاده را نپوشاند
    const w = Math.min(W * 0.23, H * 0.46);
    const baseY = H * 0.952;
    const speedPct = Math.min(1, this.speed / MAX_SPEED);
    const steer = this.steerVisual;
    const cx = W / 2 + steer * W * 0.022 + (Math.random() - 0.5) * this.rumble * 7;
    const jy =
      (Math.random() - 0.5) * this.rumble * 8 +
      Math.cos(this.time * 31) * speedPct * 0.8;

    // هاله چراغ‌های عقب روی آسفالت + بازتاب نیترو
    glow(ctx, cx, baseY - 2, w * 1.1, w * 0.24, '#ff2d55', this.keys.down ? 0.62 : 0.32);
    if (this.boosting) {
      glow(ctx, cx, baseY + w * 0.1, w * 1.0, w * 0.34, '#38bdf8', 0.42);
      glow(ctx, cx, baseY - w * 0.05, w * 0.6, w * 0.16, '#a855f7', 0.3);
    }

    ctx.save();
    // پرش کوچک بدنه با گاز/ترمز و لرزش نیترو
    let lift = 0;
    if (this.keys.down && speedPct > 0.1) lift = Math.min(5, 3 * speedPct + 1.5);
    else if (this.boosting) lift = -2 + Math.sin(this.time * 26) * 1.1;
    ctx.translate(cx, baseY + jy + lift);
    ctx.rotate(steer * 0.042);
    // فشردگی بدنه هنگام ترمز
    ctx.scale(1, this.keys.down ? 1.03 : 1);

    if (this.invuln > 0) {
      ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(this.time * 34));
    }

    drawCar(ctx, 0, 0, w, PLAYER_COLORS, {
      kind: 'sport',
      hero: true,
      brake: this.keys.down,
      boost: this.boosting,
      t: this.time,
      wheelRot: this.position * 0.024,
    });
    ctx.restore();
  }
}
