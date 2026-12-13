export function createSelectionListeners(S) {
  const selectedIds = S.selectedIds;
  let longPressTimer = null;
  let pressTracking = null;
  let suppressClicksUntil = 0;
  let listenersBound = false;

  function timelineRowFromEvent(event) {
    if (!event.target || !event.target.closest) return null;
    return event.target.closest(".tl-label") || event.target.closest(".tl-block");
  }

  function stopPressTracking() {
    clearTimeout(longPressTimer);
    pressTracking = null;
  }

  function bindSelectionListeners() {
    if (listenersBound) return;
    listenersBound = true;
    S.ensureSelectionStyles();

    document.addEventListener("pointerdown", event => {
      const row = timelineRowFromEvent(event);
      const id = row && row.dataset && row.dataset.key;
      if (!id) return;
      pressTracking = { id, x: event.clientX, y: event.clientY, moved: false };
      clearTimeout(longPressTimer);
      longPressTimer = setTimeout(() => {
        if (pressTracking && pressTracking.id === id && !pressTracking.moved) {
          suppressClicksUntil = Date.now() + 1600;
          S.toggleSelection(id);
        }
      }, 420);
    }, true);

    document.addEventListener("pointermove", event => {
      if (!pressTracking) return;
      const distance = Math.abs(event.clientX - pressTracking.x) + Math.abs(event.clientY - pressTracking.y);
      if (distance > 6) pressTracking.moved = true;
    }, true);

    document.addEventListener("pointerup", stopPressTracking, true);
    document.addEventListener("pointercancel", stopPressTracking, true);

    document.addEventListener("click", event => {
      if (Date.now() < suppressClicksUntil && event.target.closest) {
        const suppressedTarget = event.target.closest(".tl-eye") || event.target.closest(".tl-thumb");
        if (suppressedTarget) {
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();
        }
      }
      if (!selectedIds.size || !event.target.closest) return;
      if (event.target.closest("#mcMultiBar, #mc-navbar-select, #mc-select-bottom-bar")) return;

      const row = timelineRowFromEvent(event);
      if (row && row.dataset && row.dataset.key) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        S.toggleSelection(row.dataset.key);
        return;
      }
    }, true);

    document.addEventListener("keydown", event => {
      if (!selectedIds.size) return;
      const target = event.target;
      const tagName = target && target.tagName;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(tagName) || (target && target.isContentEditable)) return;
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        S.deleteSelectedLayers();
      }
    }, true);
  }

  return { bindSelectionListeners };
}
