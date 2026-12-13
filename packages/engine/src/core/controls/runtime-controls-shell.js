import { sharedRuntimeState as state } from '../state/runtime-shared.js';

export function initRuntimeControlsShell(ctx) {
  const byId = (id) => document.getElementById(id);
  const refreshEngineControls = (...args) => ctx.refreshEngineControls(...args);

  ctx.settingsDialogEl = byId('settingsDlg');

  function cookieExists(name) {
    return document.cookie.split('; ').some((part) => part.startsWith(`${name}=`));
  }

  function writeCookie(name, value, maxAgeSeconds) {
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; Max-Age=${maxAgeSeconds}; Path=/; SameSite=Lax`;
  }

  function setUpSimpleModeHint() {
    const modeButton = byId('modeToggleBtn');
    const hint = byId('simpleHint');
    const hintClose = byId('simpleHintClose');
    if (!modeButton || !hint || document.documentElement.classList.contains('simple')) return;
    const cookieName = 'mc_simple_hint_seen';
    const dismissHint = () => {
      hint.hidden = true;
      writeCookie(cookieName, '1', 3600 * 24 * 365);
    };
    if (!cookieExists(cookieName)) hint.hidden = false;
    hintClose?.addEventListener('click', (event) => {
      event.stopPropagation();
      dismissHint();
    });
    modeButton.addEventListener('click', () => {
      dismissHint();
      state.setSimpleModeInUrl(true);
    });
  }

  byId('openSettings').addEventListener('click', () => {
    refreshEngineControls();
    ctx.settingsDialogEl.showModal();
  });
  setUpSimpleModeHint();

  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.querySelectorAll('[data-close]').forEach((button) => {
      button.addEventListener('click', () => dialog.close());
    });
  }

  byId('lightbox').addEventListener('close', () => {
    byId('lightboxBody').innerHTML = '';
  });
  byId('hdrOpen').addEventListener('click', () => state.importProjectEl.click());
  state.stageEl.addEventListener('click', (event) => {
    if (!event.target.closest('#stageBusy, .stage-btn')) {
      state.setPlaying(!state.isPlayingState);
    }
  });
  byId('stageBtnSize').addEventListener('click', (event) => {
    event.stopPropagation();
    document.body.classList.toggle('stage-big');
  });
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => state.fitPreviewStage()).observe(state.stageEl);
  }

  return {};
}
