import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import { parseHexColor as readHexColor } from '../easing/easing.js';
import { BACKGROUND_OPTIONS as backgroundChoices } from '../../catalog/shapes/shapes-catalog.js';

export function initRuntimeProjectSettings(ctx) {
  const colorChannelToHex = (...args) => ctx.colorChannelToHex(...args);

  function settingsElement(id) {
    return document.getElementById(id);
  }

  function fillProjectSettingsForm() {
    if (!runtime.activeScene) return;
    if (!settingsElement('mc-pname')) return;
    const scene = runtime.activeScene;
    settingsElement('mc-pname').value = scene.title || '';
    settingsElement('mc-pw').value = Math.round(scene.width || 0);
    settingsElement('mc-ph').value = Math.round(scene.height || 0);
    settingsElement('mc-pfps').value = String(Math.round(scene.fps || 30));
    settingsElement('mc-pdur').value = ((scene.durationMs || 0) / 1000).toFixed(1);

    const backgroundHex = colorChannelToHex(scene.backgroundColor).toLowerCase();
    settingsElement('mc-pbg')
      .querySelectorAll('.mc-sw')
      .forEach((swatch) =>
        swatch.classList.toggle('on', String(swatch.dataset.hex).toLowerCase() === backgroundHex),
      );
    const hexInput = settingsElement('mc-pbghex');
    if (hexInput) hexInput.value = backgroundHex;
    const projectIdLabel = settingsElement('mc-projid');
    if (projectIdLabel) projectIdLabel.textContent = ctx.currentProjectId || 'local project';
  }

  function applyProjectSettingsForm() {
    if (!runtime.activeScene) return;
    const scene = runtime.activeScene;
    const snapshot = runtime.sceneSnapshot();
    const width = Math.max(
      16,
      Math.round(Number(settingsElement('mc-pw').value) || scene.width),
    );
    const height = Math.max(
      16,
      Math.round(Number(settingsElement('mc-ph').value) || scene.height),
    );
    const fps = Math.max(
      1,
      Math.min(120, Math.round(Number(settingsElement('mc-pfps').value) || scene.fps)),
    );
    const durationSeconds = Math.max(1, Number(settingsElement('mc-pdur').value) || 10);
    const backgroundHex = String(settingsElement('mc-pbghex').value || '').trim();
    const name = String(settingsElement('mc-pname').value || '').trim() || scene.title;

    scene.title = name;
    scene.width = width;
    scene.height = height;
    scene.outputWidth = width;
    scene.outputHeight = height;
    scene.fps = fps;
    scene.durationMs = Math.round(durationSeconds * 1000);
    if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(backgroundHex)) scene.backgroundColor = readHexColor(backgroundHex);

    runtime.pushUndo(snapshot);
    runtime.appendLogMessage(
      '[PROJECT] Settings: ' + name + ' · ' + width + '×' + height +
        ' @ ' + fps + 'fps · ' + durationSeconds + 's',
    );
    try {
      runtime.prepareScene();
    } catch {}
  }

  function installProjectSettingsCard() {
    const settingsBody = document.querySelector('#settingsDlg .dlg-body');
    if (!settingsBody || document.getElementById('mc-projcard')) return;

    const frameRateOptions = [12, 15, 18, 20, 24, 25, 30, 48, 60, 90, 120]
      .map((frameRate) => '<option value="' + frameRate + '">' + frameRate + ' fps</option>')
      .join('');
    const backgroundButtons = backgroundChoices
      .map(
        ([name, hexValue, swatchColor]) =>
          '<button type="button" class="mc-sw" data-hex="' + hexValue +
          '" style="background:' + swatchColor + '" title="' + name + '"></button>',
      )
      .join('');

    const card = document.createElement('div');
    card.className = 'card';
    card.id = 'mc-projcard';
    card.innerHTML =
      '<div class="card-head"><h2>Project</h2><span class="hint" id="mc-projid"></span></div>' +
      '<label class="field">Project name <input type="text" id="mc-pname" /></label>' +
      '<div class="row"><label class="field">Width <input type="number" id="mc-pw" min="16" max="7680" step="2" /></label>' +
      '<label class="field">Height <input type="number" id="mc-ph" min="16" max="7680" step="2" /></label></div>' +
      '<label class="field">Frame rate <select id="mc-pfps">' + frameRateOptions + '</select></label>' +
      '<label class="field">Duration (second) <input type="number" id="mc-pdur" min="1" max="3600" step="0.1" /></label>' +
      '<div class="field">Latar back<div class="row" id="mc-pbg">' + backgroundButtons + '</div></div>' +
      '<label class="field">Background color (AARRGGBB) <input type="text" id="mc-pbghex" /></label>' +
      '<button class="btn primary" type="button" id="mc-papply">Apply project settings</button>';
    settingsBody.insertBefore(card, settingsBody.firstChild);

    card.querySelectorAll('.mc-sw').forEach((swatch) => {
      swatch.addEventListener('click', () => {
        card.querySelectorAll('.mc-sw').forEach((other) => other.classList.remove('on'));
        swatch.classList.add('on');
        const hexInput = card.querySelector('#mc-pbghex');
        if (hexInput) hexInput.value = swatch.dataset.hex;
      });
    });
    card.querySelector('#mc-papply').addEventListener('click', () => applyProjectSettingsForm());
    ['openSettings', 'sSettingsBtn'].forEach((buttonId) => {
      const button = document.getElementById(buttonId);
      if (button) {
        button.addEventListener('click', () => setTimeout(fillProjectSettingsForm, 60));
      }
    });
  }

  installProjectSettingsCard();

  return {
    fillProjectSettingsForm,
    applyProjectSettingsForm,
    installProjectSettingsCard,
  };
}
