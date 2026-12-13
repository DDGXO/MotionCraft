"use strict";

// Side panel markup (Project, Media, Audio, Layer, Export tabs) that
// used to live in index.html. Loaded synchronously right after #panes
// and fills #panes before main.js (a module, runs later) touches the
// DOM, so id/class and DOM order are exactly as before.

(() => {
  const panes = document.getElementById("panes");
  panes.innerHTML = `
        <section class="pane active" id="pane-project">
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-file"/></svg>
              <h2>Project</h2>
            </div>
            <label class="drop">
              <svg class="i"><use href="#i-upload"/></svg>
              <span class="drop-title" id="projectBtnTxt">Select project file</span>
              <span class="drop-sub">You can select 2 files at once (project + companion project). Files can also be dragged onto this screen.</span>
              <input accept=".json,.mcproject,.mctemplate,application/json" hidden id="impProject" multiple type="file">
            </label>
            <label class="field" id="impPickRow" style="display:none">Preset to play
              <select id="impPick"></select>
            </label>
            <div class="status-box" id="impState">Select a project file to start</div>
            <button class="btn sm" id="impReset" type="button">
              <svg class="i sm"><use href="#i-restart"/></svg>Back to sample project
            </button>
          </div>
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-link"/></svg>
              <h2>Load from MotionCraft link</h2>
            </div>
            <div class="url-row">
              <input aria-label="MotionCraft link" autocapitalize="off" id="urlShare" inputmode="url" placeholder="https://example.com/project.json or /project/..." spellcheck="false" type="url">
              <button class="btn" id="urlShareGo" type="button">Load</button>
            </div>
            <label class="field" id="urlSharePickRow" style="display:none">Project from package
              <select id="urlSharePick"></select>
            </label>
            <div class="status-box" id="urlShareState">No project yet</div>
            <div class="hint">Links containing a MotionCraft project load directly. External preset links and files need the bundled preset support addon installed.</div>
          </div>
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-download"/></svg>
              <h2>Load project from Google Drive</h2>
            </div>
            <div class="url-row">
              <input aria-label="Google Drive link" autocapitalize="off" id="urlDrive" inputmode="url" placeholder="https://drive.google.com/file/d/ID/view?usp=drivesdk" spellcheck="false" type="url">
              <button class="btn" id="urlDriveGo" type="button">Load</button>
            </div>
            <div class="status-box" id="urlDriveState">No project yet</div>
            <div class="hint">For project files shared on Drive with "Anyone with the link" access. Preset media files (photo/video/audio) still have to be added yourself.</div>
          </div>
        </section>
        <section class="pane" id="pane-media">
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-image"/></svg>
              <h2>Project media slots</h2>
              <span class="sub" id="slotCount"></span>
            </div>
            <div class="hint">Each slot has a <b>Replace media</b> button, tap it, then pick a photo/video from the gallery by its thumbnail. No media of your own yet? Import it first via "Media gallery" below.</div>
            <div class="stack" id="mediaRows">-</div>
          </div>
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-layers"/></svg>
              <h2>Media gallery</h2>
              <span class="sub" id="galleryCount"></span>
            </div>
            <label class="btn primary block">
              <svg class="i sm"><use href="#i-plus"/></svg>
              <span id="photoBtnTxt">Add photo, video, or audio</span>
              <input accept="image/*,video/*,audio/*" hidden id="impPhoto" multiple type="file">
            </label>
            <div class="hint">New media is added to the gallery without overwriting existing items. Added audio goes to the Audio tab.</div>
            <div class="gallery" id="photoGallery">
              <div class="empty">Loading gallery…</div>
            </div>
          </div>
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-expand"/></svg>
              <h2>Display size</h2>
            </div>
            <label class="field">
              <span class="label-row">
                <span>Photo scale</span>
                <span class="val" id="scaleLabel">1.00x</span>
              </span>
              <span class="range-row">
                <input id="scale" max="2.5" min="0.5" step="0.05" type="range" value="1">
                <button aria-label="Reset photo scale" class="range-reset" data-default="1" data-reset="scale" title="Back to 1.00x" type="button">
                  <svg class="i sm"><use href="#i-restart"/></svg>
                </button>
              </span>
            </label>
            <label class="field">Layer box size
              <select id="sizeScale">
                <option selected value="auto">Automatic x2 (MotionCraft default)</option>
                <option value="1">1x = full span</option>
                <option value="2">x2 = half span</option>
              </select>
            </label>
          </div>
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-sliders"/></svg>
              <h2>Visual Debug Mode</h2>
            </div>
            <label class="check">
              <input id="debugModeToggle" type="checkbox">
              <span>Show Layer Borders (Debug Mode)<small>All visible layers = GREEN, selected layer = RED. Not included in export.</small></span>
            </label>
          </div>
        </section>
        <section class="pane" id="pane-audio">
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-music"/></svg>
              <h2>Scene audio tracks</h2>
            </div>
            <div class="hint">Audio tracks from the project. Select an audio file for each slot or upload a new one.</div>
            <div class="stack" id="audioRows">
              <div class="empty">Loading audio...</div>
            </div>
          </div>
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-sliders"/></svg>
              <h2>Synchronization</h2>
            </div>
            <div class="status-box" id="audioState">audio: -</div>
            <div class="status-box warn" id="syncState">sync: -</div>
            <button class="btn sm" id="rateAuto" type="button">Match audio speed to project</button>
            <label class="field">
              <span class="label-row">
                <span>Audio speed</span>
                <span class="val" id="rateLabel">1.000x</span>
              </span>
              <span class="range-row">
                <input id="rate" max="1.5" min="0.5" step="0.001" type="range" value="1">
                <button aria-label="Reset audio speed" class="range-reset" data-default="1" data-reset="rate" title="Back to 1.000x" type="button">
                  <svg class="i sm"><use href="#i-restart"/></svg>
                </button>
              </span>
            </label>
            <label class="check">
              <input checked id="pitchKeep" type="checkbox">
              <span>Keep pitch</span>
            </label>
            <label class="field">
              <span class="label-row">
                <span>Shift image relative to audio</span>
                <span class="val" id="offsetLabel">0 ms</span>
              </span>
              <span class="range-row">
                <input id="offset" max="5000" min="-5000" step="5" type="range" value="0">
                <button aria-label="Reset audio shift" class="range-reset" data-default="0" data-reset="offset" title="Back to 0 ms" type="button">
                  <svg class="i sm"><use href="#i-restart"/></svg>
                </button>
              </span>
            </label>
            <label class="check">
              <input checked id="videoAudioMute" type="checkbox">
              <span>Play sound from video layers<small>Off = all video layers are muted (hidden video layers are still treated as audio-only)</small></span>
            </label>
          </div>
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-link"/></svg>
              <h2>Audio from TikTok</h2>
            </div>
            <div class="url-row">
              <input aria-label="TikTok link" autocapitalize="off" id="urlTiktok" inputmode="url" placeholder="https://vt.tiktok.com/..." spellcheck="false" type="url">
              <button class="btn" id="urlTiktokGo" type="button">Load</button>
            </div>
            <div class="status-box" id="urlTiktokState">No media yet</div>
          </div>
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-download"/></svg>
              <h2>Audio from Google Drive</h2>
            </div>
            <div class="url-row">
              <input aria-label="Google Drive link for audio" autocapitalize="off" id="urlDriveAudio" inputmode="url" placeholder="https://drive.google.com/file/d/ID/view?usp=drivesdk" spellcheck="false" type="url">
              <button class="btn" id="urlDriveAudioGo" type="button">Load</button>
            </div>
            <div class="status-box" id="urlDriveAudioState">No audio yet</div>
            <div class="hint">For <b>mp3 / m4a / wav / ogg</b> files (or videos whose sound is extracted) shared on Drive with "Anyone with the link" access. The audio is used for both preview and export.</div>
          </div>
        </section>
        <section class="pane" id="pane-layer">
          <div class="tl-toolbar">
            <h2>Layer</h2>
            <span class="tl-count" id="layers-count"></span>
            <button class="btn sm" hidden id="tl-groups" type="button">Expand All Groups</button>
            <button class="btn sm" id="tl-bm" title="Add/remove marker at current position (shortcut B)" type="button">&#9873; Marker</button>
            <button aria-label="Go to previous marker" class="btn sm icon" id="tl-bm-prev" title="Go to previous marker" type="button">&#8249;</button>
            <button aria-label="Go to next marker" class="btn sm icon" id="tl-bm-next" title="Go to next marker (B)" type="button">&#8250;</button>
            <button class="btn sm" id="tl-bm-sets" title="Bookmark sets: save, restore, and merge named bookmark sets" type="button">Sets</button>
            <div class="tl-zoomctl">
              <button aria-label="Scroll to current position" class="btn sm icon" id="tl-here" title="Scroll timeline to current position" type="button">
                <svg class="i sm"><use href="#i-expand"/></svg>
              </button>
              <button aria-label="Zoom timeline out" class="btn sm icon" id="tl-zoom-out" type="button">
                <svg class="i sm"><use href="#i-minus"/></svg>
              </button>
              <input aria-label="Zoom timeline" id="tl-zoom" max="20" min="0.2" step="0.1" type="range" value="3">
              <button aria-label="Zoom timeline in" class="btn sm icon" id="tl-zoom-in" type="button">
                <svg class="i sm"><use href="#i-plus"/></svg>
              </button>
              <span class="tl-zoom-label" id="tl-zoom-label">3.0x</span>
              <button class="btn sm" id="tl-fit" type="button">Fit screen</button>
            </div>
          </div>
          <div class="tl-main">
            <div id="scene-tree-panel">
              <div class="scene-tree-header">
                <span id="scene-tree-breadcrumb">Project</span>
                <button class="btn sm" id="scene-tree-up" style="display:none" type="button">↩ Up</button>
              </div>
              <div id="scene-tree-list"></div>
            </div>
            <div id="timeline-wrap">
              <div id="timeline-body">
                <div id="timeline-inner">
                  <div id="timeline-ruler">
                    <div class="tl-corner">Layer</div>
                    <canvas height="26" id="timeline-ruler-canvas" width="10"></canvas>
                    <div id="tl-cap"></div>
                  </div>
                  <div id="timeline-tracks">
                    <div class="empty">Load a project first</div>
                  </div>
                  <div id="tl-playhead"></div>
                </div>
              </div>
            </div>
            <div class="card" id="layer-info">
              <div class="empty">Tap a layer block to see its details and media preview.</div>
            </div>
          </div>
          <div class="legend">
            <span><i style="background:#e8e8e8"></i>Image</span>
            <span><i style="background:#c4c4c4"></i>Video</span>
            <span><i style="background:#a0a0a0"></i>Audio</span>
            <span><i style="background:#7d7d7d"></i>Text</span>
            <span><i style="background:#5c5c5c"></i>Shape</span>
            <span><i style="background:#3d3d3d"></i>Scene</span>
          </div>
        </section>
        <section class="pane" id="pane-export">
          <div class="card">
            <div class="card-head">
              <svg class="i"><use href="#i-film"/></svg>
              <h2>Export MP4 video</h2>
              <button aria-label="Close" class="btn ghost icon sm" id="sExportClose" type="button">
                <svg class="i"><use href="#i-x"/></svg>
              </button>
            </div>
            <div class="grid2">
              <label class="field">Resolution
                <select id="expRes">
                  <optgroup label="Efficient">
                    <option value="270">270p (efficient)</option>
                    <option value="360">360p</option>
                    <option value="480">480p</option>
                  </optgroup>
                  <optgroup label="Standard">
                    <option selected value="720">720p (HD)</option>
                    <option value="960">960p</option>
                    <option value="1080">1080p (Full HD)</option>
                  </optgroup>
                  <optgroup label="High - needs a powerful phone/GPU">
                    <option value="1440">1440p (2K)</option>
                    <option value="2160">2160p (4K UHD)</option>
                    <option value="2880">2880p (5K)</option>
                    <option value="4320">4320p (8K UHD)</option>
                  </optgroup>
                  <option value="same">Same as preview</option>
                </select>
              </label>
              <label class="field">FPS
                <select id="expFps">
                  <option value="24">24</option>
                  <option selected value="30">30</option>
                  <option value="60">60</option>
                  <option value="custom">Custom...</option>
                </select>
              </label>
            </div>
            <label class="field" id="expFpsCustomRow" style="display:none">Export FPS (1-120)
              <input id="expFpsCustom" inputmode="numeric" max="120" min="1" step="1" type="number" value="45">
            </label>
            <label class="field s-hide">Video codec
              <select id="expCodec">
                <option selected value="h264">H.264 (most compatible)</option>
                <option value="h265">H.265 / HEVC (via FFmpeg, not currently recommended)</option>
              </select>
            </label>
            <div class="hint s-hide" id="expCodecHint">H.265 always uses FFmpeg WASM (fallback) and requires playback on a device that supports HEVC.</div>
            <div class="hint s-hide" id="expResHint">Resolutions above 1080p are much heavier: export time can multiply and phone GPUs often reject sizes above the texture limit (lowered automatically).</div>
            <div class="grid2">
              <label class="field">
                <span class="label-row">
                  <span>Video Quality</span>
                  <span class="val" id="expBitrateLabel">Clear</span>
                </span>
                <span class="range-row">
                  <input id="expBitrate" max="2" min="0.035" step="0.001" type="range" value="0.5">
                  <button aria-label="Reset video quality" class="range-reset" data-default="0.5" data-reset="expBitrate" title="Back to Clear" type="button">
                    <svg class="i sm"><use href="#i-restart"/></svg>
                  </button>
                </span>
              </label>
              <label class="field s-hide">Audio Export
                <select id="expAudioSr">
                  <option selected value="auto">Auto / Compatible (Fallback)</option>
                  <option value="48000">AAC 48.0 kHz</option>
                  <option value="44100">AAC 44.1 kHz (Widely Standard)</option>
                  <option value="32000">AAC 32.0 kHz</option>
                </select>
              </label>
            </div>
            <div class="field s-hide" style="gap:4px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span>Start export from</span>
                <span id="expStartSecLabel" style="font-variant-numeric:tabular-nums;color:var(--accent);">0.0 s</span>
                <button aria-label="Reset to start" class="range-reset" id="expStartReset" type="button">
                  <svg class="i sm"><use href="#i-restart"/></svg>
                </button>
              </div>
              <input id="expStartSec" max="100" min="0" step="0.1" type="range" value="0">
            </div>
            <div class="field s-hide" style="gap:4px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span>Until</span>
                <span id="expEndSecLabel" style="font-variant-numeric:tabular-nums;color:var(--accent);">full</span>
                <button aria-label="Reset to end" class="range-reset" id="expEndReset" type="button">
                  <svg class="i sm"><use href="#i-restart"/></svg>
                </button>
              </div>
              <input id="expEndSec" max="100" min="0" step="0.1" type="range" value="100">
            </div>
            <div class="grid2">
              <button class="btn primary" id="expStart" type="button">
                <svg class="i sm"><use href="#i-film"/></svg>Start export
              </button>
              <button class="btn" id="expCancel" type="button">
                <svg class="i sm"><use href="#i-x"/></svg>Cancel
              </button>
            </div>
            <progress id="expBar" max="1" value="0"></progress>
            <div class="status-box" id="expStats">Ready, select resolution and FPS</div>
            <div id="expResult"></div>
          </div>
        </section>
      `;
  document.currentScript.remove();
})();
