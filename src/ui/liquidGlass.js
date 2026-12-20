import { triggerRatingHaptic } from '../platform/haptics.js';

/** 保留兼容导出：底栏为纯 GPU 单层文字新拟态分段滑块，非 DOM 下安全降级。 */
export function ensureLiquidGlassFilter(doc = (typeof document === 'undefined' ? null : document)) {
  if (!doc?.body || typeof doc.createElementNS !== 'function') return false;
  return true;
}

/**
 * 纯函数弹簧阻尼推进步，驱动新拟态分段滑块平滑过冲滑动。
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
 * 挂载底部「单词 ↔ 句子」新拟态 Vol.2（05 分段栏）：
 * - 外层凹陷胶囊槽（装轨道）+ 内部凸起实体滑块 + 顶层唯一一套文字（绝不克隆/缩放/重影/飘字）
 * - 点击切换使用弹簧过冲滑过去；支持按住滑块左右 1:1 跟手拖动并回弹吸附
 * - 按下时微收阴影深度（「按一下、沉一下」），松手弹簧回弹
 */
export function mountLiquidTabBar(navEl, { kind = 'word', onSwitch } = {}) {
  if (!navEl) return null;
  const thumbEl = navEl.querySelector('[data-tab-thumb]');
  const buttons = Array.from(navEl.querySelectorAll('[data-home-kind]'));
  if (!thumbEl || buttons.length < 2) return null;

  let disposed = false;
  let rafId = 0;
  let lastFrameAt = 0;
  let activeKind = kind === 'sentence' ? 'sentence' : 'word';
  let dragging = false;
  let moved = false;
  let startX = 0;
  let lastMoveAt = 0;
  let downBtn = null;
  let dragVelocity = 0;

  let pos = activeKind === 'sentence' ? 1 : 0;
  let posVel = 0;
  let targetPos = pos;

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
    const totalW = Math.max(160, navEl.clientWidth || 320);
    const pad = 6;
    const trackW = Math.max(120, totalW - pad * 2);
    const thumbW = trackW * 0.5;
    const travel = trackW - thumbW;
    const clampedPos = Math.max(-0.04, Math.min(1.04, pos));
    const xPx = clampedPos * travel;
    thumbEl.style.width = `${thumbW.toFixed(2)}px`;
    thumbEl.style.transform = `translate3d(${xPx.toFixed(2)}px, 0, 0)`;
  };

  const ensureLoop = () => {
    if (disposed || rafId) return;
    if (typeof requestAnimationFrame !== 'function') {
      pos = targetPos;
      posVel = 0;
      applyFrame();
      return;
    }
    lastFrameAt = performance.now();
    const tick = (nowMs) => {
      rafId = 0;
      if (disposed) return;
      const dt = Math.min(0.033, Math.max(0.004, (nowMs - lastFrameAt) / 1000));
      lastFrameAt = nowMs;

      if (dragging) {
        applyFrame();
        return;
      }

      const sPos = stepSpring({ value: pos, velocity: posVel, target: targetPos, stiffness: 310, damping: 23 }, dt);
      pos = sPos.value;
      posVel = sPos.velocity;
      applyFrame();
      if (!sPos.settled) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  };

  setActiveClasses(activeKind);
  applyFrame();

  const onPointerDown = (e) => {
    if (disposed || (e.button !== undefined && e.button !== 0)) return;
    downBtn = e.target.closest?.('[data-home-kind]') || null;
    dragging = true;
    moved = false;
    startX = e.clientX;
    lastMoveAt = performance.now();
    dragVelocity = 0;
    posVel = 0;
    navEl.classList.add('is-pressed');
    navEl.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (!dragging || disposed) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 6) moved = true;
    const span = Math.max(80, ((navEl.clientWidth || 320) - 12) * 0.5);
    const startRatio = activeKind === 'sentence' ? 1 : 0;
    const nextPos = Math.max(-0.04, Math.min(1.04, startRatio + dx / span));

    const nowMs = performance.now();
    const dt = Math.max(0.008, (nowMs - lastMoveAt) / 1000);
    dragVelocity = Math.max(-10, Math.min(10, ((nextPos - pos) / dt) * 0.22));
    lastMoveAt = nowMs;

    pos = nextPos;
    applyFrame();
  };

  const finishDrag = (cancelled = false) => {
    if (!dragging) return;
    dragging = false;
    navEl.classList.remove('is-pressed');

    if (cancelled) {
      targetPos = activeKind === 'sentence' ? 1 : 0;
      ensureLoop();
      return;
    }

    let nextKind = activeKind;
    if (moved) {
      nextKind = (pos + dragVelocity * 0.08) >= 0.5 ? 'sentence' : 'word';
    } else if (downBtn) {
      nextKind = downBtn.dataset.homeKind === 'sentence' ? 'sentence' : 'word';
    }

    const changed = nextKind !== activeKind;
    activeKind = nextKind;
    targetPos = nextKind === 'sentence' ? 1 : 0;
    posVel = dragVelocity * 1.25;
    if (changed) {
      setActiveClasses(nextKind);
      triggerRatingHaptic('fuzzy').catch(() => {});
      onSwitch?.(nextKind);
    }
    ensureLoop();
  };

  const onPointerUp = () => finishDrag(false);
  const onPointerCancel = () => finishDrag(true);
  const onResize = () => {
    if (!disposed) applyFrame();
  };

  navEl.addEventListener('pointerdown', onPointerDown);
  navEl.addEventListener('pointermove', onPointerMove);
  navEl.addEventListener('pointerup', onPointerUp);
  navEl.addEventListener('pointercancel', onPointerCancel);
  window.addEventListener('resize', onResize);

  return {
    setKind(nextKind, { animate = true } = {}) {
      const normalized = nextKind === 'sentence' ? 'sentence' : 'word';
      const changed = normalized !== activeKind;
      activeKind = normalized;
      targetPos = normalized === 'sentence' ? 1 : 0;
      setActiveClasses(normalized);
      if (animate && changed) {
        ensureLoop();
      } else if (!dragging) {
        pos = targetPos;
        posVel = 0;
        applyFrame();
      }
    },
    destroy() {
      disposed = true;
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      rafId = 0;
      navEl.classList.remove('is-pressed');
      navEl.removeEventListener('pointerdown', onPointerDown);
      navEl.removeEventListener('pointermove', onPointerMove);
      navEl.removeEventListener('pointerup', onPointerUp);
      navEl.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('resize', onResize);
    },
  };
}
