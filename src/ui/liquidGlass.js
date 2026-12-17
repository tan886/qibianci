import { triggerRatingHaptic } from '../platform/haptics.js';

const SVG_ID = 'qibianci-lg-svg';
const FILTER_ID = 'qibianci-lg-lens';

function buildDisplacementDataUrl() {
  if (typeof document === 'undefined') return '';
  const w = 128;
  const h = 48;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const halfW = w * 0.5;
  const halfH = h * 0.5;
  const radius = halfH * 0.88;
  const bx = halfW - radius;
  const by = halfH - radius;
  const bevel = 11;

  for (let y = 0; y < h; y += 1) {
    const py = y + 0.5 - halfH;
    for (let x = 0; x < w; x += 1) {
      const px = x + 0.5 - halfW;
      const qx = Math.abs(px) - bx;
      const qy = Math.abs(py) - by;
      const ax = Math.max(qx, 0);
      const ay = Math.max(qy, 0);
      const distOut = Math.hypot(ax, ay);
      const distIn = Math.min(Math.max(qx, qy), 0);
      const sdf = distOut + distIn - radius;

      // 中心平面轻微凸透镜放大 + 边缘平滑倒角折射（遵循 SDF 高度场与法线公式）
      let nx = (px / halfW) * 0.16;
      let ny = (py / halfH) * 0.16;

      if (sdf > -bevel && sdf <= 1.5) {
        const t = Math.max(0, Math.min(1, (sdf + bevel) / bevel));
        const rimStrength = Math.sin(t * Math.PI * 0.5) * 0.88;
        let gx = 0;
        let gy = 0;
        if (distOut > 0.001) {
          gx = (ax / distOut) * Math.sign(px);
          gy = (ay / distOut) * Math.sign(py);
        } else if (qx > qy) {
          gx = Math.sign(px);
        } else {
          gy = Math.sign(py);
        }
        nx += gx * rimStrength;
        ny += gy * rimStrength;
      }

      const idx = (y * w + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(128 + nx * 116)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + ny * 116)));
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

/** 注入隐藏 SVG 折射位移滤镜，供底部液态玻璃透镜胶囊使用；非浏览器环境安全降级。 */
export function ensureLiquidGlassFilter(doc = (typeof document === 'undefined' ? null : document)) {
  if (!doc?.body || typeof doc.createElementNS !== 'function') return false;
  if (doc.getElementById(SVG_ID)) return true;

  const dataUrl = buildDisplacementDataUrl();
  if (!dataUrl) return false;

  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  svg.id = SVG_ID;
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;';

  const defs = doc.createElementNS(ns, 'defs');
  const filter = doc.createElementNS(ns, 'filter');
  filter.id = FILTER_ID;
  filter.setAttribute('x', '-12%');
  filter.setAttribute('y', '-18%');
  filter.setAttribute('width', '124%');
  filter.setAttribute('height', '136%');
  filter.setAttribute('color-interpolation-filters', 'sRGB');

  const feImg = doc.createElementNS(ns, 'feImage');
  feImg.setAttribute('href', dataUrl);
  feImg.setAttribute('result', 'dispMap');
  feImg.setAttribute('preserveAspectRatio', 'none');

  const feDisp = doc.createElementNS(ns, 'feDisplacementMap');
  feDisp.setAttribute('in', 'SourceGraphic');
  feDisp.setAttribute('in2', 'dispMap');
  feDisp.setAttribute('scale', '12');
  feDisp.setAttribute('xChannelSelector', 'R');
  feDisp.setAttribute('yChannelSelector', 'G');

  filter.appendChild(feImg);
  filter.appendChild(feDisp);
  defs.appendChild(filter);
  svg.appendChild(defs);
  doc.body.appendChild(svg);
  return true;
}

/**
 * 挂载底部「单词 ↔ 句子」苹果 Liquid Glass 滑动水滴胶囊：
 * - 点击：胶囊浮起微放大并以弹簧曲线滑向目标 Tab
 * - 按住拖动：跟手连续滑动 + 速度果冻拉伸 + 经过文字下方微微凸透镜放大，松手回弹切换
 */
export function mountLiquidTabBar(navEl, { kind = 'word', prevKind = null, onSwitch } = {}) {
  if (!navEl) return;
  const doc = navEl.ownerDocument || document;
  ensureLiquidGlassFilter(doc);

  const lensEl = navEl.querySelector('[data-tab-lens]');
  const buttons = Array.from(navEl.querySelectorAll('[data-home-kind]'));
  if (!lensEl || buttons.length < 2) return;

  const targetRatio = kind === 'sentence' ? 1 : 0;
  const setHover = (ratio) => {
    const activeIdx = ratio >= 0.5 ? 1 : 0;
    buttons.forEach((btn, idx) => btn.classList.toggle('lens-hover', idx === activeIdx));
  };

  if (prevKind && prevKind !== kind) {
    const fromRatio = prevKind === 'sentence' ? 1 : 0;
    lensEl.style.transition = 'none';
    lensEl.style.transform = `translateX(${fromRatio * 100}%)`;
    void lensEl.offsetWidth;
    requestAnimationFrame(() => {
      lensEl.style.transition = '';
      navEl.classList.add('lens-gliding');
      lensEl.style.transform = `translateX(${targetRatio * 100}%)`;
      setTimeout(() => navEl.classList.remove('lens-gliding'), 540);
    });
  } else {
    lensEl.style.transform = `translateX(${targetRatio * 100}%)`;
  }

  let dragging = false;
  let moved = false;
  let startX = 0;
  let lastX = 0;
  let lastTime = 0;
  let baseRatio = targetRatio;
  let currentRatio = targetRatio;
  let downBtn = null;

  navEl.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    downBtn = e.target.closest?.('[data-home-kind]') || null;
    dragging = true;
    moved = false;
    startX = e.clientX;
    lastX = e.clientX;
    lastTime = performance.now();
    baseRatio = targetRatio;
    currentRatio = targetRatio;
    navEl.classList.add('lens-active');
    setHover(currentRatio);
    lensEl.style.transform = `translateX(${currentRatio * 100}%) scale(1.06, 1.09)`;
    navEl.setPointerCapture?.(e.pointerId);
  });

  navEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 5) moved = true;
    const span = Math.max(80, (navEl.clientWidth - 10) * 0.5);
    currentRatio = Math.max(0, Math.min(1, baseRatio + dx / span));

    const nowMs = performance.now();
    const dt = Math.max(8, nowMs - lastTime);
    const vx = (e.clientX - lastX) / dt;
    lastX = e.clientX;
    lastTime = nowMs;

    const stretchX = 1.06 + Math.min(0.14, Math.abs(vx) * 0.08);
    const stretchY = 1.09 - Math.min(0.05, Math.abs(vx) * 0.03);
    lensEl.style.transition = 'none';
    lensEl.style.transform = `translateX(${(currentRatio * 100).toFixed(2)}%) scale(${stretchX.toFixed(3)}, ${stretchY.toFixed(3)})`;
    setHover(currentRatio);
  });

  const finishDrag = (cancelled = false) => {
    if (!dragging) return;
    dragging = false;
    navEl.classList.remove('lens-active');
    buttons.forEach((btn) => btn.classList.remove('lens-hover'));
    lensEl.style.transition = '';

    if (cancelled) {
      lensEl.style.transform = `translateX(${targetRatio * 100}%)`;
      return;
    }

    let nextKind = kind;
    if (moved) {
      nextKind = currentRatio >= 0.5 ? 'sentence' : 'word';
    } else if (downBtn) {
      nextKind = downBtn.dataset.homeKind === 'sentence' ? 'sentence' : 'word';
    }

    const nextRatio = nextKind === 'sentence' ? 1 : 0;
    lensEl.style.transform = `translateX(${nextRatio * 100}%)`;
    triggerRatingHaptic('fuzzy').catch(() => {});

    if (nextKind !== kind) {
      onSwitch?.(nextKind);
    }
  };

  navEl.addEventListener('pointerup', () => finishDrag(false));
  navEl.addEventListener('pointercancel', () => finishDrag(true));
}
