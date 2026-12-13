"use strict";

// Markup for all dialogs (settings, lightbox, media picker, audio
// problems, layer details) that used to live in index.html. Loaded
// synchronously where the dialogs belong, replacing the #dialogMount
// placeholder before main.js (a module, runs later) touches the DOM, so
// the dialogs stay direct children of body with identical id/class.

(() => {
  const mount = document.getElementById("dialogMount");
  const tpl = document.createElement("template");
  tpl.innerHTML = `
  <dialog aria-labelledby="settingsTitle" id="settingsDlg">
    <div class="dlg-head">
      <svg class="i"><use href="#i-sliders"/></svg>
      <h2 id="settingsTitle">Settings</h2>
      <button aria-label="Close" class="btn ghost icon" data-close type="button">
        <svg class="i"><use href="#i-x"/></svg>
      </button>
    </div>
    <div class="dlg-body">
      <div class="card">
        <div class="card-head"><h2>Preview render quality</h2></div>
        <select aria-label="Render quality" id="quality">
          <option value="270">270p (fastest)</option>
          <option selected value="360">360p (default)</option>
          <option value="480">480p</option>
          <option value="640">640p</option>
          <option value="960">960p (heavy)</option>
        </select>
        <div class="status-box" id="resLabel">-</div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Performance</h2></div>
        <label class="field">Target FPS
          <select id="fpsTarget">
            <option value="60">60 (smooth)</option>
            <option selected value="30">30 (efficient)</option>
            <option value="24">24</option>
            <option value="15">15 (lightest)</option>
            <option value="custom">Custom...</option>
          </select>
        </label>
        <label class="field" id="fpsCustomRow" style="display:none">Custom FPS
          <input id="fpsCustom" inputmode="numeric" max="120" min="1" step="1" type="number" value="45">
        </label>
        <label class="check">
          <input checked id="autoQuality" type="checkbox">
          <span>Lower quality automatically when lagging</span>
        </label>
        <label class="check">
          <input checked id="fxToggle" type="checkbox">
          <span>Run effects</span>
        </label>
        <label class="check">
          <input id="debugModeToggle2" type="checkbox">
          <span><b>Rendering Debug Mode (Inspector)</b></span>
        </label>
      </div>
      <div class="card">
        <div class="card-head"><h2>Renderer Configuration</h2></div>
        <div class="hint">All engine knobs. Those marked "requires reload" are saved and applied after a refresh.</div>
        <div id="engineRows"></div>
        <button class="btn sm" id="engineReset" type="button">
          <svg class="i sm"><use href="#i-restart"/></svg>Restore defaults
        </button>
        <div class="status-box" id="engineHint">-</div>
      </div>
      <div class="card" id="expPanel">
        <div class="card-head"><h2>Experimental (risky)</h2></div>
        <div class="hint">Off by default. When off, renderer behavior is exactly as usual. When anything is active, render/export results may differ and are marked in the log.</div>
        <label class="check">
          <input id="exp-enabled" type="checkbox">
          <span><b>Enable experimental mode</b></span>
        </label>
        <div id="expRows"></div>
        <div class="hint">Effect categories (number = effect count in this scene)</div>
        <div id="expCats"></div>
        <div class="hint">Preset</div>
        <div class="row">
          <button class="btn sm" id="expPresetSafe" type="button">Safe</button>
          <button class="btn sm" id="expPresetFast" type="button">Fast</button>
          <button class="btn sm" id="expPresetExtreme" type="button">Extreme</button>
          <button class="btn sm" id="expPresetProfile" type="button">Profile</button>
        </div>
        <div class="row">
          <button class="btn sm" id="expProfCopy" type="button">Copy profile</button>
          <button class="btn sm" id="expProfReset" type="button">Reset profile</button>
          <button class="btn sm" id="expReset" type="button">Reset experiments</button>
        </div>
        <div class="status-box" id="expHint">-</div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Keyboard shortcuts</h2></div>
        <div class="hint">Active on desktop, when the cursor is not in an input field.</div>
        <table class="li-table" id="shortcutRows"></table>
      </div>
      <div class="card">
        <div class="card-head"><h2>Render info</h2></div>
        <div class="status-box" id="status">-</div>
        <div class="status-box" id="perfLabel">fps - | frame -</div>
      </div>
      <div class="card">
        <div class="card-head">
          <h2>Log</h2>
          <button class="btn sm" id="copyLogBtn" type="button">Copy log</button>
        </div>
        <div id="log"></div>
      </div>
    </div>
  </dialog>
  <dialog aria-labelledby="lightboxTitle" id="lightbox">
    <div class="dlg-head">
      <h2 id="lightboxTitle">Preview</h2>
      <button aria-label="Close" class="btn ghost icon" data-close type="button">
        <svg class="i"><use href="#i-x"/></svg>
      </button>
    </div>
    <div class="dlg-body" id="lightboxBody"></div>
  </dialog>
  <dialog aria-labelledby="mediaPickerTitle" id="mediaPickerDlg">
    <div class="dlg-head">
      <h2 id="mediaPickerTitle">Replace media</h2>
      <button aria-label="Close" class="btn ghost icon" data-close type="button">
        <svg class="i"><use href="#i-x"/></svg>
      </button>
    </div>
    <div class="dlg-body">
      <div class="hint">Tap one of the media items below to assign it to this slot.</div>
      <div class="gallery" id="mediaPickerGrid"></div>
    </div>
  </dialog>
  <dialog aria-labelledby="audioProblemTitle" id="audioProblemDlg">
    <div class="dlg-head">
      <h2 id="audioProblemTitle">Audio could not be processed</h2>
    </div>
    <div class="dlg-body">
      <div class="hint" id="audioProblemIntro"></div>
      <div class="mono" id="audioProblemList" style="white-space:pre-wrap;word-break:break-word"></div>
      <button class="btn primary block" hidden id="audioProblemPartial" type="button">Continue, skip failed tracks</button>
      <button class="btn block" id="audioProblemNoAudio" type="button">Export without audio</button>
      <button class="btn ghost block" id="audioProblemCancel" type="button">Cancel</button>
    </div>
  </dialog>
  <dialog aria-labelledby="layerDetailsTitle" id="layerDetailsDlg">
    <div class="dlg-head">
      <h2 id="layerDetailsTitle">Layer</h2>
      <button aria-label="Close" class="btn ghost icon" data-close type="button">
        <svg class="i"><use href="#i-x"/></svg>
      </button>
    </div>
    <div class="dlg-body">
      <div class="hint">Layer data from the project.</div>
      <pre id="layerDetailsBody" style="white-space:pre-wrap;word-break:break-word;max-height:60vh;overflow:auto;font-size:11px;margin:0"></pre>
    </div>
  </dialog>
  `;
  mount.replaceWith(tpl.content);
  document.currentScript.remove();
})();
