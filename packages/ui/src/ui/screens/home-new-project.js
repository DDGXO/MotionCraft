import { calcDimensions } from '../shared/dom-formatting.js';
import { mcInternal } from '../shared/ui-store.js';
import { enterEditor, freshProjectRoute, syncEditorTitle } from './home-navigation.js';
import { projectFileAccept } from '../../core/native/addon-import-client.js';

function pickOne(container, selector) {
  container.querySelectorAll(selector).forEach((choice) => {
    choice.addEventListener('click', () => {
      container.querySelectorAll(selector).forEach((other) => other.classList.remove('active'));
      choice.classList.add('active');
    });
  });
}

function modalErrorBox(input) {
  let box = document.getElementById('mc-modal-import-error');
  if (box) return box;
  box = document.createElement('div');
  box.id = 'mc-modal-import-error';
  box.style.cssText = 'color:#ff6b6b;font-size:11px;line-height:1.4;margin-top:8px;background:rgba(255,107,107,0.1);border:1px solid rgba(255,107,107,0.25);border-radius:6px;padding:8px 10px;white-space:pre-wrap;display:none;';
  input.parentElement.parentElement.appendChild(box);
  return box;
}

async function importFromModal(backdrop, button, input) {
  const link = input.value.trim();
  if (!link) return;
  const errorBox = modalErrorBox(input);
  errorBox.style.display = 'none';
  errorBox.textContent = '';
  const idleLabel = button.textContent;
  button.disabled = true;
  button.textContent = 'Loading...';
  try {
    if (!window.MC?.loadPreset) return;
    freshProjectRoute();
    await window.MC.loadPreset(link);
    backdrop.classList.remove('open');
    enterEditor();
    syncEditorTitle('Imported Preset');
    mcInternal.fitCanvas?.();
    mcInternal.scheduleProjectSave?.();
  } catch (error) {
    errorBox.textContent = error.message || 'Failed to open the MotionCraft link.';
    errorBox.style.display = 'block';
  } finally {
    button.disabled = false;
    button.textContent = idleLabel;
  }
}

async function chooseProjectFile(backdrop) {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = await projectFileAccept().catch(() => '.json,application/json');
  picker.addEventListener('change', async () => {
    const file = picker.files[0];
    if (!file) return;
    backdrop.classList.remove('open');
    enterEditor();
    if (!window.MC?.loadPreset) return;
    freshProjectRoute();
    await window.MC.loadPreset(file);
    syncEditorTitle(file.name.replace(/\.[^/.]+$/, ''));
    mcInternal.fitCanvas?.();
    mcInternal.scheduleProjectSave?.();
  });
  picker.click();
}

const backgroundValues = {
  '#000000': '000000ff',
  '#ffffff': 'ffffffff',
  '#808080': '808080ff',
  transparent: '00000000',
};

async function createProject(backdrop) {
  const title = document.getElementById('mc-new-proj-title')?.value.trim() || 'New Project';
  const aspect = backdrop.querySelector('.mc-aspect-card.active')?.dataset.aspect || '9:16';
  const resolution = document.getElementById('mc-new-proj-res')?.value || '720';
  const { w: width, h: height } = calcDimensions(aspect, resolution);
  const frameRate = Number.parseInt(document.getElementById('mc-new-proj-fps')?.value, 10) || 30;
  const background = backdrop.querySelector('.mc-color-swatch.active')?.dataset.color || '#000000';
  const backgroundHex = backgroundValues[background] || '000000ff';
  backdrop.classList.remove('open');

  const project = mcInternal.blankProjectDocument({
    name: title,
    width,
    height,
    fps: frameRate,
    durationMs: 5000,
    backgroundHex,
  });
  const projectId = freshProjectRoute();
  try {
    await fetch(`/api/project/${projectId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: projectId, name: title, project, width, height, fps: frameRate, uploads: [] }),
    });
  } catch {}
  if (window.MC?.loadPreset) {
    await window.MC.loadPreset(new File(
      [JSON.stringify(project, null, 2)],
      `${title}.json`,
      { type: 'application/json' },
    ));
  }
  enterEditor();
  const titleField = document.getElementById('mc-project-title');
  if (titleField) titleField.value = title;
  mcInternal.fitCanvas?.();
}

function buildNewProjectModal() {
  const backdrop = document.createElement('div');
  backdrop.id = 'mc-new-project-backdrop';
  backdrop.innerHTML = `
    <div id="mc-new-project-card">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <span style="font-size:16px;font-weight:700;color:#fff;">Create Project</span>
        <button id="mc-new-proj-close" class="mc-new-proj-close" aria-label="Close">&times;</button>
      </div>
      <div class="mc-new-proj-body">
      <div class="mc-new-proj-preview"><div id="mc-new-proj-preview-box"></div><span id="mc-new-proj-preview-label">9:16</span></div>
      <div class="mc-new-proj-form">
      <input type="text" id="mc-new-proj-title" class="mc-new-proj-title-input" value="New Project" placeholder="Project Name">
      <div class="mc-aspect-holder">
        <div class="mc-aspect-card mc-aspect-16-9" data-aspect="16:9"><div class="mc-aspect-box"></div><span>16:9</span></div>
        <div class="mc-aspect-card mc-aspect-9-16 active" data-aspect="9:16"><div class="mc-aspect-box"></div><span>9:16</span></div>
        <div class="mc-aspect-card mc-aspect-4-5" data-aspect="4:5"><div class="mc-aspect-box"></div><span>4:5</span></div>
        <div class="mc-aspect-card mc-aspect-1-1" data-aspect="1:1"><div class="mc-aspect-box"></div><span>1:1</span></div>
        <div class="mc-aspect-card mc-aspect-4-3" data-aspect="4:3"><div class="mc-aspect-box"></div><span>4:3</span></div>
      </div>
      <div class="mc-settings-form" style="gap:10px;">
        <div class="mc-setting-row">
          <span class="mc-setting-label">Resolution</span>
          <select id="mc-new-proj-res" class="mc-setting-control">
            <option value="1080">1080p FHD</option>
            <option value="720" selected>720p HD</option>
            <option value="480">480p SD</option>
          </select>
        </div>
        <div class="mc-setting-row">
          <span class="mc-setting-label">Frame Rate</span>
          <select id="mc-new-proj-fps" class="mc-setting-control">
            <option value="30" selected>30 fps</option>
            <option value="60">60 fps</option>
          </select>
        </div>
        <div class="mc-setting-row">
          <span class="mc-setting-label">Background</span>
          <div class="mc-color-swatches" id="mc-new-proj-bg-holder">
            <div class="mc-color-swatch active" data-color="#000000" style="background:#000;" title="Black"></div>
            <div class="mc-color-swatch" data-color="#ffffff" style="background:#fff;" title="White"></div>
            <div class="mc-color-swatch" data-color="#808080" style="background:#808080;" title="Gray"></div>
            <div class="mc-color-swatch" data-color="transparent" style="background:repeating-conic-gradient(#555 0% 25%, #222 0% 50%) 50% / 10px 10px;" title="Transparent"></div>
          </div>
        </div>
      </div>
      <button id="mc-new-proj-btn-submit" class="mc-new-proj-btn-create">Create project</button>
      </div>
      </div>
      <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:10px;display:flex;flex-direction:column;gap:8px;">
        <span style="font-size:11px;font-weight:700;color:#8c93a7;text-transform:uppercase;">Or Import a Preset / Link</span>
        <div style="display:flex;gap:6px;">
          <input type="url" id="mc-modal-motioncraft-link" class="mc-import-input" style="background:#0f1118;border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:0 10px;height:36px;flex:1;" placeholder="/project/<id> or project URL">
          <button id="mc-modal-btn-import" class="mc-import-btn" style="height:36px;">Open</button>
        </div>
        <button id="mc-modal-btn-file" class="mc-grid-btn" style="flex-direction:row;justify-content:center;height:36px;font-size:11px;padding:4px 8px;">
          <img src="/icons/icon-078.svg" style="width:16px;height:16px;">
          <span>Choose project file</span>
        </button>
      </div>
    </div>`;
  document.body.appendChild(backdrop);
  pickOne(backdrop, '.mc-aspect-card');
  backdrop.querySelectorAll('.mc-aspect-card').forEach((card) => {
    card.addEventListener('click', () => {
      const box = backdrop.querySelector('#mc-new-proj-preview-box');
      const label = backdrop.querySelector('#mc-new-proj-preview-label');
      const [w, h] = card.dataset.aspect.split(':').map(Number);
      const scale = Math.min(150 / w, 210 / h);
      box.style.width = `${Math.round(w * scale)}px`;
      box.style.height = `${Math.round(h * scale)}px`;
      label.textContent = card.dataset.aspect;
    });
  });
  pickOne(backdrop, '.mc-color-swatch');
  backdrop.querySelector('#mc-new-proj-close').addEventListener('click', () => backdrop.classList.remove('open'));
  const importButton = backdrop.querySelector('#mc-modal-btn-import');
  const importInput = backdrop.querySelector('#mc-modal-motioncraft-link');
  importButton?.addEventListener('click', () => importFromModal(backdrop, importButton, importInput));
  backdrop.querySelector('#mc-modal-btn-file')?.addEventListener('click', () => chooseProjectFile(backdrop));
  backdrop.querySelector('#mc-new-proj-btn-submit').addEventListener('click', () => createProject(backdrop));
  return backdrop;
}

export function openNewProjectModal() {
  const backdrop = document.getElementById('mc-new-project-backdrop') || buildNewProjectModal();
  backdrop.classList.add('open');
}
