import {
  RAISED_BACKGROUND,
  HOVER_BACKGROUND,
  BORDER_COLOR,
  MUTED_TEXT,
  EMPHASIS_TEXT,
  styleRule,
} from './move-transform-styles-base.js';

export function actionRailRules() {
  return [
    styleRule('.mc-mt-right-rail', {
      width: '54px',
      'border-left': `1px solid ${BORDER_COLOR}`,
      display: 'flex',
      'flex-direction': 'column',
      'align-items': 'center',
      padding: '8px 0',
      gap: '8px',
    }),
    styleRule('.mc-mt-rail-btn', {
      width: '38px',
      height: '38px',
      'border-radius': '8px',
      background: RAISED_BACKGROUND,
      border: `1px solid ${BORDER_COLOR}`,
      color: MUTED_TEXT,
      display: 'flex',
      'align-items': 'center',
      'justify-content': 'center',
      cursor: 'pointer',
      transition: 'all 0.15s',
      padding: '0',
    }),
    styleRule('.mc-mt-rail-btn img', {
      width: '20px',
      height: '20px',
      opacity: '0.75',
      display: 'block',
    }),
    styleRule('.mc-mt-rail-btn:hover', {
      background: HOVER_BACKGROUND,
      color: '#fff',
    }),
    styleRule('.mc-mt-rail-btn:hover img', { opacity: '1' }),
    styleRule('.mc-mt-rail-btn.active', {
      color: EMPHASIS_TEXT,
      'border-color': EMPHASIS_TEXT,
      background: 'rgba(202, 202, 202,0.12)',
    }),
    styleRule('.mc-mt-rail-btn.active img', {
      opacity: '1',
      filter: 'drop-shadow(0 0 4px rgba(202, 202, 202,0.5))',
    }),
    styleRule('#mcGizmoCanvas', {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      'z-index': '6',
      'pointer-events': 'auto',
      'touch-action': 'none',
    }),
  ];
}

export function multiSelectBarRules() {
  return [
    styleRule('#mcMultiBar', {
      position: 'fixed',
      top: '56px',
      left: '50%',
      transform: 'translateX(-50%)',
      'z-index': '9999',
      display: 'flex',
      'align-items': 'center',
      gap: '8px',
      background: EMPHASIS_TEXT,
      border: '1px solid #d6d6d6',
      'border-radius': '12px',
      padding: '6px 12px',
      'box-shadow': '0 8px 30px rgba(0,0,0,0.6)',
      color: '#101010',
      'font-family': "'Space Grotesk', sans-serif",
    }),
    styleRule('#mcMultiCount', {
      'font-weight': '700',
      'font-size': '13px',
      'margin-right': '6px',
    }),
    styleRule('#mcMultiBar button', {
      background: '#101010',
      border: '1px solid #222',
      color: '#fff',
      'border-radius': '8px',
      padding: '6px 10px',
      'font-size': '12px',
      'font-weight': '600',
      cursor: 'pointer',
      display: 'flex',
      'align-items': 'center',
      gap: '6px',
      transition: 'background 0.15s',
    }),
    styleRule('#mcMultiBar button:hover', { background: '#2d2d2d' }),
    styleRule('#mcMultiBar button svg', { stroke: 'currentColor' }),
    styleRule('#mcMultiBar button.danger', {
      background: '#7d7d7d',
      'border-color': '#7d7d7d',
      color: '#fff',
    }),
    styleRule('#mcMultiBar button.danger:hover', { background: '#656565' }),
    styleRule('#mcMultiBar button.ghost-cancel', {
      background: 'transparent',
      'border-color': 'transparent',
      color: '#101010',
      padding: '4px',
    }),
    styleRule('#mcMultiBar button.ghost-cancel:hover', {
      background: 'rgba(0,0,0,0.1)',
    }),
  ];
}
