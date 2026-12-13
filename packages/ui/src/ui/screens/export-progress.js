import { engine } from './export-sheet-state.js';
import { showExportPreviewModal } from './export-preview.js';

function buildProgressModal() {
  const modal = document.createElement('div');
  modal.id = 'mc-export-progress-modal';
  modal.innerHTML = `
    <div class="mc-progress-card">
      <div class="mc-progress-title">Export Video...</div>
      <div class="mc-progress-track"><div class="mc-progress-fill" id="mc-prog-fill"></div></div>
      <div class="mc-progress-row">
        <span id="mc-prog-pct">0%</span>
        <span id="mc-prog-eta">Preparing...</span>
      </div>
      <div class="mc-progress-status" id="mc-prog-status">Preparing frame...</div>
      <button id="mc-prog-cancel" class="mc-progress-btn-cancel">CANCEL</button>
      <div class="mc-progress-warning">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
        <span>Please do not leave MotionCraft or lock your screen while the export is in progress.</span>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelector('#mc-prog-cancel').addEventListener('click', () => {
    document.getElementById('expCancel')?.click();
    engine()?.cancelVideoExport?.();
    modal.classList.remove('open');
  });
  return modal;
}

export function showExportProgressModal(onCancel) {
  const modal = document.getElementById('mc-export-progress-modal') || buildProgressModal();
  const fill = modal.querySelector('#mc-prog-fill');
  const percent = modal.querySelector('#mc-prog-pct');
  const remaining = modal.querySelector('#mc-prog-eta');
  const status = modal.querySelector('#mc-prog-status');
  if (fill) fill.style.width = '0%';
  if (percent) percent.textContent = '0%';
  if (remaining) remaining.textContent = 'Preparing...';
  if (status) status.textContent = 'Preparing encoder...';
  modal.classList.add('open');

  const detach = () => {
    window.removeEventListener('mc-export-progress', handleProgress);
    window.removeEventListener('mc-export-complete', handleComplete);
    window.removeEventListener('mc-export-cancelled', handleCancelled);
    window.removeEventListener('mc-export-error', handleError);
  };
  const handleProgress = (event) => {
    const detail = event.detail;
    if (!detail) return;
    const value = Math.min(100, Math.max(0, detail.pct || 0));
    if (fill) fill.style.width = `${value}%`;
    if (percent) percent.textContent = `${value}%`;
    if (remaining && detail.etaMs > 0) {
      const totalSeconds = Math.round(detail.etaMs / 1000);
      remaining.textContent = `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')} remaining`;
    } else if (remaining && value >= 100) {
      remaining.textContent = 'Done';
    }
    if (!status) return;
    if (detail.frame && detail.total) status.textContent = `Rendering frames ${detail.frame}/${detail.total}`;
    else if (detail.status) status.textContent = detail.status + (detail.message ? ` - ${detail.message}` : '');
  };
  const handleComplete = (event) => {
    detach();
    modal.classList.remove('open');
    if (event.detail) showExportPreviewModal(event.detail);
  };
  const handleCancelled = () => {
    detach();
    modal.classList.remove('open');
  };
  const handleError = (event) => {
    detach();
    modal.classList.remove('open');
    alert(`Video export failed: ${event.detail?.message || 'Unknown error'}`);
  };
  window.addEventListener('mc-export-progress', handleProgress);
  window.addEventListener('mc-export-complete', handleComplete);
  window.addEventListener('mc-export-cancelled', handleCancelled);
  window.addEventListener('mc-export-error', handleError);
}
