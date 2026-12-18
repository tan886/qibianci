let installedDoc = null;

const INTERACTIVE_SELECTOR = [
  '.primary-btn',
  '.ghost-btn',
  '.btn-primary',
  '.btn-ghost',
  '.btn-danger',
  '.cz-btn',
  '.cz-reveal',
  '.mini-chip',
  '.track-card',
  '.mc-mode-btn',
  '.mc-unit-item',
  '.bank-item',
  '.st-option',
  '.theme-card',
  '.home-tab',
  '.wl-tab',
  '.pill-btn',
  '.due-bar',
  '.tts-provider-btn',
  '.add-btn',
  '.icon-btn',
].join(',');

export function isReducedMotion() {
  if (typeof document === 'undefined') return true;
  if (document.documentElement?.dataset?.motion === 'reduced') return true;
  return Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

/** #05 SVG 描边画出的对勾图标（200ms 顺滑绘制） */
export function checkSvgHtml(className = '') {
  return `<svg class="fx-check-svg ${className}" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.2 8.4L6.6 11.8L12.8 4.4" /></svg>`;
}

/** #01 按压回弹 + #03 跟手波纹（全局委托，零第三方依赖） */
export function installGlobalMotion(doc = document) {
  if (!doc?.addEventListener || installedDoc === doc) return;
  installedDoc = doc;

  let pressedEl = null;

  const clearPress = () => {
    if (!pressedEl) return;
    const el = pressedEl;
    pressedEl = null;
    el.classList.remove('fx-pressing');
    if (!isReducedMotion()) {
      el.classList.remove('fx-spring-back');
      void el.offsetWidth;
      el.classList.add('fx-spring-back');
      setTimeout(() => el.classList.remove('fx-spring-back'), 460);
    }
  };

  doc.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const target = e.target?.closest?.(INTERACTIVE_SELECTOR);
    if (!target || target.disabled) return;
    pressedEl = target;
    if (isReducedMotion()) return;

    target.classList.remove('fx-spring-back');
    target.classList.add('fx-pressing');

    if (typeof target.getBoundingClientRect !== 'function') return;
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    target.classList.add('fx-ripple-host');
    const ripple = doc.createElement('span');
    ripple.className = 'fx-ripple';
    const size = Math.max(rect.width, rect.height) * 1.9;
    const x = (e.clientX || (rect.left + rect.width / 2)) - rect.left;
    const y = (e.clientY || (rect.top + rect.height / 2)) - rect.top;
    ripple.style.width = `${size}px`;
    ripple.style.height = `${size}px`;
    ripple.style.left = `${x - size / 2}px`;
    ripple.style.top = `${y - size / 2}px`;
    target.appendChild(ripple);
    setTimeout(() => ripple.remove(), 760);
  }, { passive: true });

  doc.addEventListener('pointerup', clearPress, { passive: true });
  doc.addEventListener('pointercancel', clearPress, { passive: true });
}

/** #04 粒子/烟花庆祝：支持常规小爆裂与双层绚丽烟花 */
export function burstParticles(targetEl, { color = '', count = 14, firework = false } = {}) {
  if (!targetEl || isReducedMotion() || typeof document === 'undefined') return;
  const rect = targetEl.getBoundingClientRect?.();
  if (!rect || (!rect.width && !rect.height)) return;

  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const layer = document.createElement('div');
  layer.className = 'fx-particle-layer';

  const palette = firework
    ? ['#34d399', '#38bdf8', '#fbbf24', '#f472b6', 'var(--primary)', '#a7f3d0']
    : (color ? [color, 'var(--amber)', 'var(--green)'] : ['var(--primary)', 'var(--amber)', 'var(--green)']);

  const total = firework ? Math.max(20, count) : count;
  for (let i = 0; i < total; i += 1) {
    const dot = document.createElement('span');
    const isOuter = firework && i % 2 === 0;
    dot.className = `fx-particle${firework ? ' firework' : ''}`;
    const angle = (Math.PI * 2 * i) / total + (Math.random() * 0.28 - 0.14);
    const dist = firework
      ? (isOuter ? 54 + Math.random() * 44 : 26 + Math.random() * 24)
      : (28 + Math.random() * 34);
    const size = firework ? (isOuter ? 8 : 5) : 7;
    dot.style.left = `${cx}px`;
    dot.style.top = `${cy}px`;
    dot.style.width = `${size}px`;
    dot.style.height = `${size}px`;
    dot.style.setProperty('--fx-dx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
    dot.style.setProperty('--fx-dy', `${(Math.sin(angle) * dist).toFixed(1)}px`);
    dot.style.background = palette[i % palette.length];
    layer.appendChild(dot);
  }

  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 920);
}

export function burstFireworks(targetEl, options = {}) {
  return burstParticles(targetEl, { count: 16, firework: true, ...options });
}

/** 复刻背词参考视频：紧贴右上角绿色圆形对勾的 8 射线精致微光爆闪 */
export function burstCheckSparkle(anchorEl) {
  if (!anchorEl || isReducedMotion() || typeof document === 'undefined') return;
  const rect = anchorEl.getBoundingClientRect?.();
  if (!rect || (!rect.width && !rect.height)) return;

  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const layer = document.createElement('div');
  layer.className = 'fx-particle-layer';

  const rays = 8;
  for (let i = 0; i < rays; i += 1) {
    const ray = document.createElement('span');
    ray.className = 'fx-check-ray';
    const deg = (360 / rays) * i + 12;
    ray.style.left = `${cx}px`;
    ray.style.top = `${cy}px`;
    ray.style.setProperty('--ray-deg', `${deg}deg`);
    layer.appendChild(ray);
  }

  for (let i = 0; i < 6; i += 1) {
    const dot = document.createElement('span');
    dot.className = 'fx-check-dot';
    const angle = (Math.PI * 2 * i) / 6 + 0.35;
    const dist = 18 + (i % 2) * 8;
    dot.style.left = `${cx}px`;
    dot.style.top = `${cy}px`;
    dot.style.setProperty('--fx-dx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
    dot.style.setProperty('--fx-dy', `${(Math.sin(angle) * dist).toFixed(1)}px`);
    layer.appendChild(dot);
  }

  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 480);
}

/** #07 减速数字滚动（ease-out cubic） */
export function animateNumber(el, target, { from = 0, duration = 760, suffix = '' } = {}) {
  if (!el) return;
  const end = Number(target) || 0;
  const start = Number(from) || 0;
  if (isReducedMotion() || typeof requestAnimationFrame !== 'function' || start === end) {
    el.textContent = `${end}${suffix}`;
    return;
  }
  const t0 = performance.now();
  const step = (nowMs) => {
    const p = Math.min(1, (nowMs - t0) / duration);
    const eased = 1 - ((1 - p) ** 3);
    const val = Math.round(start + (end - start) * eased);
    el.textContent = `${val}${suffix}`;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** #06 液态滑块：进度填充、滑钮与悬浮数字气泡同步移动 */
export function enhanceLiquidSliders(container = document) {
  if (!container?.querySelectorAll) return;
  container.querySelectorAll('input[type="range"]').forEach((input) => {
    if (input.dataset.liquidReady === '1') return;
    input.dataset.liquidReady = '1';

    const parent = input.parentElement;
    if (!parent) return;

    const wrap = document.createElement('div');
    wrap.className = 'liquid-range-wrap';
    if (input.classList.contains('range-input')) wrap.classList.add('compact');
    parent.insertBefore(wrap, input);
    wrap.appendChild(input);

    const bubble = document.createElement('span');
    bubble.className = 'liquid-bubble';
    wrap.appendChild(bubble);

    const sync = () => {
      const min = Number(input.min ?? 0);
      const max = Number(input.max ?? 100);
      const val = Number(input.value ?? 0);
      const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
      input.style.setProperty('--range-pct', `${pct.toFixed(1)}%`);
      const formatted = Number.isInteger(val) ? String(val) : String(Number(val.toFixed(2)));
      bubble.textContent = formatted;
      bubble.style.left = `calc(${pct}% + ${((50 - pct) * 0.16).toFixed(1)}px)`;
    };

    const show = () => { sync(); wrap.classList.add('dragging'); };
    const hide = () => wrap.classList.remove('dragging');

    sync();
    input.addEventListener('input', show);
    input.addEventListener('pointerdown', show, { passive: true });
    input.addEventListener('pointerup', hide, { passive: true });
    input.addEventListener('pointercancel', hide, { passive: true });
    input.addEventListener('blur', hide);
  });
}
