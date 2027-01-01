import { triggerRatingHaptic } from '../platform/haptics.js';

/**
 * 纯函数：根据当前指针 Y 坐标与其它项的矩形列表，计算应插入的槽位索引（0..itemRects.length）。
 */
export function computeDropIndex(pointerY, itemRects = []) {
  for (let i = 0; i < itemRects.length; i += 1) {
    const rect = itemRects[i];
    const mid = rect.top + rect.height * 0.5;
    if (pointerY < mid) return i;
  }
  return itemRects.length;
}

/**
 * 纯函数：判断指针是否拖出了有效落点区域（用于 06 Snap Back 回弹归位）。
 */
export function isOutsideDropZone(
  pointerX,
  pointerY,
  containerRect,
  { marginX = 56, marginY = 48 } = {},
) {
  if (!containerRect) return false;
  return (
    pointerX < containerRect.left - marginX
    || pointerX > containerRect.right + marginX
    || pointerY < containerRect.top - marginY
    || pointerY > containerRect.bottom + marginY
  );
}

/**
 * 纯函数：非线性边缘自动滚动速度计算（单位 px/s，负值向上滚、正值向下滚）。
 * - 刚进入边缘带时速度平缓（minSpeedPxPerSec），方便精准微调对位；
 * - 越贴近上下边缘，按 t^exponent 急剧加速（最高 minSpeedPxPerSec + maxExtraPxPerSec），跨几十个 Lesson 顺滑直达；
 * - 离开边缘带立刻返回 0。
 */
export function computeNonlinearScrollVelocity(
  pointerY,
  scrollerRect,
  {
    edgeThresholdPx = 76,
    minSpeedPxPerSec = 90,
    maxExtraPxPerSec = 960,
    exponent = 2.4,
  } = {},
) {
  if (!scrollerRect || edgeThresholdPx <= 0) return 0;
  const topEdge = scrollerRect.top + edgeThresholdPx;
  const bottomEdge = scrollerRect.bottom - edgeThresholdPx;

  if (pointerY < topEdge) {
    const t = Math.max(0, Math.min(1, (topEdge - pointerY) / edgeThresholdPx));
    return -(minSpeedPxPerSec + maxExtraPxPerSec * Math.pow(t, exponent));
  }
  if (pointerY > bottomEdge) {
    const t = Math.max(0, Math.min(1, (pointerY - bottomEdge) / edgeThresholdPx));
    return minSpeedPxPerSec + maxExtraPxPerSec * Math.pow(t, exponent);
  }
  return 0;
}

/**
 * 移动端 / 桌面端通用拖拽排序引擎（v2 Portal + GPU translate3d）：
 * - 浮层 Portal 挂载到 document.body，彻底脱离 .sheet 的 transform / backdrop-filter / overflow 包含块
 * - 纯 GPU translate3d 定位，无偏移、无裁切、无生硬歪斜
 * - 独立 Flip Token 防打断兄弟让位过渡
 * - 帧率无关非线性边缘自动滚动（越贴边越快，移开即停）
 * - 安卓 WebView non-passive touchmove 锁定防断触
 */
export function attachDragReorder({
  listEl,
  scrollEl = null,
  itemSelector = '[data-drag-item]',
  handleSelector = '[data-drag-handle]',
  excludeSelector = '[data-delete-bank], [data-export-bank]',
  statusEl = null,
  longPressMs = 220,
  edgeThresholdPx = 76,
  onCommit,
  onCancel,
} = {}) {
  if (!listEl) return null;

  const getItems = () => Array.from(listEl.querySelectorAll(itemSelector));
  const scroller = scrollEl || listEl;
  const flipTokens = new WeakMap();
  const dragScale = 1.025;

  let disposed = false;
  let active = false;
  let pointerId = null;
  let capturedEl = null;
  let pressTimer = 0;
  let pressItem = null;
  let pressStartX = 0;
  let pressStartY = 0;

  let draggedEl = null;
  let placeholderEl = null;
  let originIndex = -1;
  let originRect = null;
  let currentSlot = -1;
  let grabOffsetY = 0;
  let grabOffsetX = 0;
  let curFloatX = 0;
  let curFloatY = 0;
  let invalidZone = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let autoScrollRaf = 0;
  let lastAutoScrollTs = 0;
  let suppressClickUntil = 0;
  let settling = false;
  let settleTimer = 0;
  let touchLockAttached = false;

  const setStatus = (text, { show = true, invalid = false } = {}) => {
    if (!statusEl) return;
    statusEl.hidden = !show;
    statusEl.textContent = text || '';
    statusEl.classList.toggle('is-invalid', !!invalid);
  };

  const clearAutoScrollGlow = () => {
    scroller.classList.remove('is-autoscroll-up', 'is-autoscroll-down');
  };

  const clearPressTimer = () => {
    if (pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = 0;
    }
  };

  const stopAutoScroll = () => {
    if (autoScrollRaf) {
      cancelAnimationFrame(autoScrollRaf);
      autoScrollRaf = 0;
    }
    lastAutoScrollTs = 0;
    clearAutoScrollGlow();
  };

  const onWindowTouchMove = (e) => {
    if (active || settling) {
      e.preventDefault();
    }
  };

  const setTouchLock = (locked) => {
    if (locked) {
      scroller.classList.add('is-drag-locking');
      if (!touchLockAttached) {
        window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
        touchLockAttached = true;
      }
    } else {
      scroller.classList.remove('is-drag-locking');
      if (touchLockAttached) {
        window.removeEventListener('touchmove', onWindowTouchMove);
        touchLockAttached = false;
      }
    }
  };

  const releaseCapture = () => {
    if (capturedEl && pointerId != null) {
      try {
        capturedEl.releasePointerCapture?.(pointerId);
      } catch {
        // 忽略已失效 pointer capture
      }
    }
    capturedEl = null;
  };

  const captureSiblingRects = () => {
    const map = new Map();
    for (const el of listEl.children) {
      if (el === draggedEl || el === placeholderEl) continue;
      if (!el.matches?.(itemSelector)) continue;
      map.set(el, el.getBoundingClientRect().top);
    }
    return map;
  };

  const playFlip = (beforeMap) => {
    if (!beforeMap.size) return;
    const moved = [];
    for (const [el, prevTop] of beforeMap.entries()) {
      const nextTop = el.getBoundingClientRect().top;
      const dy = prevTop - nextTop;
      if (Math.abs(dy) < 0.5) continue;
      const token = (flipTokens.get(el) || 0) + 1;
      flipTokens.set(el, token);
      el.style.transition = 'none';
      el.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
      moved.push([el, token]);
    }
    if (!moved.length) return;
    // 强制一次重排确保起始位移生效，再统一 GPU 滑行归零
    void listEl.offsetHeight;
    requestAnimationFrame(() => {
      for (const [el, token] of moved) {
        if (flipTokens.get(el) !== token) continue;
        el.style.transition = 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = 'translate3d(0, 0, 0)';
      }
      setTimeout(() => {
        for (const [el, token] of moved) {
          if (flipTokens.get(el) !== token || el === draggedEl) continue;
          el.style.transition = '';
          el.style.transform = '';
        }
      }, 260);
    });
  };

  const insertPlaceholderAtSlot = (slotIdx, { animate = true } = {}) => {
    if (!placeholderEl) return;
    const siblings = getItems().filter((el) => el !== draggedEl);
    const clamped = Math.max(0, Math.min(siblings.length, slotIdx));
    if (clamped === currentSlot) return;

    const before = animate ? captureSiblingRects() : new Map();
    if (clamped >= siblings.length) {
      listEl.appendChild(placeholderEl);
    } else {
      listEl.insertBefore(placeholderEl, siblings[clamped]);
    }
    currentSlot = clamped;
    if (animate) playFlip(before);
  };

  const applyFloatTransform = (x, y, scale = dragScale) => {
    if (!draggedEl) return;
    curFloatX = x;
    curFloatY = y;
    draggedEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale})`;
  };

  const updateDragPosition = (clientX, clientY, { hapticOnMove = true, liftAnimate = false } = {}) => {
    if (!active || !draggedEl || !originRect) return;
    lastPointerX = clientX;
    lastPointerY = clientY;

    const dx = (clientX - pressStartX) * 0.14;
    const clampedDx = Math.max(-24, Math.min(24, dx));
    const targetX = originRect.left + clampedDx;
    const targetY = clientY - grabOffsetY;

    if (!liftAnimate) {
      applyFloatTransform(targetX, targetY, dragScale);
    }

    const zoneRect = scroller.getBoundingClientRect();
    const listRect = listEl.getBoundingClientRect();
    const bounds = {
      left: Math.min(zoneRect.left, listRect.left),
      right: Math.max(zoneRect.right, listRect.right),
      top: zoneRect.top,
      bottom: zoneRect.bottom,
    };
    const out = isOutsideDropZone(clientX, clientY, bounds, { marginX: 72, marginY: 64 });
    invalidZone = out;
    draggedEl.classList.toggle('is-invalid', out);
    placeholderEl?.classList.toggle('is-invalid', out);

    if (out) {
      clearAutoScrollGlow();
      insertPlaceholderAtSlot(originIndex, { animate: true });
      setStatus('已超出列表区 · 松手回弹到原位，顺序不变', { show: true, invalid: true });
      return;
    }

    const siblings = getItems().filter((el) => el !== draggedEl);
    const rects = siblings.map((el) => el.getBoundingClientRect());
    const nextSlot = computeDropIndex(clientY, rects);
    const changedSlot = nextSlot !== currentSlot;
    if (changedSlot) {
      insertPlaceholderAtSlot(nextSlot, { animate: true });
      if (hapticOnMove) triggerRatingHaptic('fuzzy').catch(() => {});
    }
    setStatus(`占位位置：第 ${currentSlot + 1} 项`, { show: true, invalid: false });
  };

  const stepAutoScroll = (nowMs) => {
    autoScrollRaf = 0;
    if (!active || disposed || invalidZone) {
      clearAutoScrollGlow();
      lastAutoScrollTs = 0;
      return;
    }
    if (scroller.scrollHeight <= scroller.clientHeight + 2) {
      clearAutoScrollGlow();
      lastAutoScrollTs = 0;
      return;
    }

    const dt = lastAutoScrollTs
      ? Math.min(0.05, Math.max(0.004, (nowMs - lastAutoScrollTs) / 1000))
      : 1 / 60;
    lastAutoScrollTs = nowMs;

    const sRect = scroller.getBoundingClientRect();
    const adaptiveThreshold = Math.min(84, Math.max(64, Math.min(edgeThresholdPx, sRect.height * 0.22) || edgeThresholdPx));
    const threshold = Math.max(edgeThresholdPx, adaptiveThreshold);
    const velocity = computeNonlinearScrollVelocity(lastPointerY, sRect, {
      edgeThresholdPx: threshold,
      minSpeedPxPerSec: 90,
      maxExtraPxPerSec: 960,
      exponent: 2.4,
    });

    scroller.classList.toggle('is-autoscroll-up', velocity < 0 && scroller.scrollTop > 0);
    scroller.classList.toggle(
      'is-autoscroll-down',
      velocity > 0 && scroller.scrollTop < scroller.scrollHeight - scroller.clientHeight - 1,
    );

    if (velocity !== 0) {
      const prevTop = scroller.scrollTop;
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      scroller.scrollTop = Math.max(0, Math.min(maxScroll, prevTop + velocity * dt));
      if (Math.abs(scroller.scrollTop - prevTop) > 0.05) {
        updateDragPosition(lastPointerX, lastPointerY, { hapticOnMove: false });
      }
      autoScrollRaf = requestAnimationFrame(stepAutoScroll);
    } else {
      lastAutoScrollTs = 0;
    }
  };

  const ensureAutoScroll = () => {
    if (!autoScrollRaf && active && !disposed) {
      lastAutoScrollTs = 0;
      autoScrollRaf = requestAnimationFrame(stepAutoScroll);
    }
  };

  const startDrag = (item, clientX, clientY, pId) => {
    if (disposed || active || settling || !item) return;
    const allItems = getItems();
    if (allItems.length < 2) return;

    originIndex = allItems.indexOf(item);
    if (originIndex < 0) return;

    active = true;
    pointerId = pId;
    draggedEl = item;
    originRect = item.getBoundingClientRect();
    grabOffsetY = clientY - originRect.top;
    grabOffsetX = clientX - originRect.left;
    lastPointerX = clientX;
    lastPointerY = clientY;
    invalidZone = false;
    currentSlot = originIndex;

    // 03 Placeholder：原位插入等高虚线占位框，锁住列表高度不跳动
    placeholderEl = document.createElement('div');
    placeholderEl.className = 'drag-placeholder';
    placeholderEl.style.height = `${originRect.height}px`;
    listEl.insertBefore(placeholderEl, item);

    // Portal 挂载到 document.body，彻底脱离 .sheet 的 transform / overflow / backdrop-filter 包含块
    item.style.position = 'fixed';
    item.style.left = '0';
    item.style.top = '0';
    item.style.width = `${originRect.width}px`;
    item.style.height = `${originRect.height}px`;
    item.style.transition = 'none';
    item.classList.add('is-dragging');
    document.body.appendChild(item);
    applyFloatTransform(originRect.left, originRect.top, 1);

    listEl.classList.add('is-reordering');
    setTouchLock(true);

    // 下一帧以短促平滑过渡轻盈抬起到 dragScale（无歪斜）
    const startDx = Math.max(-24, Math.min(24, (clientX - pressStartX) * 0.14));
    const startX = originRect.left + startDx;
    const startY = clientY - grabOffsetY;
    requestAnimationFrame(() => {
      if (!active || draggedEl !== item) return;
      item.style.transition = 'transform 0.14s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.16s ease, border-color 0.16s ease';
      applyFloatTransform(startX, startY, dragScale);
      setTimeout(() => {
        if (active && draggedEl === item && !settling) {
          item.style.transition = 'box-shadow 0.16s ease, border-color 0.16s ease';
        }
      }, 150);
    });

    triggerRatingHaptic('fuzzy').catch(() => {});
    setStatus(`占位位置：第 ${originIndex + 1} 项`, { show: true, invalid: false });
    updateDragPosition(clientX, clientY, { hapticOnMove: false, liftAnimate: true });
    ensureAutoScroll();
  };

  const cleanupFloatingDom = (restoreToIndex = -1) => {
    stopAutoScroll();
    setTouchLock(false);
    releaseCapture();
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = 0;
    }
    if (!draggedEl) return;
    const item = draggedEl;
    const ph = placeholderEl;
    draggedEl = null;
    placeholderEl = null;

    item.classList.remove('is-dragging', 'is-invalid');
    item.style.position = '';
    item.style.left = '';
    item.style.top = '';
    item.style.width = '';
    item.style.height = '';
    item.style.transition = '';
    item.style.transform = '';
    item.style.zIndex = '';

    if (ph?.parentNode) {
      if (restoreToIndex >= 0) {
        const siblings = getItems().filter((el) => el !== item);
        const clamped = Math.max(0, Math.min(siblings.length, restoreToIndex));
        if (clamped >= siblings.length) listEl.appendChild(item);
        else listEl.insertBefore(item, siblings[clamped]);
        ph.remove();
      } else {
        ph.replaceWith(item);
      }
    } else if (item.parentNode === document.body) {
      // 兜底保证不会把卡片遗留在 document.body 上
      listEl.appendChild(item);
    }

    listEl.classList.remove('is-reordering');
    active = false;
    pointerId = null;
    settling = false;
    originIndex = -1;
    currentSlot = -1;
    originRect = null;
    invalidZone = false;
    suppressClickUntil = Date.now() + 260;
  };

  const finishDrag = (cancelled = false) => {
    clearPressTimer();
    pressItem = null;
    if (!active || !draggedEl || settling) return;
    stopAutoScroll();
    settling = true;

    const snapBack = cancelled || invalidZone;
    const targetRect = snapBack
      ? (() => {
        insertPlaceholderAtSlot(originIndex, { animate: true });
        return placeholderEl?.getBoundingClientRect() || originRect;
      })()
      : (placeholderEl?.getBoundingClientRect() || originRect);

    draggedEl.classList.remove('is-invalid');
    draggedEl.style.transition = snapBack
      ? 'transform 0.28s cubic-bezier(0.34, 1.45, 0.64, 1), box-shadow 0.22s ease, border-color 0.18s ease'
      : 'transform 0.23s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s ease, border-color 0.18s ease';
    draggedEl.style.boxShadow = '0 2px 6px rgba(0, 0, 0, 0.06)';
    applyFloatTransform(targetRect.left, targetRect.top, 1);

    const finalSlot = currentSlot;
    const prevSlot = originIndex;

    settleTimer = setTimeout(() => {
      settleTimer = 0;
      if (disposed) return;
      if (snapBack) {
        draggedEl && (draggedEl.style.boxShadow = '');
        cleanupFloatingDom(prevSlot);
        setStatus('数据未变化，卡片已回弹到原位', { show: true, invalid: true });
        setTimeout(() => {
          if (!active && !disposed) setStatus('', { show: false });
        }, 1200);
        triggerRatingHaptic('unfamiliar').catch(() => {});
        onCancel?.({ reason: cancelled ? 'cancelled' : 'outside' });
        return;
      }

      if (draggedEl) draggedEl.style.boxShadow = '';
      cleanupFloatingDom(finalSlot);
      setStatus('', { show: false });
      const orderedIds = getItems().map((el) => el.dataset.dragId).filter(Boolean);
      if (finalSlot !== prevSlot) {
        triggerRatingHaptic('remember').catch(() => {});
        onCommit?.(orderedIds);
      }
    }, snapBack ? 280 : 230);
  };

  const detachWindowListeners = () => {
    window.removeEventListener('pointermove', onWindowMove);
    window.removeEventListener('pointerup', onWindowUp);
    window.removeEventListener('pointercancel', onWindowCancel);
  };

  const onPointerDown = (e) => {
    if (disposed || settling || active) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (excludeSelector && e.target.closest?.(excludeSelector)) return;
    const item = e.target.closest?.(itemSelector);
    if (!item || !listEl.contains(item)) return;
    if (getItems().length < 2) return;

    pressStartX = e.clientX;
    pressStartY = e.clientY;
    pressItem = item;
    pointerId = e.pointerId;

    const isHandle = Boolean(handleSelector && e.target.closest?.(handleSelector));
    if (isHandle) {
      e.preventDefault();
      try {
        listEl.setPointerCapture?.(e.pointerId);
        capturedEl = listEl;
      } catch {
        capturedEl = null;
      }
      window.addEventListener('pointermove', onWindowMove, { passive: false });
      window.addEventListener('pointerup', onWindowUp);
      window.addEventListener('pointercancel', onWindowCancel);
      startDrag(item, e.clientX, e.clientY, e.pointerId);
      return;
    }

    clearPressTimer();
    window.addEventListener('pointermove', onWindowMove, { passive: false });
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowCancel);
    pressTimer = setTimeout(() => {
      pressTimer = 0;
      if (pressItem && !disposed && !active) {
        try {
          listEl.setPointerCapture?.(pointerId);
          capturedEl = listEl;
        } catch {
          capturedEl = null;
        }
        startDrag(pressItem, pressStartX, pressStartY, pointerId);
      }
    }, longPressMs);
  };

  const onWindowMove = (e) => {
    if (pointerId != null && e.pointerId !== pointerId) return;
    if (!active) {
      const dist = Math.hypot(e.clientX - pressStartX, e.clientY - pressStartY);
      if (dist > 8) {
        clearPressTimer();
        pressItem = null;
        pointerId = null;
        detachWindowListeners();
      }
      return;
    }
    e.preventDefault();
    updateDragPosition(e.clientX, e.clientY);
    ensureAutoScroll();
  };

  const onWindowUp = (e) => {
    if (pointerId != null && e.pointerId !== pointerId) return;
    detachWindowListeners();
    if (active) finishDrag(false);
    else {
      clearPressTimer();
      releaseCapture();
      pressItem = null;
      pointerId = null;
    }
  };

  const onWindowCancel = (e) => {
    if (pointerId != null && e.pointerId !== pointerId) return;
    detachWindowListeners();
    if (active) finishDrag(true);
    else {
      clearPressTimer();
      releaseCapture();
      pressItem = null;
      pointerId = null;
    }
  };

  listEl.addEventListener('pointerdown', onPointerDown);

  return {
    isDragging: () => active || settling,
    wasRecentlyDragging: () => Date.now() < suppressClickUntil,
    destroy() {
      disposed = true;
      clearPressTimer();
      stopAutoScroll();
      detachWindowListeners();
      listEl.removeEventListener('pointerdown', onPointerDown);
      if (draggedEl) cleanupFloatingDom(originIndex);
      else setTouchLock(false);
    },
  };
}
