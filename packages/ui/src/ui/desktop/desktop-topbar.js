import { getActiveScene } from '../../core/state/engine-runtime.js';
import { applyProjectFileAccept } from '../../core/native/addon-import-client.js';
import { installTopbarStyles } from './desktop-theme-styles.js';

export function createDesktopTopbar(live, byId, undoScene, redoScene) {
  function toggleStageOverlay(overlayId) {
    const overlay = byId(overlayId);
    if (!overlay) return;
    const turningOn = !overlay.classList.contains("on");
    overlay.classList.toggle("on", turningOn);
    const isGrid = overlayId === "mcGridOverlay";
    live.appendLogMessage("[VIEW] " + (isGrid ? "Grid" : "Guide") + (turningOn ? " show" : " hide"));
    const check = document.querySelector(
      '#mcTopMenu button[data-act="' + (isGrid ? "grid" : "guide") + '"] .mc-mn-chk'
    );
    if (check) check.style.opacity = turningOn ? "1" : "0";
  }

  function openImportDialog() {
    if (byId("mc-import-back")) return;
    const backdrop = document.createElement("div");
    backdrop.id = "mc-import-back";
    backdrop.style.cssText =
      "position:fixed;inset:0;z-index:100006;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px";
    backdrop.innerHTML =
      '<div class="mc-dialog" style="max-width:440px;width:100%"><h2>Import</h2>' +
      '<div class="mc-props-sec">From file</div>' +
      '<button class="btn" type="button" id="mc-imp-file" style="width:100%;justify-content:center">Choose project file</button>' +
      '<div class="mc-props-sec">MotionCraft link</div>' +
      '<div style="display:flex;gap:6px"><input id="mc-imp-motioncraft-link" type="url" placeholder="https://example.com/project.json" style="flex:1"><button class="btn" type="button" id="mc-imp-mc-go">Open</button></div>' +
      '<div class="mc-props-sec">Google Drive link</div>' +
      '<div style="display:flex;gap:6px"><input id="mc-imp-drive" type="url" placeholder="Drive share link (project file)" style="flex:1"><button class="btn" type="button" id="mc-imp-drive-go">Fetch</button></div>' +
      '<div class="mc-props-sec">Start over</div>' +
      '<button class="btn" type="button" id="mc-imp-reset" style="width:100%;justify-content:center">Back to the sample project</button>' +
      '<div style="margin-top:14px;text-align:right"><button class="btn primary" type="button" id="mc-imp-close">Close</button></div></div>';
    document.body.appendChild(backdrop);

    backdrop.addEventListener("click", event => {
      if (event.target === backdrop) backdrop.remove();
    });
    backdrop.querySelector("#mc-imp-close").addEventListener("click", () => backdrop.remove());

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    applyProjectFileAccept(fileInput);
    fileInput.style.display = "none";
    document.body.appendChild(fileInput);
    backdrop.querySelector("#mc-imp-file").addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => {
      const files = [...fileInput.files];
      if (files.length && live.importProjectFiles) {
        live.importProjectFiles(files)
          .catch(error => live.appendLogMessage("[IMPORT] " + error.message))
          .then(() => {
            const dialog = byId("mc-import-back");
            if (dialog) dialog.remove();
          });
      }
      fileInput.remove();
    });

    backdrop.querySelector("#mc-imp-mc-go").addEventListener("click", () => {
      const value = backdrop.querySelector("#mc-imp-motioncraft-link").value.trim();
      if (!value) return;
      if (live.shareUrlEl) live.shareUrlEl.value = value;
      if (live.loadShareLink) live.loadShareLink();
    });
    backdrop.querySelector("#mc-imp-drive-go").addEventListener("click", () => {
      const value = backdrop.querySelector("#mc-imp-drive").value.trim();
      if (!value) return;
      if (live.driveUrlEl) live.driveUrlEl.value = value;
      if (live.loadDriveProject) live.loadDriveProject();
    });
    backdrop.querySelector("#mc-imp-reset").addEventListener("click", () => {
      if (typeof live.resetToSamplePreset === "function") live.resetToSamplePreset();
    });
  }

  function topbarButton(id, content, title, onClick) {
    const button = document.createElement("button");
    button.id = id;
    button.type = "button";
    button.className = "btn ghost icon";
    button.title = title;
    button.innerHTML = content;
    button.addEventListener("click", onClick);
    return button;
  }

  function installTitleEditor() {
    const titleElement = byId("sTitle");
    if (!titleElement || byId("mcTopTitleBtn")) return;
    const titleButton = document.createElement("button");
    titleButton.id = "mcTopTitleBtn";
    titleButton.type = "button";
    titleButton.textContent = titleElement.textContent || "New Project";
    titleElement.replaceWith(titleButton);

    const commitTitle = () => {
      const input = byId("mcTopTitleInput");
      const scene = getActiveScene();
      const nextTitle = (input && input.value.trim()) || (scene && scene.title) || "New Project";
      if (scene) scene.title = nextTitle;
      const button = byId("mcTopTitleBtn");
      button.textContent = nextTitle;
      button.style.display = "";
      window.__mcTitleBtn = nextTitle;
      live.scheduleProjectSave();
      live.appendLogMessage("[PROJECT] title: " + nextTitle);
    };

    titleButton.addEventListener("click", () => {
      const currentTitle = titleButton.textContent;
      titleButton.style.display = "none";
      const input = document.createElement("input");
      input.id = "mcTopTitleInput";
      input.type = "text";
      input.value = currentTitle;
      input.maxLength = 60;
      titleButton.parentNode.insertBefore(input, titleButton);
      input.focus();
      input.select();
      const finish = () => {
        commitTitle();
        input.remove();
      };
      input.addEventListener("keydown", event => {
        if (event.key === "Enter") finish();
        if (event.key === "Escape") {
          titleButton.style.display = "";
          input.remove();
        }
      });
      input.addEventListener("blur", finish);
    });
  }

  function installOverflowMenu(moreButton) {
    const menu = document.createElement("div");
    menu.id = "mcTopMenu";
    menu.innerHTML =
      '<button data-act="import"><span>Import…</span></button>' +
      '<button data-act="grid"><span class="mc-mn-chk">ᗄ</span>Grid</button>' +
      '<button data-act="guide"><span class="mc-mn-chk">ᗄ</span>Guide</button>' +
      '<div class="mc-top-sep"></div>' +
      '<button data-act="save">Save now</button>' +
      '<button data-act="settings">Settings</button>' +
      '<button data-act="home">Go home</button>';
    document.body.appendChild(menu);

    const menuActions = {
      import: () => openImportDialog(),
      grid: () => toggleStageOverlay("mcGridOverlay"),
      guide: () => toggleStageOverlay("mcGuideOverlay"),
      save: () => live.saveProjectToServer(),
      settings: () => byId("openSettings").click(),
      home: () => { location.href = "/"; }
    };
    menu.querySelectorAll("button[data-act]").forEach(button => {
      button.addEventListener("click", () => {
        menu.classList.remove("on");
        const action = menuActions[button.dataset.act];
        if (action) action();
      });
    });
    menu.querySelector('[data-act="grid"] .mc-mn-chk').style.opacity = "0";
    menu.querySelector('[data-act="guide"] .mc-mn-chk').style.opacity = "0";

    document.addEventListener("click", event => {
      const currentMenu = byId("mcTopMenu");
      if (!currentMenu || !currentMenu.classList.contains("on")) return;
      if (!event.target.closest("#mcTopMenu") && !event.target.closest("#mcTopMore")) {
        currentMenu.classList.remove("on");
      }
    });
    window.addEventListener("keydown", event => {
      const currentMenu = byId("mcTopMenu");
      if (currentMenu && event.key === "Escape") currentMenu.classList.remove("on");
    });
    return menu;
  }

  function installStageOverlays() {
    const stage = byId("stage");
    if (!stage || byId("mcGridOverlay")) return;
    const grid = document.createElement("div");
    grid.id = "mcGridOverlay";
    const guides = document.createElement("div");
    guides.id = "mcGuideOverlay";
    guides.innerHTML =
      '<i style="left:33.33%;top:0;bottom:0;width:1px"></i>' +
      '<i style="left:66.66%;top:0;bottom:0;width:1px"></i>' +
      '<i style="top:33.33%;left:0;right:0;height:1px"></i>' +
      '<i style="top:66.66%;left:0;right:0;height:1px"></i>';
    stage.append(grid, guides);
  }

  function watchSceneTitle() {
    const observer = new MutationObserver(() => {
      const scene = getActiveScene();
      const titleButton = byId("mcTopTitleBtn");
      if (!scene || !titleButton) return;
      const sceneTitle = scene.title || "New Project";
      if (titleButton.textContent !== sceneTitle && !window.__mcTitleEdit) {
        titleButton.textContent = sceneTitle;
      }
    });
    observer.observe(document.querySelector("#sTop") || document.body, {
      subtree: true,
      childList: true,
      characterData: true
    });
  }

  function initTopbar() {
    installTopbarStyles(byId);
    const actions = document.querySelector(".top-actions");
    if (!actions || byId("mcTopUndo")) return;

    const undoButton = topbarButton(
      "mcTopUndo",
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.5 15a9 9 0 1 0 2-9.5L1 10"/></svg>',
      "Cancel (Ctrl+Z)",
      () => undoScene()
    );
    const redoButton = topbarButton(
      "mcTopRedo",
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.5 15a9 9 0 1 1-2-9.5L23 10"/></svg>',
      "Repeat (Ctrl+Y)",
      () => redoScene()
    );
    const moreButton = topbarButton("mcTopMore", "⋯", "More", event => {
      event.stopPropagation();
      const menu = byId("mcTopMenu");
      if (!menu) return;
      menu.classList.toggle("on");
      const rect = moreButton.getBoundingClientRect();
      menu.style.top = rect.bottom + 8 + "px";
      menu.style.left = Math.max(8, rect.right - 210) + "px";
    });

    actions.insertBefore(moreButton, actions.querySelector("#openSettings"));
    actions.insertBefore(redoButton, moreButton);
    actions.insertBefore(undoButton, redoButton);

    installTitleEditor();
    installOverflowMenu(moreButton);
    installStageOverlays();
    watchSceneTitle();
  }

  return { initTopbar };
}
