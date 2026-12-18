import { triggerRatingHaptic } from '../platform/haptics.js';

/** 保留兼容导出：0.19.7 起底栏透视已升级为纯 GPU 双层光学透镜，此函数在非 DOM 下保持安全降级。 */
export function ensureLiquidGlassFilter(doc = (typeof document === 'undefined' ? null : document)) {
  if (!doc?.body || typeof doc.createElementNS !== 'function') return false;
  return true;
}

/**
 * 纯函数弹簧阻尼推进步，用于驱动酷安同款水滴位置、膨胀高度与果冻速度形变。
 */
export function stepSpring({ value = 0, velocity = 0, target = 0, stiffness = 290, damping = 23 }, dt = 1 / 60) {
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
 * 挂载底部「单词 ↔ 句子」酷安同款满帧透视放大玻璃水滴胶囊：
 * - 无实时 SVG backdrop-filter 重采样卡顿，全链路纯 GPU translate3d + scale
 * - 按压/拖动/轻点滑行时水滴上下膨胀突出底栏外缘并点亮锐利玻璃边缘高光
 * - 水滴内部实时将经过的图标和文字做凸透镜径向放大透视
 */
export function mountLiquidTabBar(navEl, { kind = 'word', onSwitch } = {}) {
  if (!navEl) return null;
  const lensEl = navEl.querySelector('[data-tab-lens]');
  const trackEl = navEl.querySelector('[data-tab-lens-track]');
  const innerEl = navEl.querySelector('[data-tab-lens-inner]');
  const baseBtns = Array.from(navEl.querySelectorAll('[data-home-kind]'));
  const lensBtns = Array.from(navEl.querySelectorAll('[data-lens-tab]'));
  if (!lensEl || baseBtns.length < 2) return null;

  let disposed = false;
  let rafId = 0;
  let lastFrameAt = 0;
  let activeKind = kind === 'sentence' ? 'sentence' : 'word';
  let dragging = false;
  let moved = false;
  let startX = 0;
  let lastX = 0;
  let lastMoveAt = 0;
  let downBtn = null;
  let dragVelocity = 0;

  let pos = activeKind === 'sentence' ? 1 : 0;
  let posVel = 0;
  let targetPos = pos;

  let lift = 0;
  let liftVel = 0;
  let targetLift = 0;

  const setActiveClasses = (nextKind) => {
    const isSentence = nextKind === 'sentence';
    navEl.dataset.activeKind = nextKind;
    baseBtns.forEach((b) => b.classList.toggle('active', (b.dataset.homeKind === 'sentence') === isSentence));
    lensBtns.forEach((b) => b.classList.toggle('active', (b.dataset.lensTab === 'sentence') === isSentence));
  };

  const applyFrame = () => {
    const totalW = Math.max(160, navEl.clientWidth || 320);
    const pad = 5;
    const trackW = Math.max(120, totalW - pad * 2);
    const lensW = trackW * 0.5;
    const travel = trackW - lensW;
    const clampedPos = Math.max(-0.08, Math.min(1.08, pos));
    const xPx = clampedPos * travel;

    const speed = dragging ? Math.abs(dragVelocity) : Math.abs(posVel);
    const stretchX = 1 + Math.min(0.14, speed * 0.036) + lift * 0.025;
    const stretchY = 1 + lift * 0.28 - Math.min(0.06, speed * 0.014);
    const zoom = 1.02 + lift * 0.17;

    lensEl.style.transform = `translate3d(${xPx.toFixed(2)}px, 0, 0) scale(${stretchX.toFixed(3)}, ${stretchY.toFixed(3)})`;

    if (trackEl && innerEl) {
      innerEl.style.width = `${trackW}px`;
      trackEl.style.transform = `translate3d(${(-xPx).toFixed(2)}px, 0, 0)`;
      const originX = xPx + lensW * 0.5;
      innerEl.style.transformOrigin = `${originX.toFixed(1)}px 50%`;
      innerEl.style.transform = `scale(${zoom.toFixed(3)}) translateZ(0)`;
    }

    const hoveringIdx = clampedPos >= 0.5 ? 1 : 0;
    baseBtns.forEach((btn, idx) => {
      btn.classList.toggle('lens-hover', (dragging || lift > 0.12) && idx === hoveringIdx);
    });
    navEl.classList.toggle('lens-active', dragging || lift > 0.06);
    navEl.style.setProperty('--lens-lift', lift.toFixed(3));
  };

  const ensureLoop = () => {
    if (disposed || rafId) return;
    if (typeof requestAnimationFrame !== 'function') {
      pos = targetPos;
      lift = targetLift;
      applyFrame();
      return;
    }
    lastFrameAt = performance.now();
    const tick = (nowMs) => {
      rafId = 0;
      if (disposed) return;
      const dt = Math.min(0.033, Math.max(0.004, (nowMs - lastFrameAt) / 1000));
      lastFrameAt = nowMs;

      let moving = false;
      if (!dragging) {
        const sPos = stepSpring({ value: pos, velocity: posVel, target: targetPos, stiffness: 320, damping: 24 }, dt);
        pos = sPos.value;
        posVel = sPos.velocity;
        if (!sPos.settled) moving = true;

        // 轻点滑行期间，在快接近终点前保持水滴膨胀；到达附近回落贴合
        if (Math.abs(targetPos - pos) < 0.045 && targetLift > 0) {
          targetLift = 0;
        }
      } else {
        moving = true;
      }

      const sLift = stepSpring({ value: lift, velocity: liftVel, target: targetLift, stiffness: 360, damping: 26 }, dt);
      lift = Math.max(0, sLift.value);
      liftVel = sLift.velocity;
      if (!sLift.settled) moving = true;

      applyFrame();
      if (moving) rafId = requestAnimationFrame(tick);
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
    lastX = e.clientX;
    lastMoveAt = performance.now();
    dragVelocity = 0;
    posVel = 0;
    targetLift = 1;
    navEl.setPointerCapture?.(e.pointerId);
    ensureLoop();
  };

  const onPointerMove = (e) => {
    if (!dragging || disposed) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 5) moved = true;
    const span = Math.max(80, ((navEl.clientWidth || 320) - 10) * 0.5);
    const startRatio = activeKind === 'sentence' ? 1 : 0;
    const nextPos = Math.max(-0.04, Math.min(1.04, startRatio + dx / span));

    const nowMs = performance.now();
    const dt = Math.max(0.008, (nowMs - lastMoveAt) / 1000);
    dragVelocity = Math.max(-12, Math.min(12, ((nextPos - pos) / dt) * 0.25));
    lastX = e.clientX;
    lastMoveAt = nowMs;

    pos = nextPos;
    applyFrame();
  };

  const finishDrag = (cancelled = false) => {
    if (!dragging) return;
    dragging = false;

    if (cancelled) {
      targetPos = activeKind === 'sentence' ? 1 : 0;
      targetLift = 0;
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
    posVel = dragVelocity * 1.4;
    if (changed) {
      targetLift = 1;
      setActiveClasses(nextKind);
      triggerRatingHaptic('fuzzy').catch(() => {});
      onSwitch?.(nextKind);
    } else {
      targetLift = 0;
    }
    ensureLoop();
  };

  const onPointerUp = () => finishDrag(false);
  const onPointerCancel = () => finishDrag(true);

  navEl.addEventListener('pointerdown', onPointerDown);
  navEl.addEventListener('pointermove', onPointerMove);
  navEl.addEventListener('pointerup', onPointerUp);
  navEl.addEventListener('pointercancel', onPointerCancel);

  return {
    setKind(nextKind, { animate = true } = {}) {
      const normalized = nextKind === 'sentence' ? 'sentence' : 'word';
      const changed = normalized !== activeKind;
      activeKind = normalized;
      targetPos = normalized === 'sentence' ? 1 : 0;
      setActiveClasses(normalized);
      if (animate && changed) {
        targetLift = 1;
        ensureLoop();
      } else if (!dragging) {
        pos = targetPos;
        posVel = 0;
        lift = 0;
        liftVel = 0;
        targetLift = 0;
        applyFrame();
      }
    },
    destroy() {
      disposed = true;
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      rafId = 0;
      navEl.removeEventListener('pointerdown', onPointerDown);
      navEl.removeEventListener('pointermove', onPointerMove);
      navEl.removeEventListener('pointerup', onPointerUp);
      navEl.removeEventListener('pointercancel', onPointerCancel);
    },
  };
}
