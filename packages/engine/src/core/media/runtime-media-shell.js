import { sharedRuntimeState } from '../state/runtime-shared.js';

export function initRuntimeMediaShell(ctx) {
  const state = sharedRuntimeState;
  const byId = (id) => document.getElementById(id);
  const fitPreviewStage = (...args) => ctx.fitPreviewStage(...args);
  const waitNextFrame = (...args) => ctx.waitNextFrame(...args);

  function syncRangeFill(input) {
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const percent = (Number(input.value) - min) / ((max - min) || 1) * 100;
    input.style.setProperty("--pct", Math.max(0, Math.min(100, percent)) + "%");
  }

  function activateTab(tabName) {
    if (!ctx.tabPanes[tabName]) tabName = "project";
    if (tabName === "layer" && ctx.wideLayoutQuery.matches) tabName = "project";
    ctx.activeTabName = tabName;
    for (const [name, pane] of Object.entries(ctx.tabPanes)) {
      if (name === "layer" && ctx.wideLayoutQuery.matches) continue;
      pane.classList.toggle("active", name === tabName);
    }
    for (const button of ctx.tabButtons) {
      const isActive = button.dataset.tab === tabName;
      button.classList.toggle("active", isActive);
      button.setAttribute("aria-selected", isActive ? "true" : "false");
    }
    ctx.panesEl.scrollTop = 0;
    if (tabName === "layer") requestAnimationFrame(() => state.refreshTimelineLayout());
  }

  for (const button of ctx.tabButtons) {
    button.addEventListener("click", () => activateTab(button.dataset.tab));
  }

  function placeLayerPane() {
    const layerPane = ctx.tabPanes.layer;
    if (ctx.wideLayoutQuery.matches) {
      if (layerPane.parentElement !== ctx.timelineDockEl) ctx.timelineDockEl.appendChild(layerPane);
      layerPane.classList.add("active");
      if (ctx.activeTabName === "layer") activateTab("project");
    } else {
      if (layerPane.parentElement !== ctx.panesEl) ctx.panesEl.appendChild(layerPane);
      layerPane.classList.toggle("active", ctx.activeTabName === "layer");
    }
    fitPreviewStage();
    requestAnimationFrame(() => {
      if (ctx.scene) state.refreshTimelineLayout();
    });
  }

  function appendLog(message) {
    const stamp = new Date().toISOString().slice(11, 23);
    const line = `[${stamp}] ${message}`;
    ctx.logLines.push(line);
    if (ctx.logLines.length > 400) ctx.logLines.shift();
    ctx.logEl.textContent = ctx.logLines.join("\n");
    ctx.logEl.scrollTop = ctx.logEl.scrollHeight;
    console.log(line);
  }

  byId("copyLogBtn")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const text = ctx.logLines.join("\n");
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {}
    if (!copied) {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
      textarea.remove();
    }
    const originalText = button.textContent;
    button.textContent = copied ? "Copied ✓" : "Copy failed";
    setTimeout(() => {
      button.textContent = originalText;
    }, 1500);
  });

  function renderBusyOverlay() {
    const tasks = [...ctx.busyTasks.values()];
    ctx.busyActive = tasks.length > 0;
    const visible = ctx.busyActive || !!ctx.busyErrorText;
    ctx.busyOverlayEl.hidden = !visible;
    ctx.busyOverlayEl.classList.toggle("error", !!ctx.busyErrorText);
    if (ctx.busyErrorText) {
      ctx.busyLabelEl.textContent = "Failed";
      ctx.busyDetailEl.textContent = ctx.busyErrorText;
    } else if (tasks.length) {
      const currentTask = tasks[tasks.length - 1];
      ctx.busyLabelEl.textContent = currentTask.label;
      const earlierTasks = tasks.slice(0, -1).map((task) => "• " + task.label + (task.detail ? ": " + task.detail : ""));
      ctx.busyDetailEl.textContent = [currentTask.detail, ...earlierTasks].filter(Boolean).join("\n");
    } else {
      ctx.busyDetailEl.textContent = "";
    }
    ctx.busyDismissEl.hidden = !(ctx.busyErrorText || ctx.busyTasks.has("video"));
    ctx.busyDismissEl.textContent = ctx.busyErrorText ? "Close message" : "Play without waiting";
    ctx.playEl.disabled = ctx.busyActive;
    ctx.playEl.title = ctx.busyActive ? "Wait for loading to finish" : "";
    ctx.exportStartEl.disabled = ctx.busyActive || ctx.exportRunning;
    ctx.seekEl.disabled = ctx.busyActive;
    if (ctx.busyActive && ctx.playing) {
      ctx.resumePlaybackAfterBusy = true;
      state.setPlaying(false);
      appendLog("[LOAD] Playback stopped because loading is still in progress.");
    }
    if (!ctx.busyActive && !ctx.busyErrorText && ctx.resumePlaybackAfterBusy && ctx.scene) {
      ctx.resumePlaybackAfterBusy = false;
      state.setPlaying(true);
    }
  }

  function startBusyTask(key, label) {
    ctx.busyTasks.set(key, { label, detail: "", startedAt: Date.now() });
    appendLog(`[LOAD] start ${key}: ${label}`);
    renderBusyOverlay();
  }

  function updateBusyTask(key, label, detail = "") {
    const task = ctx.busyTasks.get(key);
    if (!task) return;
    task.label = label;
    task.detail = detail;
    ctx.busyTasks.delete(key);
    ctx.busyTasks.set(key, task);
    if (detail) appendLog(`[LOAD] ${key}: ${label} ${detail}`);
    renderBusyOverlay();
  }

  function finishBusyTask(key) {
    const task = ctx.busyTasks.get(key);
    if (task) {
      const elapsed = Date.now() - (task.startedAt || Date.now());
      appendLog(`[LOAD] done ${key}: ${task.label} (${elapsed}ms)`);
    }
    if (ctx.busyTasks.delete(key)) renderBusyOverlay();
  }

  function showBusyError(error) {
    appendLog(`[LOAD] error: ${error || "unknown error"}`);
    ctx.busyErrorText = String(error || "unknown error");
    if (ctx.playing) state.setPlaying(false);
    renderBusyOverlay();
  }

  ctx.busyDismissEl.addEventListener("click", () => {
    if (ctx.busyErrorText) {
      ctx.busyErrorText = "";
      renderBusyOverlay();
      return;
    }
    ctx.skipVideoWait = true;
    for (const video of state.listVideoElements()) {
      if (video.readyState < 2) state.timedOutVideoElements.add(video);
    }
    ctx.resumePlaybackAfterBusy = true;
    finishBusyTask("video");
  });

  async function runWithBusyIndicator(key, label, task) {
    startBusyTask(key, label);
    try {
      await waitNextFrame();
      return await task();
    } finally {
      finishBusyTask(key);
    }
  }

  return {
    syncRangeFill,
    activateTab,
    placeLayerPane,
    appendLog,
    startBusyTask,
    updateBusyTask,
    finishBusyTask,
    showBusyError,
    runWithBusyIndicator,
  };
}
