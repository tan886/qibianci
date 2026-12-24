import { isReducedMotion } from './motion.js';

/**
 * 纯函数手势判定：区分轻点翻牌、左滑、右滑与取消回弹。
 */
export function evaluateSwipeGesture({
  dx = 0,
  dy = 0,
  vx = 0,
  width = 320,
  thresholdRatio = 0.26,
  hasDragged = true,
} = {}) {
  const absX = Math.abs(Number(dx) || 0);
  const absY = Math.abs(Number(dy) || 0);
  if (!hasDragged && Math.hypot(absX, absY) < 10) return 'tap';
  const safeW = Math.max(220, Number(width) || 320);
  const threshold = Math.max(66, safeW * thresholdRatio);
  const speed = Number(vx) || 0;

  if (dx <= -threshold || (speed <= -0.42 && dx <= -30)) return 'left';
  if (dx >= threshold || (speed >= 0.42 && dx >= 30)) return 'right';
  return 'cancel';
}

const BYPASS_SELECTOR = [
  'input',
  'textarea',
  'select',
  'a',
  '[data-token]',
  '[data-no-swipe]',
  '[data-speak]',
  '[data-speak-front]',
  '[data-speak-back]',
  '[data-speak-audio]',
  '[data-speak-ans]',
  '[data-speak-sentence]',
  '[data-act="speak"]',
  '[data-act="speak-sentence"]',
  '[data-act="edit"]',
  '[data-act="example"]',
  '[data-act="mark"]',
  '[data-act="grammar"]',
  '[data-confusable-box]',
  '[data-cf-speak]',
  '[data-cf-quick-bind]',
  '[data-cf-unbind]',
  '[data-cf-open-bind]',
  '[data-collocation-box]',
  '[data-colloc-speak]',
  '[data-colloc-edit]',
].join(',');

/**
 * 为大牌面 3D 翻卡挂载：
 * 1) 完整大小下层卡片同步上浮补位联动
 * 2) 手指左右跟手滑卡 + 方向印章 + 弧线飞走 / 撤回飞入
 * 3) 未翻牌时可通过 canSwipe() 锁死防误划（阻尼回弹 + 轻提示），轻点走翻牌回调
 */
export function attachDeckController({
  swipeWrapEl,
  peek1El = null,
  peek2El = null,
  leftLabel = '不熟',
  rightLabel = '下一个 →',
  canSwipe = () => true,
  onTapFlip,
  onSwipeLeft,
  onSwipeRight,
  onBlockedSwipe,
} = {}) {
  if (!swipeWrapEl) return null;

  let leftStamp = swipeWrapEl.querySelector('[data-stamp-left]');
  let rightStamp = swipeWrapEl.querySelector('[data-stamp-right]');
  if (!leftStamp) {
    leftStamp = document.createElement('div');
    leftStamp.className = 'deck-stamp left';
    leftStamp.dataset.stampLeft = '1';
    leftStamp.textContent = leftLabel;
    swipeWrapEl.appendChild(leftStamp);
  } else {
    leftStamp.textContent = leftLabel;
  }
  if (!rightStamp) {
    rightStamp = document.createElement('div');
    rightStamp.className = 'deck-stamp right';
    rightStamp.dataset.stampRight = '1';
    rightStamp.textContent = rightLabel;
    swipeWrapEl.appendChild(rightStamp);
  } else {
    rightStamp.textContent = rightLabel;
  }

  let disposed = false;
  let flying = false;
  let pointerId = null;
  let axis = '';
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastAt = 0;
  let vx = 0;
  let dx = 0;
  let dy = 0;
  let downTarget = null;
  let flyTimer = 0;

  const setStampOpacity = (leftOp = 0, rightOp = 0) => {
    leftStamp.style.opacity = leftOp > 0.02 ? leftOp.toFixed(2) : '0';
    rightStamp.style.opacity = rightOp > 0.02 ? rightOp.toFixed(2) : '0';
  };

  const applyPeekProgress = (p) => {
    const ratio = Math.max(0, Math.min(1, p));
    if (peek1El) {
      const y1 = 11 * (1 - ratio);
      const s1 = 0.955 + 0.045 * ratio;
      peek1El.style.transition = 'none';
      peek1El.style.transform = `translate3d(0, ${y1.toFixed(2)}px, 0) scale(${s1.toFixed(4)})`;
      peek1El.style.opacity = (0.86 + 0.14 * ratio).toFixed(2);
    }
    if (peek2El) {
      const y2 = 21 - 10 * ratio;
      const s2 = 0.91 + 0.045 * ratio;
      peek2El.style.transition = 'none';
      peek2El.style.transform = `translate3d(0, ${y2.toFixed(2)}px, 0) scale(${s2.toFixed(4)})`;
      peek2El.style.opacity = (0.64 + 0.22 * ratio).toFixed(2);
    }
  };

  const resetPeek = (animate = true) => {
    if (peek1El) {
      peek1El.style.transition = animate ? '' : 'none';
      peek1El.style.transform = '';
      peek1El.style.opacity = '';
    }
    if (peek2El) {
      peek2El.style.transition = animate ? '' : 'none';
      peek2El.style.transform = '';
      peek2El.style.opacity = '';
    }
  };

  const resetPosition = (animate = true) => {
    swipeWrapEl.style.transition = animate
      ? 'transform 0.34s cubic-bezier(0.22, 1.15, 0.36, 1), opacity 0.25s ease'
      : 'none';
    swipeWrapEl.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
    swipeWrapEl.style.opacity = '1';
    setStampOpacity(0, 0);
    resetPeek(animate);
  };

  const waitMs = (ms) => new Promise((resolve) => {
    flyTimer = setTimeout(resolve, ms);
  });

  async function flyOut(dir = 'right') {
    if (disposed || flying) return false;
    flying = true;
    const sign = dir === 'left' ? -1 : 1;
    setStampOpacity(dir === 'left' ? 1 : 0, dir === 'right' ? 1 : 0);

    if (isReducedMotion()) {
      swipeWrapEl.style.transition = 'none';
      swipeWrapEl.style.opacity = '0';
      await waitMs(40);
      flying = false;
      return true;
    }

    const w = Math.max(320, swipeWrapEl.clientWidth || 360);
    const outX = sign * (w + 90);
    const outRot = sign * 15;
    swipeWrapEl.style.transition = 'transform 0.29s cubic-bezier(0.22, 0.85, 0.3, 1), opacity 0.26s ease';
    swipeWrapEl.style.transform = `translate3d(${outX}px, -28px, 0) rotate(${outRot}deg)`;
    swipeWrapEl.style.opacity = '0';

    // 底层完整卡片同步上浮顶替为主卡尺寸
    if (peek1El) {
      peek1El.style.transition = 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease';
      peek1El.style.transform = 'translate3d(0, 0, 0) scale(1)';
      peek1El.style.opacity = '1';
    }
    if (peek2El) {
      peek2El.style.transition = 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease';
      peek2El.style.transform = 'translate3d(0, 11px, 0) scale(0.955)';
      peek2El.style.opacity = '0.86';
    }

    await waitMs(285);
    flying = false;
    return true;
  }

  function flyInFrom(dir = 'left') {
    if (disposed || isReducedMotion()) {
      resetPosition(false);
      return;
    }
    const sign = dir === 'left' ? -1 : 1;
    swipeWrapEl.style.transition = 'none';
    swipeWrapEl.style.transform = `translate3d(${sign * 320}px, -14px, 0) rotate(${sign * 10}deg)`;
    swipeWrapEl.style.opacity = '0.35';
    setStampOpacity(0, 0);
    void swipeWrapEl.offsetWidth;
    requestAnimationFrame(() => {
      if (disposed) return;
      resetPosition(true);
    });
  }

  const onPointerDown = (e) => {
    if (disposed || flying) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target?.closest?.(BYPASS_SELECTOR)) {
      pointerId = null;
      return;
    }
    pointerId = e.pointerId ?? 1;
    downTarget = e.target;
    axis = '';
    dx = 0;
    dy = 0;
    vx = 0;
    startX = e.clientX;
    startY = e.clientY;
    lastX = e.clientX;
    lastAt = performance.now();
  };

  const onPointerMove = (e) => {
    if (disposed || flying || pointerId === null) return;
    if (e.pointerId !== undefined && e.pointerId !== pointerId) return;
    dx = e.clientX - startX;
    dy = e.clientY - startY;

    if (!axis) {
      if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        axis = 'x';
        swipeWrapEl.setPointerCapture?.(e.pointerId);
      } else {
        axis = 'y';
        pointerId = null;
        return;
      }
    }

    if (axis !== 'x') return;
    const nowMs = performance.now();
    const dt = Math.max(8, nowMs - lastAt);
    vx = (e.clientX - lastX) / dt;
    lastX = e.clientX;
    lastAt = nowMs;

    const allowed = canSwipe(e);
    if (!allowed) {
      const dampedX = dx * 0.2;
      swipeWrapEl.style.transition = 'none';
      swipeWrapEl.style.transform = `translate3d(${dampedX.toFixed(1)}px, 0, 0) rotate(${(dampedX * 0.025).toFixed(2)}deg)`;
      setStampOpacity(0, 0);
      return;
    }

    const w = Math.max(240, swipeWrapEl.clientWidth || 320);
    const threshold = Math.max(66, w * 0.26);
    const rot = Math.max(-14, Math.min(14, dx * 0.042));
    const liftY = -Math.min(14, Math.abs(dx) * 0.05);
    swipeWrapEl.style.transition = 'none';
    swipeWrapEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${liftY.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`;

    const ratio = Math.min(1, Math.abs(dx) / (threshold * 0.9));
    setStampOpacity(dx < 0 ? ratio : 0, dx > 0 ? ratio : 0);
    applyPeekProgress(Math.min(1, Math.abs(dx) / threshold));
  };

  const finishPointer = async (cancelled = false) => {
    if (pointerId === null) return;
    pointerId = null;

    if (disposed || flying) {
      axis = '';
      return;
    }

    if (axis !== 'x') {
      axis = '';
      if (!cancelled && Math.hypot(dx, dy) < 10 && !downTarget?.closest?.(BYPASS_SELECTOR)) {
        onTapFlip?.({ target: downTarget });
      }
      return;
    }

    axis = '';
    if (cancelled) {
      resetPosition(true);
      return;
    }

    if (!canSwipe()) {
      resetPosition(true);
      if (Math.abs(dx) > 18) onBlockedSwipe?.();
      return;
    }

    const outcome = evaluateSwipeGesture({
      dx,
      dy,
      vx,
      width: swipeWrapEl.clientWidth || 320,
      hasDragged: true,
    });

    if (outcome === 'left') {
      const ok = await flyOut('left');
      if (ok && !disposed) onSwipeLeft?.();
      return;
    }
    if (outcome === 'right') {
      const ok = await flyOut('right');
      if (ok && !disposed) onSwipeRight?.();
      return;
    }
    resetPosition(true);
  };

  const onPointerUp = () => finishPointer(false);
  const onPointerCancel = () => finishPointer(true);

  swipeWrapEl.addEventListener('pointerdown', onPointerDown);
  swipeWrapEl.addEventListener('pointermove', onPointerMove);
  swipeWrapEl.addEventListener('pointerup', onPointerUp);
  swipeWrapEl.addEventListener('pointercancel', onPointerCancel);

  return {
    flyOut,
    flyInFrom,
    setLabels(nextLeft, nextRight) {
      if (nextLeft) leftStamp.textContent = nextLeft;
      if (nextRight) rightStamp.textContent = nextRight;
    },
    reset() {
      flying = false;
      clearTimeout(flyTimer);
      resetPosition(false);
    },
    destroy() {
      disposed = true;
      clearTimeout(flyTimer);
      swipeWrapEl.removeEventListener('pointerdown', onPointerDown);
      swipeWrapEl.removeEventListener('pointermove', onPointerMove);
      swipeWrapEl.removeEventListener('pointerup', onPointerUp);
      swipeWrapEl.removeEventListener('pointercancel', onPointerCancel);
    },
  };
}
