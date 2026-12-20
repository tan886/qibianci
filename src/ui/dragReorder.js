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
 * 移动端 / 桌面端通用拖拽排序引擎，完整实现 4 种交互模式：
 * - 01 Reorder：拖起轻微抬高倾角 + FLIP 丝滑让位 + 松手落位
 * - 03 Placeholder：等高虚线占位符锁死高度不跳动 + 实时占位索引状态条
 * - 05 Auto Scroll：接近滚动容器上下边缘 48px 内平滑连续自动滚动，离开即停
 * - 06 Snap Back：拖出有效区域松手不改数据，弹簧回弹归位并给出反馈
 */
export function attachDragReorder({
  listEl,
  scrollEl = null,
  itemSelector = '[data-drag-item]',
  handleSelector = '[data-drag-handle]',
  excludeSelector = '[data-delete-bank]',
  statusEl = null,
  longPressMs = 220,
  edgeThresholdPx = 48,
  onCommit,
  onCancel,
} = {}) {
  if (!listEl) return null;

  const getItems = () => Array.from(listEl.querySelectorAll(itemSelector));
  const scroller = scrollEl || listEl;

  let disposed = false;
  let active = false;
  let pointerId = null;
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
  let invalidZone = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let autoScrollRaf = 0;
  let suppressClickUntil = 0;
  let settling = false;

  const setStatus = (text, { show = true, invalid = false } = {}) => {
    if (!statusEl) return;
    statusEl.hidden = !show;
    statusEl.textContent = text || '';
    statusEl.classList.toggle('is-invalid', !!invalid);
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
    for (const [el, prevTop] of beforeMap.entries()) {
      const nextTop = el.getBoundingClientRect().top;
      const dy = prevTop - nextTop;
      if (Math.abs(dy) < 0.5) continue;
      el.style.transition = 'none';
      el.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
    }
    // 强制重排后回零，形成平滑让位动画
    void listEl.offsetHeight;
    requestAnimationFrame(() => {
      for (const el of beforeMap.keys()) {
        el.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = 'translate3d(0, 0, 0)';
      }
      setTimeout(() => {
        for (const el of beforeMap.keys()) {
          if (el !== draggedEl) {
            el.style.transition = '';
            el.style.transform = '';
          }
        }
      }, 240);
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

  const updateDragPosition = (clientX, clientY, { hapticOnMove = true } = {}) => {
    if (!active || !draggedEl || !originRect) return;
    lastPointerX = clientX;
    lastPointerY = clientY;

    const dx = (clientX - pressStartX) * 0.16;
    const clampedDx = Math.max(-28, Math.min(28, dx));
    const top = clientY - grabOffsetY;
    draggedEl.style.left = `${(originRect.left + clampedDx).toFixed(1)}px`;
    draggedEl.style.top = `${top.toFixed(1)}px`;

    const zoneRect = scroller.getBoundingClientRect();
    const listRect = listEl.getBoundingClientRect();
    const bounds = {
      left: Math.min(zoneRect.left, listRect.left),
      right: Math.max(zoneRect.right, listRect.right),
      top: zoneRect.top,
      bottom: zoneRect.bottom,
    };
    const out = isOutsideDropZone(clientX, clientY, bounds, { marginX: 56, marginY: 48 });
    invalidZone = out;
    draggedEl.classList.toggle('is-invalid', out);
    placeholderEl?.classList.toggle('is-invalid', out);

    if (out) {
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

  const stepAutoScroll = () => {
    autoScrollRaf = 0;
    if (!active || disposed || invalidZone) return;
    if (scroller.scrollHeight <= scroller.clientHeight + 2) return;

    const sRect = scroller.getBoundingClientRect();
    let delta = 0;
    if (lastPointerY < sRect.top + edgeThresholdPx) {
      const ratio = Math.min(1, (sRect.top + edgeThresholdPx - lastPointerY) / edgeThresholdPx);
      delta = -(2 + ratio * 10);
    } else if (lastPointerY > sRect.bottom - edgeThresholdPx) {
      const ratio = Math.min(1, (lastPointerY - (sRect.bottom - edgeThresholdPx)) / edgeThresholdPx);
      delta = 2 + ratio * 10;
    }

    if (delta !== 0) {
      const prevTop = scroller.scrollTop;
      scroller.scrollTop += delta;
      if (scroller.scrollTop !== prevTop) {
        updateDragPosition(lastPointerX, lastPointerY, { hapticOnMove: false });
      }
      autoScrollRaf = requestAnimationFrame(stepAutoScroll);
    }
  };

  const ensureAutoScroll = () => {
    if (!autoScrollRaf && active && !disposed) {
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

    // 03 Placeholder：生成等高虚线占位符，防止列表跳动
    placeholderEl = document.createElement('div');
    placeholderEl.className = 'drag-placeholder';
    placeholderEl.style.height = `${originRect.height}px`;
    listEl.insertBefore(placeholderEl, item);

    // 01 Reorder：提升被拖卡片为固定定位浮层
    item.style.width = `${originRect.width}px`;
    item.style.height = `${originRect.height}px`;
    item.style.left = `${originRect.left}px`;
    item.style.top = `${originRect.top}px`;
    item.classList.add('is-dragging');
    listEl.classList.add('is-reordering');

    triggerRatingHaptic('fuzzy').catch(() => {});
    setStatus(`占位位置：第 ${originIndex + 1} 项`, { show: true, invalid: false });
    updateDragPosition(clientX, clientY, { hapticOnMove: false });
    ensureAutoScroll();
  };

  const cleanupFloatingDom = (restoreToIndex = -1) => {
    stopAutoScroll();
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

    const dx = targetRect.left - parseFloat(draggedEl.style.left || '0');
    const dy = targetRect.top - parseFloat(draggedEl.style.top || '0');

    draggedEl.classList.remove('is-invalid');
    draggedEl.style.transition = snapBack
      ? 'transform 0.26s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.2s ease'
      : 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.18s ease';
    draggedEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1) rotate(0deg)`;

    const finalSlot = currentSlot;
    const prevSlot = originIndex;

    setTimeout(() => {
      if (disposed) return;
      if (snapBack) {
        cleanupFloatingDom(prevSlot);
        setStatus('数据未变化，卡片已回弹到原位', { show: true, invalid: true });
        setTimeout(() => {
          if (!active && !disposed) setStatus('', { show: false });
        }, 1200);
        triggerRatingHaptic('unfamiliar').catch(() => {});
        onCancel?.({ reason: cancelled ? 'cancelled' : 'outside' });
        return;
      }

      cleanupFloatingDom(finalSlot);
      setStatus('', { show: false });
      const orderedIds = getItems().map((el) => el.dataset.dragId).filter(Boolean);
      if (finalSlot !== prevSlot) {
        triggerRatingHaptic('remember').catch(() => {});
        onCommit?.(orderedIds);
      }
    }, snapBack ? 260 : 200);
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

    const isHandle = !!e.target.closest?.(handleSelector);
    if (isHandle) {
      e.preventDefault();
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
        startDrag(pressItem, pressStartX, pressStartY, pointerId);
      }
    }, longPressMs);
  };

  const detachWindowListeners = () => {
    window.removeEventListener('pointermove', onWindowMove);
    window.removeEventListener('pointerup', onWindowUp);
    window.removeEventListener('pointercancel', onWindowCancel);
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
      if (active) cleanupFloatingDom(originIndex);
    },
  };
}
