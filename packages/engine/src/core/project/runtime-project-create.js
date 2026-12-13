import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import {
  ASPECT_RATIOS as aspectRatios,
  RESOLUTION_HEIGHTS as resolutionChoices,
  FRAME_RATE_OPTIONS as frameRateChoices,
  BACKGROUND_OPTIONS as backgroundChoices,
  evenDimension as roundToEven,
  sizeForRatio as sizeForAspectRatio,
} from '../../catalog/shapes/shapes-catalog.js';

export function initRuntimeProjectCreate(ctx) {
  const blankProjectDocument = (...args) => ctx.blankProjectDocument(...args);
  const makeProjectId = (...args) => ctx.makeProjectId(...args);
  const saveProjectToServer = (...args) => ctx.saveProjectToServer(...args);

  function showLandingScreen() {
    const homeScreen = document.getElementById('mc-home-screen');
    const mobileRoot = document.getElementById('mc-mobile-root');
    if (!homeScreen) return;
    if (mobileRoot) mobileRoot.style.display = 'none';
    homeScreen.classList.remove('hidden');
    if (history.replaceState && location.pathname !== '/') {
      history.replaceState({}, '', '/');
    }
  }

  async function fillRecentProjects(container) {
    try {
      const response = await fetch('/api/projects');
      if (!response.ok) return;
      const payload = await response.json();
      const projects = payload.projects || [];
      if (!projects.length) return;

      const recentBox = document.createElement('div');
      recentBox.className = 'mc-recent';
      recentBox.innerHTML = '<h4>Recent projects (' + projects.length + ')</h4>';
      projects.slice(0, 8).forEach((project) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn sm';
        button.textContent = (project.hasPassword ? '🔒 ' : '') + (project.name || project.id);
        button.addEventListener('click', () => {
          location.href = '/project/' + project.id;
        });
        recentBox.appendChild(button);
      });
      const card = container.querySelector('.mc-card');
      if (card) card.appendChild(recentBox);
    } catch {}
  }

  function showCreateProjectDialog() {
    if (document.getElementById('mc-dialog-back')) return;

    const draft = {
      name: 'New Project',
      ratio: '9:16',
      resolution: 1080,
      custom: false,
      width: 1080,
      height: 1920,
      lockRatio: true,
      fps: 30,
      backgroundIndex: 0,
    };

    const backdrop = document.createElement('div');
    backdrop.id = 'mc-dialog-back';
    backdrop.innerHTML = `
    <div class="mc-dialog">
      <h2>Create Project</h2>
      <div class="mc-field"><label>Project Name</label>
        <div class="mc-row"><input type="text" id="mc-name" value="New Project" /><button class="iconbtn" type="button" id="mc-name-x" aria-label="Clear">✕</button></div>
      </div>
      <div class="mc-field"><label>Aspect Ratio</label><div class="mc-chips" id="mc-aspect"></div></div>
      <div class="mc-field"><label>Resolution</label><div class="mc-chips" id="mc-res"></div></div>
      <div class="mc-field" id="mc-customrow" style="display:none"><label>Custom Resolution</label>
        <div class="mc-row">
          <input type="number" id="mc-w" min="16" max="7680" step="2" value="1080" aria-label="Width" />
          <button class="iconbtn" type="button" id="mc-lock" title="Lock aspect ratio">🔗</button>
          <input type="number" id="mc-h" min="16" max="7680" step="2" value="1920" aria-label="Height" />
        </div>
        <div class="mc-sizeinfo">Komposisi: <b id="mc-size">1080 × 1920</b></div>
      </div>
      <div class="mc-field"><label>Frame Rate</label><div class="mc-chips" id="mc-fps"></div></div>
      <div class="mc-field"><label>Background</label><div class="mc-row" id="mc-bg"></div></div>
      <button class="mc-btn primary" type="button" id="mc-create">CREATE PROJECT</button>
      <button class="mc-btn" type="button" id="mc-cancel" style="margin-top:8px;background:var(--card);color:var(--text);border:1px solid var(--line2)">Cancel</button>
    </div>`;
    document.body.appendChild(backdrop);

    const find = (selector) => backdrop.querySelector(selector);
    const refreshDialog = () => {
      backdrop
        .querySelectorAll('#mc-aspect .mc-chip')
        .forEach((chip) =>
          chip.classList.toggle('on', chip.dataset.key === (draft.custom ? 'custom' : draft.ratio)),
        );
      backdrop
        .querySelectorAll('#mc-res .mc-chip')
        .forEach((chip) => chip.classList.toggle('on', Number(chip.dataset.key) === draft.resolution));
      backdrop
        .querySelectorAll('#mc-fps .mc-chip')
        .forEach((chip) => chip.classList.toggle('on', Number(chip.dataset.key) === draft.fps));
      backdrop
        .querySelectorAll('#mc-bg .mc-sw')
        .forEach((swatch, index) => swatch.classList.toggle('on', index === draft.backgroundIndex));
      find('#mc-customrow').style.display = draft.custom || draft.resolution === 0 ? '' : 'none';
      find('#mc-lock').classList.toggle('on', draft.lockRatio);
      find('#mc-w').value = draft.width;
      find('#mc-h').value = draft.height;
      const sizeLabel = find('#mc-size');
      if (sizeLabel) sizeLabel.textContent = draft.width + ' × ' + draft.height;
    };

    const makeChip = (container, key, label, onChoose) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'mc-chip';
      chip.dataset.key = key;
      chip.textContent = label;
      chip.addEventListener('click', onChoose);
      container.appendChild(chip);
      return chip;
    };

    const aspectBox = find('#mc-aspect');
    Object.keys(aspectRatios).forEach((ratioKey) => {
      makeChip(aspectBox, ratioKey, ratioKey, () => {
        draft.ratio = ratioKey;
        draft.custom = false;
        if (draft.resolution !== 0) {
          const size = sizeForAspectRatio(ratioKey, draft.resolution);
          draft.width = size.w;
          draft.height = size.h;
        }
        refreshDialog();
      });
    });
    makeChip(aspectBox, 'custom', '✎ Custom', () => {
      draft.custom = true;
      draft.resolution = 0;
      refreshDialog();
    });

    const resolutionBox = find('#mc-res');
    resolutionChoices.forEach(([value, label]) => {
      makeChip(resolutionBox, String(value), label, () => {
        draft.resolution = value;
        draft.custom = false;
        const size = sizeForAspectRatio(draft.ratio, value);
        draft.width = size.w;
        draft.height = size.h;
        refreshDialog();
      });
    });
    makeChip(resolutionBox, '0', 'Custom', () => {
      draft.custom = true;
      draft.resolution = 0;
      refreshDialog();
    });

    find('#mc-w').addEventListener('input', (event) => {
      draft.width = roundToEven(Number(event.target.value) || 0);
      if (draft.lockRatio) {
        draft.height =
          draft.resolution === 0 && draft.custom
            ? roundToEven(
                draft.width * (draft.height / Math.max(1, draft.width || 1)) || draft.width,
              )
            : roundToEven(
                draft.width *
                  (aspectRatios[draft.ratio]
                    ? aspectRatios[draft.ratio][1] / aspectRatios[draft.ratio][0]
                    : 1),
              );
      }
      refreshDialog();
    });
    find('#mc-h').addEventListener('input', (event) => {
      draft.height = roundToEven(Number(event.target.value) || 0);
      if (draft.lockRatio) {
        draft.width = roundToEven(
          draft.height *
            (aspectRatios[draft.ratio]
              ? aspectRatios[draft.ratio][0] / aspectRatios[draft.ratio][1]
              : draft.width / Math.max(1, draft.height)),
        );
      }
      refreshDialog();
    });
    find('#mc-lock').addEventListener('click', () => {
      draft.lockRatio = !draft.lockRatio;
      refreshDialog();
    });

    const frameRateBox = find('#mc-fps');
    frameRateChoices.forEach((frameRate) => {
      makeChip(frameRateBox, String(frameRate), frameRate + ' fps', () => {
        draft.fps = frameRate;
        refreshDialog();
      });
    });

    const backgroundBox = find('#mc-bg');
    backgroundChoices.forEach(([, , swatchColor], index) => {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'mc-sw';
      swatch.style.background = swatchColor;
      swatch.title = backgroundChoices[index][0];
      swatch.addEventListener('click', () => {
        draft.backgroundIndex = index;
        refreshDialog();
      });
      backgroundBox.appendChild(swatch);
    });

    find('#mc-name-x').addEventListener('click', () => {
      find('#mc-name').value = '';
      find('#mc-name').focus();
    });

    const closeDialog = () => backdrop.remove();
    find('#mc-cancel').addEventListener('click', closeDialog);
    backdrop.addEventListener('pointerdown', (event) => {
      if (event.target === backdrop) closeDialog();
    });

    find('#mc-create').addEventListener('click', async () => {
      const usePresetSize = draft.resolution !== 0 && !draft.custom;
      const settings = {
        name: (find('#mc-name').value || '').trim() || 'New Project',
        width: usePresetSize ? sizeForAspectRatio(draft.ratio, draft.resolution).w : draft.width,
        height: usePresetSize ? sizeForAspectRatio(draft.ratio, draft.resolution).h : draft.height,
        fps: draft.fps,
        backgroundHex: backgroundChoices[draft.backgroundIndex][1],
      };
      const projectFile = new File(
        [JSON.stringify(blankProjectDocument(settings), null, 2)],
        settings.name + '.json',
        { type: 'application/json' },
      );
      try {
        ctx.currentProjectId = makeProjectId();
        ctx.uploadedFiles = [];
        history.replaceState({}, '', '/project/' + ctx.currentProjectId);
        await window.MC.loadPreset(projectFile);
        closeDialog();
        const landing = document.getElementById('mc-landing');
        if (landing) landing.remove();
        runtime.appendLogMessage(
          '[PROJECT] Created: ' + settings.name + ' (' + settings.width + '×' + settings.height +
            ' @ ' + settings.fps + 'fps) — id ' + ctx.currentProjectId,
        );
        await saveProjectToServer();
      } catch (error) {
        runtime.appendLogMessage('[PROJECT] Failed: ' + error.message);
      }
    });

    refreshDialog();
  }

  return {
    showLandingScreen,
    fillRecentProjects,
    showCreateProjectDialog,
  };
}
