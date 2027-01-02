import { triggerRatingHaptic } from '../platform/haptics.js';

const SLOTS = 2;
const LABELS = ['单词', '句子'];
const BAR_H = 60;
const PAD_X = 12; // Canvas 左右投影余量
const PAD_Y = 22; // Canvas 上下余量，容纳凸出底栏的 78px 大透镜与投影

/** 保留兼容导出：非 DOM 环境下安全降级。 */
export function ensureLiquidGlassFilter(doc = (typeof document === 'undefined' ? null : document)) {
  if (!doc?.body || typeof doc.createElementNS !== 'function') return false;
  return true;
}

/**
 * 纯函数弹簧阻尼推进步（保留原签名供既有测试与物理复用）。
 */
export function stepSpring({ value = 0, velocity = 0, target = 0, stiffness = 310, damping = 23 }, dt = 1 / 60) {
  const step = Math.min(0.05, Math.max(0.001, Number(dt) || 1 / 60));
  const force = (target - value) * stiffness;
  const nextVel = (velocity + force * step) * Math.max(0, 1 - damping * step);
  const nextVal = value + nextVel * step;
  const settled = Math.abs(target - nextVal) < 0.0008 && Math.abs(nextVel) < 0.002;
  return {
    value: settled ? target : nextVal,
    velocity: settled ? 0 : nextVel,
    settled,
  };
}

/**
 * 1:1 复刻酷安 `dock-gl.js` 的 2 栏液态玻璃物理仿真引擎：
 * - 按住底栏：内嵌小胶囊经弹簧（ka=420, ζ=0.62）膨胀凸出底栏上下（60px -> 78px）
 * - 拖动跟手：水平 1:1 零延迟跟手，高速滑动沿运动方向果冻拉长（最高 +32%），高度微扁
 * - 松手吸附：保留 60% 手指甩动速度，由欠阻尼弹簧（stiff=260, damp=0.55）过冲回弹吸附到最近一栏
 * - 单击切换：短暂弹出透镜并带过冲滑过，单击与拖动均具酷安级液态质感
 */
export const COOLAPK_DOCK_DEF = Object.freeze({
  barH: BAR_H,
  selH: 48,
  lensH: 78,
  mag: 1.28,
  refr: 9,
  disp: 1.6,
  stiff: 260,
  damp: 0.55,
  lensStiff: 420,
  lensDamp: 0.62,
  stretch: 0.00042,
});

export class CoolApkDockSim {
  constructor(barW, initialIdx = 0, opts = {}) {
    this.P = { ...COOLAPK_DOCK_DEF, ...opts };
    this.barW = Math.max(160, Number(barW) || 320);
    const idx = initialIdx === 1 ? 1 : 0;
    this.S = {
      idx,
      x: this.slotX(idx),
      v: 0,
      amt: 0,
      amtV: 0,
      down: false,
      externalScrub: false,
      fx: this.slotX(idx),
      vel: 0,
      tapPulse: 0,
      sw: idx === 0 ? [1, 0] : [0, 1],
    };
  }

  getProgress() {
    const span = this.slotX(1) - this.slotX(0);
    return span > 0 ? (this.S.x - this.slotX(0)) / span : this.S.idx;
  }

  startExternalScrub() {
    this.S.externalScrub = true;
    this.S.down = true;
    this.S.tapPulse = 0;
    this.S.fx = this.S.x;
    this.S.vel = 0;
  }

  setExternalProgress(progress) {
    const clamped = Math.max(-0.14, Math.min(1.14, Number(progress) || 0));
    const x0 = this.slotX(0);
    const span = this.slotX(1) - x0;
    this.S.fx = x0 + clamped * span;
  }

  endExternalScrub(targetIdx, progressVelocity = 0) {
    this.S.externalScrub = false;
    this.S.down = false;
    const next = targetIdx === 1 ? 1 : 0;
    this.S.idx = next;
    const span = this.slotX(1) - this.slotX(0);
    const maxV = span * 6;
    const rawV = (Number(progressVelocity) || 0) * span * 0.45;
    this.S.v = Math.max(-maxV, Math.min(maxV, rawV));
    return next;
  }

  get slotW() {
    return this.barW / SLOTS;
  }

  get selW() {
    return Math.min(this.slotW - 14, 176);
  }

  get lensW() {
    return Math.min(this.slotW + 18, 212);
  }

  slotX(i) {
    return this.slotW * (i + 0.5);
  }

  setWidth(barW) {
    const nextW = Math.max(160, Number(barW) || 320);
    if (Math.abs(nextW - this.barW) < 0.5) return;
    const ratio = this.barW > 0 ? this.S.x / this.barW : 0.5;
    this.barW = nextW;
    if (!this.S.down) {
      this.S.x = this.slotX(this.S.idx);
      this.S.v = 0;
    } else {
      this.S.x = ratio * nextW;
    }
    this.S.fx = this.S.x;
  }

  nearest(x) {
    return Math.abs(this.slotX(1) - x) < Math.abs(this.slotX(0) - x) ? 1 : 0;
  }

  press(localX) {
    this.S.externalScrub = false;
    this.S.down = true;
    this.S.tapPulse = 0;
    this.S.fx = localX;
    this.S.vel = 0;
  }

  move(localX) {
    if (this.S.down) this.S.fx = localX;
  }

  release() {
    if (!this.S.down) return this.S.idx;
    this.S.externalScrub = false;
    this.S.down = false;
    const projected = this.S.x + this.S.vel * 0.065;
    this.S.idx = this.nearest(projected);
    this.S.v = this.S.vel * 0.6;
    return this.S.idx;
  }

  select(i, { animate = true } = {}) {
    const next = i === 1 ? 1 : 0;
    const changed = next !== this.S.idx;
    this.S.idx = next;
    this.S.externalScrub = false;
    if (!animate) {
      this.S.x = this.slotX(next);
      this.S.v = 0;
      this.S.amt = 0;
      this.S.amtV = 0;
      this.S.tapPulse = 0;
      this.S.vel = 0;
      this.S.sw = next === 0 ? [1, 0] : [0, 1];
      return changed;
    }
    if (changed) {
      this.S.tapPulse = 0.28;
    }
    return changed;
  }

  step(dt) {
    const clampedDt = Math.min(0.05, Math.max(0.001, Number(dt) || 1 / 60));
    const { P, S } = this;
    const x0 = this.slotX(0);
    const x1 = this.slotX(1);
    const span = x1 - x0;
    const lo = S.externalScrub ? x0 - span * 0.14 : Math.min(this.barW * 0.5, this.lensW * 0.36);
    const hi = S.externalScrub ? x1 + span * 0.14 : Math.max(lo, this.barW - lo);
    const tx = this.slotX(S.idx);

    if (S.tapPulse > 0) {
      S.tapPulse = Math.max(0, S.tapPulse - clampedDt);
    }

    if (S.down && !S.externalScrub) {
      const nx = Math.max(lo, Math.min(hi, S.fx));
      const kf = 1444;
      const cf = 2 * Math.sqrt(kf);
      const substeps = Math.max(1, Math.ceil(clampedDt / (1 / 240)));
      const h = clampedDt / substeps;
      for (let i = 0; i < substeps; i += 1) {
        S.v += (-kf * (S.x - nx) - cf * S.v) * h;
        S.x += S.v * h;
      }
      S.vel += (S.v - S.vel) * Math.min(1, clampedDt * 20);
    } else if (S.down) {
      const nx = Math.max(lo, Math.min(hi, S.fx));
      const v = (nx - S.x) / Math.max(clampedDt, 1e-3);
      S.vel += (v - S.vel) * Math.min(1, clampedDt * 18);
      S.x = nx;
      S.v = 0;
    } else {
      const k = P.stiff;
      const c = 2 * P.damp * Math.sqrt(k);
      const substeps = Math.max(1, Math.ceil(clampedDt / (1 / 240)));
      const h = clampedDt / substeps;
      for (let i = 0; i < substeps; i += 1) {
        S.v += (-k * (S.x - tx) - c * S.v) * h;
        S.x += S.v * h;
      }
      S.vel *= Math.exp(-clampedDt * 12);
    }

    // 透镜弹出 / 缩回弹簧
    const ta = S.down || S.tapPulse > 0 ? 1 : 0;
    const ka = P.lensStiff;
    const ca = 2 * P.lensDamp * Math.sqrt(ka);
    const substepsA = Math.max(1, Math.ceil(clampedDt / (1 / 240)));
    const hA = clampedDt / substepsA;
    for (let i = 0; i < substepsA; i += 1) {
      S.amtV += (-ka * (S.amt - ta) - ca * S.amtV) * hA;
      S.amt += S.amtV * hA;
    }

    // 双态图标与文字颜色过渡
    const hoverIdx = S.down ? this.nearest(S.x) : S.idx;
    for (let i = 0; i < SLOTS; i += 1) {
      const targetW = i === hoverIdx ? 1 : 0;
      S.sw[i] += (targetW - S.sw[i]) * Math.min(1, clampedDt * 13);
    }
  }

  isSettled() {
    const { S } = this;
    if (S.down || S.tapPulse > 0) return false;
    const tx = this.slotX(S.idx);
    const posDone = Math.abs(S.x - tx) < 0.15 && Math.abs(S.v) < 0.5;
    const amtDone = Math.abs(S.amt) < 0.004 && Math.abs(S.amtV) < 0.01;
    const swDone = (
      Math.abs(S.sw[0] - (S.idx === 0 ? 1 : 0)) < 0.01
      && Math.abs(S.sw[1] - (S.idx === 1 ? 1 : 0)) < 0.01
    );
    return posDone && amtDone && swDone;
  }

  view() {
    const { P, S } = this;
    const a = Math.max(0, Math.min(1.2, S.amt));
    const clampedA = Math.min(1, a);
    const moveSpeed = S.down ? Math.abs(S.vel) : Math.abs(S.v);
    const stretchAmt = Math.min(0.32, moveSpeed * P.stretch) * Math.min(1, a * 1.4);
    const lw = (this.selW + (this.lensW - this.selW) * a) * (1 + stretchAmt);
    const lh = (P.selH + (P.lensH - P.selH) * a) * (1 - stretchAmt * 0.42);
    return {
      idx: S.idx,
      selX: S.x,
      selW: this.selW,
      selH: P.selH,
      selA: Math.max(0, 1 - clampedA * 1.5),
      lensX: S.x,
      lensW: lw,
      lensH: lh,
      lensA: clampedA,
      mag: P.mag,
      refr: P.refr,
      disp: P.disp,
      sw: S.sw.slice(),
      progress: this.getProgress(),
      down: S.down,
      externalScrub: S.externalScrub,
    };
  }
}

/* ───────── 颜色解析（实时适配 6 套主题） ───────── */

function parseCssColor(str, fallback = [0.11, 0.72, 0.42]) {
  if (!str) return fallback;
  const s = String(str).trim();
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const raw = hex[1].length === 3
      ? hex[1].split('').map((c) => c + c).join('')
      : hex[1];
    return [
      parseInt(raw.slice(0, 2), 16) / 255,
      parseInt(raw.slice(2, 4), 16) / 255,
      parseInt(raw.slice(4, 6), 16) / 255,
    ];
  }
  const rgb = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgb) {
    return [
      Math.max(0, Math.min(1, Number(rgb[1]) / 255)),
      Math.max(0, Math.min(1, Number(rgb[2]) / 255)),
      Math.max(0, Math.min(1, Number(rgb[3]) / 255)),
    ];
  }
  return fallback;
}

function readDockPalette() {
  const docEl = typeof document !== 'undefined' ? document.documentElement : null;
  const cs = docEl && typeof getComputedStyle === 'function' ? getComputedStyle(docEl) : null;
  const light = docEl?.getAttribute('data-theme') === 'light';
  const preset = docEl?.getAttribute('data-theme-preset') || '';
  const isGlass = docEl?.getAttribute('data-glass') === '1';

  const primaryStr = cs?.getPropertyValue('--primary').trim() || (light ? '#2563eb' : '#22c55e');
  const normalStr = light
    ? (preset === 'claude-light' ? '#6B5D52' : '#55555C')
    : (preset === 'claude-dark' ? '#C4B8AB' : '#D0D3DB');

  const tintRgb = light
    ? (preset === 'claude-light' ? [0.98, 0.96, 0.93] : [0.97, 0.98, 1.0])
    : (preset === 'claude-dark' ? [0.16, 0.14, 0.12] : [0.09, 0.10, 0.13]);

  const selRgb = light
    ? (preset === 'claude-light' ? [0.89, 0.85, 0.80] : [0.86, 0.88, 0.92])
    : (preset === 'claude-dark' ? [0.28, 0.25, 0.22] : [0.27, 0.29, 0.34]);

  return {
    light: light ? 1 : 0,
    isGlass,
    primaryStr,
    normalStr,
    primaryRgb: parseCssColor(primaryStr, [0.12, 0.72, 0.42]),
    tintRgb,
    selRgb,
    barAlpha: isGlass ? (light ? 0.18 : 0.24) : (light ? 0.28 : 0.32),
    selAlpha: light ? 0.56 : 0.62,
  };
}

/* ───────── 高清双态矢量图标 + 文字纹理（唯一一套文字，零飘字） ───────── */

function roundRectPath(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawVectorIcon(c, idx, cx, cy, color, filled) {
  c.save();
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 2;
  c.lineJoin = 'round';
  c.lineCap = 'round';

  if (idx === 0) {
    // 单词：书本矢量图标（未选中空心细线，选中实心挖空书脊）
    roundRectPath(c, cx - 8.5, cy - 10, 17, 20, 3);
    if (filled) {
      c.fill();
      c.globalCompositeOperation = 'destination-out';
      c.beginPath();
      c.moveTo(cx - 3.5, cy - 10);
      c.lineTo(cx - 3.5, cy + 10);
      c.lineWidth = 1.8;
      c.stroke();
      c.beginPath();
      c.moveTo(cx + 0.2, cy - 4);
      c.lineTo(cx + 5.2, cy - 4);
      c.moveTo(cx + 0.2, cy + 0.5);
      c.lineTo(cx + 5.2, cy + 0.5);
      c.lineWidth = 1.8;
      c.stroke();
    } else {
      c.stroke();
      c.beginPath();
      c.moveTo(cx - 3.5, cy - 10);
      c.lineTo(cx - 3.5, cy + 10);
      c.moveTo(cx + 0.2, cy - 3.5);
      c.lineTo(cx + 5, cy - 3.5);
      c.moveTo(cx + 0.2, cy + 1);
      c.lineTo(cx + 5, cy + 1);
      c.lineWidth = 1.6;
      c.stroke();
    }
  } else {
    // 句子：圆角对话气泡矢量图标（未选中空心细线，选中实心挖空文本线）
    c.beginPath();
    c.moveTo(cx - 7.5, cy - 9);
    c.lineTo(cx + 7.5, cy - 9);
    c.quadraticCurveTo(cx + 10.5, cy - 9, cx + 10.5, cy - 6);
    c.lineTo(cx + 10.5, cy + 3);
    c.quadraticCurveTo(cx + 10.5, cy + 6, cx + 7.5, cy + 6);
    c.lineTo(cx + 0.5, cy + 6);
    c.lineTo(cx - 4.5, cy + 10.5);
    c.lineTo(cx - 4.5, cy + 6);
    c.lineTo(cx - 7.5, cy + 6);
    c.quadraticCurveTo(cx - 10.5, cy + 6, cx - 10.5, cy + 3);
    c.lineTo(cx - 10.5, cy - 6);
    c.quadraticCurveTo(cx - 10.5, cy - 9, cx - 7.5, cy - 9);
    c.closePath();
    if (filled) {
      c.fill();
      c.globalCompositeOperation = 'destination-out';
      c.beginPath();
      c.moveTo(cx - 5.2, cy - 3);
      c.lineTo(cx + 5.2, cy - 3);
      c.moveTo(cx - 5.2, cy + 1.2);
      c.lineTo(cx + 2.6, cy + 1.2);
      c.lineWidth = 1.8;
      c.stroke();
    } else {
      c.stroke();
      c.beginPath();
      c.moveTo(cx - 5, cy - 3);
      c.lineTo(cx + 5, cy - 3);
      c.moveTo(cx - 5, cy + 1.2);
      c.lineTo(cx + 2.2, cy + 1.2);
      c.lineWidth = 1.6;
      c.stroke();
    }
  }
  c.restore();
}

function makeIconAtlas(slotW, rowH, dpr, palette) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(2, Math.round(slotW * SLOTS * dpr));
  cv.height = Math.max(2, Math.round(rowH * 2 * dpr));
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  const font = "'PingFang SC','HarmonyOS Sans SC','MiSans','Microsoft YaHei',system-ui,sans-serif";

  for (let row = 0; row < 2; row += 1) {
    const active = row === 1;
    const color = active ? palette.primaryStr : palette.normalStr;
    for (let i = 0; i < SLOTS; i += 1) {
      const cx = slotW * (i + 0.5);
      const cy = row * rowH + rowH * 0.5;
      // 图标 + 文字横向精致居中排布（适应通宽 2 栏底栏）
      drawVectorIcon(c, i, cx - 22, cy, color, active);
      c.fillStyle = color;
      c.font = `${active ? 700 : 600} 14.5px ${font}`;
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillText(LABELS[i], cx - 4, cy + 0.5);
    }
  }
  return cv;
}

/* ───────── 酷安 WebGL 片元着色器（透明紧凑版，直接移植放大 / 折射 / 彩边） ───────── */

const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS = `precision highp float;
uniform sampler2D uIcon;
uniform vec2 uView;      // Canvas CSS 宽高（含上下凸出余量）
uniform float uDpr;
uniform vec4 uBar;       // 底栏：中心 x y，宽 高
uniform vec4 uBarP;      // 圆角，底色透明度，边缘高光强度，明暗
uniform vec3 uTint, uSelC;
uniform vec4 uSel;       // 内嵌选中胶囊：中心 x，宽，高，透明度
uniform vec4 uLens;      // 凸出大透镜：中心 x y，宽 高
uniform vec4 uLensP;     // 弹出程度 A，放大倍数，边缘折射，彩边强度
uniform vec4 uIconR;     // 图标条：左边 x，每格宽，顶部 y，行高
uniform vec2 uSelW;      // 左右两栏选中权重

float sdPill(vec2 p, vec2 hs, float r) {
  vec2 q = abs(p) - hs + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}

float barD(vec2 p) {
  vec2 h = uBar.zw * .5;
  return sdPill(p - uBar.xy, h, min(uBarP.x, h.y));
}

float lensD(vec2 p) {
  vec2 h = uLens.zw * .5;
  return sdPill(p - uLens.xy, h, min(h.x, h.y));
}

// 底层合成：透明底栏玻璃壳 + 静态选中胶囊 + 双态高清矢量图标文字（返回 premultiplied RGBA）
vec4 baseLayer(vec2 p) {
  vec4 outCol = vec4(0.);
  float d = barD(p);
  if (d < 1.5) {
    float mask = clamp(.5 - d, 0., 1.);
    vec2 e = vec2(.5, 0.);
    vec2 n = normalize(vec2(barD(p + e.xy) - barD(p - e.xy), barD(p + e.yx) - barD(p - e.yx)) + 1e-6);

    // 极轻底栏玻璃染色（底层真实页面通过 CSS backdrop-filter 模糊透出）
    vec3 rgb = uTint;
    float a = uBarP.y;

    // 选中项后垫的小胶囊
    float sd = sdPill(p - vec2(uSel.x, uBar.y), uSel.yz * .5, uSel.z * .5);
    float sm = uSel.w * (1. - smoothstep(-.8, .8, sd));
    rgb = mix(rgb, uSelC, sm);
    a = max(a, sm * .78);

    // 边缘镜面高光环（左上主光 + 右下微光）
    float rim = 1. - smoothstep(0., 1.6, -d);
    float lt = clamp(dot(n, normalize(vec2(-.45, -1.))), 0., 1.);
    float rb = clamp(dot(n, normalize(vec2(.45, 1.))), 0., 1.);
    float rimAmt = rim * uBarP.z * (.24 + .58 * lt + .28 * rb);
    rgb = mix(rgb, vec3(1.), rimAmt);
    a = max(a, rimAmt * .82);

    // 双态矢量图标与文字（唯一一套文字，绝无双影飘字）
    vec2 ip = vec2((p.x - uIconR.x) / (uIconR.y * 2.), (p.y - uIconR.z) / uIconR.w);
    if (ip.x > 0. && ip.x < 1. && ip.y > 0. && ip.y < 1.) {
      float w = ip.x < .5 ? uSelW.x : uSelW.y;
      vec4 a0 = texture2D(uIcon, vec2(ip.x, ip.y * .5));
      vec4 a1 = texture2D(uIcon, vec2(ip.x, .5 + ip.y * .5));
      vec4 ic = mix(a0, a1, w);
      float outA = ic.a + a * (1. - ic.a);
      rgb = outA > 1e-4 ? (ic.rgb * ic.a + rgb * a * (1. - ic.a)) / outA : rgb;
      a = outA;
    }

    outCol = vec4(rgb * a, a) * mask;
  }
  return outCol;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uView.y * uDpr - gl_FragCoord.y) / uDpr;
  vec4 col = baseLayer(p);
  float A = uLensP.x;

  if (A > .001) {
    vec2 h = uLens.zw * .5;
    float r = min(h.x, h.y);
    float ds = sdPill(p - uLens.xy - vec2(0., 6.), h, r);
    float shMask = (1. - smoothstep(-5., 16., ds)) * .28 * A;
    // 透镜下方柔和投影（仅加深透明区/底栏区）
    col = col + vec4(0., 0., 0., shMask) * (1. - col.a);

    float d = lensD(p);
    if (d < 1.5) {
      vec2 e = vec2(.5, 0.);
      vec2 n = normalize(vec2(lensD(p + e.xy) - lensD(p - e.xy), lensD(p + e.yx) - lensD(p - e.yx)) + 1e-6);
      float t = clamp(-d / (r * .42), 0., 1.);
      float k = pow(1. - t, 2.5);

      // ① 放大：往透镜中心收着取色（1.28x）
      vec2 q = uLens.xy + (p - uLens.xy) / mix(1., uLensP.y, A);
      // ② 折射：越靠边，往里偏得越多（9px）
      vec2 off = -n * k * uLensP.z * A;
      // ③ 彩边：红绿蓝三个通道偏移量错开（1.6px 棱镜色散）
      vec2 ca = -n * k * uLensP.w * A;

      vec4 sR = baseLayer(q + off + ca);
      vec4 sG = baseLayer(q + off);
      vec4 sB = baseLayer(q + off - ca);
      vec4 refr = vec4(sR.r, sG.g, sB.b, max(max(sR.a, sG.a), sB.a));

      // 玻璃晶透底色与柔和棱镜边缘色散光泽
      float glassAlpha = mix(.14, uBarP.w > .5 ? .24 : .22, k) * A;
      vec3 glassBase = uBarP.w > .5 ? vec3(1., 1., 1.) : vec3(.86, .92, 1.);
      vec3 fringe = vec3(
        clamp(dot(n, normalize(vec2(-1., -.4))), 0., 1.),
        .25,
        clamp(dot(n, normalize(vec2(1., .4))), 0., 1.)
      ) * k * .32 * A;

      vec3 lensRgb = refr.rgb + (glassBase * glassAlpha + fringe) * (1. - refr.a);
      float lensA = clamp(refr.a + glassAlpha * (1. - refr.a) + length(fringe) * .25, 0., 1.);

      // 左上主高光 + 右下反光 + 浅色主题暗边细描边
      float rim = 1. - smoothstep(0., 1.8, -d);
      float lt = clamp(dot(n, normalize(vec2(-.5, -1.))), 0., 1.);
      float rb = clamp(dot(n, normalize(vec2(.5, 1.))), 0., 1.);
      float spec = rim * A * (.28 + .65 * lt + .4 * rb);
      lensRgb = lensRgb * (1. - spec) + vec3(1.) * spec;
      lensA = max(lensA, spec);

      float edgeDark = uBarP.w * A * .22 * (1. - smoothstep(0., 2.2, -d)) * (1. - lt);
      lensRgb = lensRgb * (1. - edgeDark) + vec3(.22) * edgeDark;
      lensA = max(lensA, edgeDark);

      float blend = clamp(.5 - d, 0., 1.) * smoothstep(0., .28, A);
      col = mix(col, vec4(lensRgb, lensA), blend);
    }
  }

  gl_FragColor = col;
}`;

class CoolApkDockGL {
  constructor(canvas, barW) {
    this.canvas = canvas;
    this.barW = Math.max(160, barW);
    this.viewW = this.barW + PAD_X * 2;
    this.viewH = BAR_H + PAD_Y * 2;
    this.dpr = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));

    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;
    this.disposed = false;
    this.contextLost = false;
    this._onContextLost = (e) => {
      e.preventDefault();
      this.contextLost = true;
    };
    canvas.addEventListener?.('webglcontextlost', this._onContextLost);

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const msg = gl.getShaderInfoLog(s) || 'shader compile error';
        gl.deleteShader(s);
        throw new Error(msg);
      }
      return s;
    };

    const vs = compile(gl.VERTEX_SHADER, VS);
    const fs = compile(gl.FRAGMENT_SHADER, FS);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'program link error');
    }
    this.prog = prog;
    this.vs = vs;
    this.fs = fs;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    this.buf = buf;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const locA = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(locA);
    gl.vertexAttribPointer(locA, 2, gl.FLOAT, false, 0, 0);

    const names = ['uIcon', 'uView', 'uDpr', 'uBar', 'uBarP', 'uTint', 'uSelC', 'uSel', 'uLens', 'uLensP', 'uIconR', 'uSelW'];
    this.U = {};
    names.forEach((n) => {
      this.U[n] = gl.getUniformLocation(prog, n);
    });

    this.texIcon = null;
    this.palette = readDockPalette();
    this.syncSize(this.barW, true);
  }

  syncSize(barW, forceTexture = false) {
    if (this.disposed || this.contextLost || !this.gl || this.gl.isContextLost?.()) return;
    const nextW = Math.max(160, Number(barW) || 320);
    const sizeChanged = Math.abs(nextW - this.barW) >= 0.5;
    this.barW = nextW;
    this.viewW = nextW + PAD_X * 2;
    this.viewH = BAR_H + PAD_Y * 2;
    this.dpr = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));

    const pw = Math.round(this.viewW * this.dpr);
    const ph = Math.round(this.viewH * this.dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }

    if (sizeChanged || forceTexture || !this.texIcon) {
      this.rebuildIcons();
    }
  }

  rebuildIcons() {
    if (this.disposed || this.contextLost || !this.gl || this.gl.isContextLost?.()) return;
    const { gl } = this;
    this.palette = readDockPalette();
    const atlas = makeIconAtlas(this.barW / SLOTS, BAR_H, this.dpr, this.palette);
    if (this.texIcon) gl.deleteTexture(this.texIcon);
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    this.texIcon = tex;
  }

  render(v) {
    if (this.disposed || this.contextLost || !this.gl || this.gl.isContextLost?.()) return;
    const { gl, U, palette } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texIcon);
    gl.uniform1i(U.uIcon, 0);
    gl.uniform2f(U.uView, this.viewW, this.viewH);
    gl.uniform1f(U.uDpr, this.dpr);

    const barCx = PAD_X + this.barW * 0.5;
    const barCy = PAD_Y + BAR_H * 0.5;
    gl.uniform4f(U.uBar, barCx, barCy, this.barW, BAR_H);
    gl.uniform4f(U.uBarP, BAR_H * 0.5, palette.barAlpha, palette.light ? 0.65 : 0.45, palette.light);
    gl.uniform3f(U.uTint, palette.tintRgb[0], palette.tintRgb[1], palette.tintRgb[2]);
    gl.uniform3f(U.uSelC, palette.selRgb[0], palette.selRgb[1], palette.selRgb[2]);

    gl.uniform4f(U.uSel, PAD_X + v.selX, v.selW, v.selH, v.selA * palette.selAlpha);
    gl.uniform4f(U.uLens, PAD_X + v.lensX, barCy, v.lensW, v.lensH);
    gl.uniform4f(U.uLensP, v.lensA, v.mag, v.refr, v.disp);
    gl.uniform4f(U.uIconR, PAD_X, this.barW / SLOTS, PAD_Y, BAR_H);
    gl.uniform2f(U.uSelW, v.sw[0], v.sw[1]);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    const { gl, canvas } = this;
    try {
      if (canvas) {
        if (this._onContextLost) canvas.removeEventListener?.('webglcontextlost', this._onContextLost);
        canvas.style.visibility = 'hidden';
      }
      if (gl && !gl.isContextLost?.()) {
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        gl.useProgram(null);
        if (this.texIcon) gl.deleteTexture(this.texIcon);
        if (this.buf) gl.deleteBuffer(this.buf);
        if (this.vs) gl.deleteShader(this.vs);
        if (this.fs) gl.deleteShader(this.fs);
        if (this.prog) gl.deleteProgram(this.prog);
        gl.getExtension?.('WEBGL_lose_context')?.loseContext?.();
      }
    } catch {
      // 忽略 WebGL 上下文销毁时的驱动异常
    }
    try {
      if (canvas) {
        canvas.width = 1;
        canvas.height = 1;
      }
    } catch {
      // 忽略
    }
    this._onContextLost = null;
    this.texIcon = null;
    this.buf = null;
    this.vs = null;
    this.fs = null;
    this.prog = null;
    this.gl = null;
  }
}

/**
 * 挂载底部酷安液态玻璃「单词 ↔ 句子」导航栏：
 * - 左右仅留 16px 几乎通宽悬浮胶囊（CSS backdrop-filter 真实毛玻璃透出首页内容）
 * - 顶层紧凑型 WebGL 透明画布一次性渲染底栏高光 + 静态胶囊 + 双态矢量图标 + 凸出大液态透镜（放大 / 折射 / 彩边）
 * - 无 WebGL 环境自动无缝降级到同套物理驱动的 CSS 液态玻璃滑块
 * - 静止后自动休眠 rAF（待机 0 GPU 占用），主题切换自动重绘
 */
export function mountLiquidTabBar(navEl, { kind = 'word', onSwitch, onProgress } = {}) {
  if (!navEl) return null;
  const buttons = Array.from(navEl.querySelectorAll('[data-home-kind]'));
  const canvasEl = navEl.querySelector('[data-dock-canvas]');
  const backdropEl = navEl.querySelector('[data-lens-backdrop]');
  const thumbEl = navEl.querySelector('[data-tab-thumb]');
  if (buttons.length < 2) return null;

  let disposed = false;
  let rafId = 0;
  let lastFrameAt = 0;
  let activeKind = kind === 'sentence' ? 'sentence' : 'word';
  let dragging = false;
  let dragEngaged = false;
  let pressedOnActive = false;
  let longPressed = false;
  let longPressTimer = 0;
  let moved = false;
  let startX = 0;
  let pressStartLocalX = 0;
  let pressAnchorGlassX = 0;
  let downBtn = null;
  let pointerId = null;

  const clearLongPress = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = 0;
    }
  };

  const getBarW = () => Math.max(160, navEl.clientWidth || (typeof window !== 'undefined' ? Math.min(448, window.innerWidth - 32) : 320));
  const sim = new CoolApkDockSim(getBarW(), activeKind === 'sentence' ? 1 : 0);

  let glRenderer = null;
  if (canvasEl && typeof canvasEl.getContext === 'function') {
    try {
      glRenderer = new CoolApkDockGL(canvasEl, sim.barW);
      navEl.classList.add('is-gl-active');
    } catch {
      glRenderer = null;
      navEl.classList.remove('is-gl-active');
    }
  }

  const setActiveClasses = (nextKind) => {
    const isSentence = nextKind === 'sentence';
    navEl.dataset.activeKind = nextKind;
    buttons.forEach((b) => {
      const active = (b.dataset.homeKind === 'sentence') === isSentence;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  };

  const applyFrame = () => {
    const v = sim.view();
    // 同步凸出底栏外部的极轻透明毛玻璃背板
    if (backdropEl) {
      backdropEl.style.width = `${v.lensW.toFixed(1)}px`;
      backdropEl.style.height = `${v.lensH.toFixed(1)}px`;
      backdropEl.style.opacity = `${Math.min(1, v.lensA * 1.1).toFixed(3)}`;
      backdropEl.style.transform = `translate3d(${(v.lensX - v.lensW * 0.5).toFixed(2)}px, -50%, 0)`;
    }

    if (glRenderer) {
      glRenderer.render(v);
    } else if (thumbEl) {
      // CSS 降级路径（无 WebGL 时同样具备凸出透镜 + 果冻拉长 + 过冲回弹）
      const w = v.lensA > 0.04 ? v.lensW : v.selW;
      const h = v.lensA > 0.04 ? v.lensH : v.selH;
      thumbEl.style.width = `${w.toFixed(1)}px`;
      thumbEl.style.height = `${h.toFixed(1)}px`;
      thumbEl.style.transform = `translate3d(${(v.lensX - w * 0.5).toFixed(2)}px, -50%, 0)`;
      navEl.classList.toggle('is-lens-open', v.lensA > 0.08);
    }

    onProgress?.(v.progress, v);
  };

  const ensureLoop = () => {
    if (disposed || rafId) return;
    if (typeof requestAnimationFrame !== 'function') {
      sim.step(0.016);
      applyFrame();
      return;
    }
    lastFrameAt = performance.now();
    const tick = (nowMs) => {
      rafId = 0;
      if (disposed) return;
      const dt = Math.min(0.04, Math.max(0.004, (nowMs - lastFrameAt) / 1000));
      lastFrameAt = nowMs;
      sim.step(dt);
      applyFrame();
      if (!sim.isSettled()) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
  };

  const getLocalX = (clientX) => {
    const rect = navEl.getBoundingClientRect();
    return clientX - rect.left;
  };

  const onPointerDown = (e) => {
    if (disposed || (e.button !== undefined && e.button !== 0)) return;
    downBtn = e.target.closest?.('[data-home-kind]') || null;
    clearLongPress();
    dragging = true;
    dragEngaged = false;
    pressedOnActive = false;
    longPressed = false;
    moved = false;
    pointerId = e.pointerId;
    startX = e.clientX;
    sim.setWidth(getBarW());
    glRenderer?.syncSize(sim.barW);
    const localX = getLocalX(e.clientX);
    pressStartLocalX = localX;
    pressAnchorGlassX = sim.S.x;
    const activeIdx = activeKind === 'sentence' ? 1 : 0;
    // 按在当前已选中栏上：原地弹出透镜，后续按手指相对位移平滑跟手（不会误跳到另一侧）
    if (sim.nearest(localX) === activeIdx) {
      dragEngaged = true;
      pressedOnActive = true;
      sim.press(sim.S.x);
      navEl.classList.add('is-pressed');
      ensureLoop();
    } else {
      // 按在另一侧：短按走平滑单击切换，长按超过 150ms 则平滑追随滑动过去（零瞬移）
      longPressTimer = setTimeout(() => {
        longPressTimer = 0;
        if (disposed || !dragging || moved) return;
        longPressed = true;
        dragEngaged = true;
        sim.press(pressStartLocalX);
        navEl.classList.add('is-pressed');
        ensureLoop();
      }, 150);
    }
    try {
      navEl.setPointerCapture?.(e.pointerId);
    } catch {
      // 忽略
    }
  };

  const onPointerMove = (e) => {
    if (!dragging || disposed) return;
    if (pointerId != null && e.pointerId !== pointerId) return;
    const localX = getLocalX(e.clientX);
    if (Math.abs(e.clientX - startX) > 6) {
      moved = true;
      clearLongPress();
    }
    if (moved) {
      if (!dragEngaged) {
        dragEngaged = true;
        sim.press(localX);
        navEl.classList.add('is-pressed');
      } else if (pressedOnActive) {
        sim.move(pressAnchorGlassX + (localX - pressStartLocalX));
      } else {
        sim.move(localX);
      }
      ensureLoop();
    }
  };

  const finishDrag = (cancelled = false) => {
    if (!dragging) return;
    clearLongPress();
    dragging = false;
    const wasEngaged = dragEngaged;
    const wasLongPressed = longPressed;
    dragEngaged = false;
    pressedOnActive = false;
    longPressed = false;
    pointerId = null;
    navEl.classList.remove('is-pressed');

    if (cancelled) {
      sim.S.down = false;
      sim.S.externalScrub = false;
      sim.select(activeKind === 'sentence' ? 1 : 0, { animate: true });
      ensureLoop();
      return;
    }

    const activeIdx = activeKind === 'sentence' ? 1 : 0;
    let targetIdx;
    if ((moved || wasLongPressed) && wasEngaged) {
      targetIdx = sim.release();
    } else {
      sim.S.down = false;
      sim.S.externalScrub = false;
      if (downBtn) {
        targetIdx = downBtn.dataset.homeKind === 'sentence' ? 1 : 0;
      } else {
        targetIdx = activeIdx;
      }
      sim.select(targetIdx, { animate: targetIdx !== activeIdx });
    }

    const nextKind = targetIdx === 1 ? 'sentence' : 'word';
    const changed = nextKind !== activeKind;
    activeKind = nextKind;
    if (changed) {
      setActiveClasses(nextKind);
      triggerRatingHaptic('fuzzy').catch(() => {});
      onSwitch?.(nextKind);
    }
    ensureLoop();
  };

  const onPointerUp = (e) => {
    if (pointerId != null && e.pointerId !== pointerId) return;
    finishDrag(false);
  };
  const onPointerCancel = (e) => {
    if (pointerId != null && e.pointerId !== pointerId) return;
    finishDrag(true);
  };

  const onResize = () => {
    if (disposed) return;
    const w = getBarW();
    sim.setWidth(w);
    glRenderer?.syncSize(w);
    applyFrame();
  };

  let themeObserver = null;
  if (typeof MutationObserver === 'function' && typeof document !== 'undefined' && document.documentElement) {
    themeObserver = new MutationObserver(() => {
      if (disposed) return;
      glRenderer?.rebuildIcons();
      applyFrame();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-theme-preset', 'data-glass'],
    });
  }

  setActiveClasses(activeKind);
  applyFrame();

  navEl.addEventListener('pointerdown', onPointerDown);
  navEl.addEventListener('pointermove', onPointerMove);
  navEl.addEventListener('pointerup', onPointerUp);
  navEl.addEventListener('pointercancel', onPointerCancel);
  window.addEventListener('resize', onResize);

  return {
    getProgress() {
      return sim.getProgress();
    },
    beginExternalScrub() {
      if (disposed || dragging) return;
      sim.setWidth(getBarW());
      glRenderer?.syncSize(sim.barW);
      sim.startExternalScrub();
      navEl.classList.add('is-pressed');
      ensureLoop();
    },
    updateExternalScrub(progress) {
      if (disposed || dragging) return;
      sim.setExternalProgress(progress);
      ensureLoop();
    },
    commitExternalScrub(nextKind, progressVelocity = 0) {
      if (disposed || dragging) return;
      const normalized = nextKind === 'sentence' ? 'sentence' : 'word';
      const targetIdx = normalized === 'sentence' ? 1 : 0;
      const changed = normalized !== activeKind;
      activeKind = normalized;
      navEl.classList.remove('is-pressed');
      setActiveClasses(normalized);
      sim.endExternalScrub(targetIdx, progressVelocity);
      ensureLoop();
      return changed;
    },
    setKind(nextKind, { animate = true } = {}) {
      const normalized = nextKind === 'sentence' ? 'sentence' : 'word';
      const changed = normalized !== activeKind;
      activeKind = normalized;
      setActiveClasses(normalized);
      sim.select(normalized === 'sentence' ? 1 : 0, { animate: animate && changed });
      if (animate && changed) {
        ensureLoop();
      } else {
        applyFrame();
      }
    },
    destroy() {
      disposed = true;
      clearLongPress();
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      rafId = 0;
      themeObserver?.disconnect();
      themeObserver = null;
      navEl.classList.remove('is-pressed', 'is-gl-active', 'is-lens-open');
      navEl.removeEventListener('pointerdown', onPointerDown);
      navEl.removeEventListener('pointermove', onPointerMove);
      navEl.removeEventListener('pointerup', onPointerUp);
      navEl.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('resize', onResize);
      glRenderer?.destroy();
      glRenderer = null;
    },
  };
}
