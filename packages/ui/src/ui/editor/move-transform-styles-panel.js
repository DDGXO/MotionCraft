import {
  PANEL_BACKGROUND,
  RAISED_BACKGROUND,
  HOVER_BACKGROUND,
  BORDER_COLOR,
  PRIMARY_TEXT,
  MUTED_TEXT,
  EMPHASIS_TEXT,
  PANEL_FONT,
  styleRule,
} from './move-transform-styles-base.js';

export function panelRules() {
  return [
    styleRule('#mcMtPanel', {
      position: 'fixed',
      left: '50%',
      transform: 'translateX(-50%)',
      bottom: '0',
      width: 'min(100vw, 920px)',
      height: '260px',
      background: PANEL_BACKGROUND,
      border: `1px solid ${BORDER_COLOR}`,
      'border-bottom': '0',
      'border-radius': '16px 16px 0 0',
      'box-shadow': '0 -8px 32px rgba(0,0,0,0.65)',
      'z-index': '9998',
      display: 'none',
      'flex-direction': 'column',
      'user-select': 'none',
      'font-family': PANEL_FONT,
      color: '#fff',
    }),
    styleRule('#mcMtPanel.on', { display: 'flex' }),
    styleRule('.mc-mt-header', {
      padding: '6px 12px',
      background: '#1c1c1c',
      'border-bottom': `1px solid ${BORDER_COLOR}`,
      'border-radius': '16px 16px 0 0',
      display: 'flex',
      'flex-direction': 'column',
      gap: '4px',
    }),
    styleRule('.mc-mt-title-row', {
      display: 'flex',
      'align-items': 'center',
      gap: '10px',
    }),
    styleRule('.mc-mt-title', {
      'font-size': '13px',
      'font-weight': '700',
      color: PRIMARY_TEXT,
      'letter-spacing': '0.02em',
    }),
    styleRule('.mc-mt-layer-name', {
      'font-size': '11px',
      color: MUTED_TEXT,
      overflow: 'hidden',
      'text-overflow': 'ellipsis',
      'white-space': 'nowrap',
      flex: '1',
    }),
    styleRule('.mc-mt-close', {
      background: 'transparent',
      border: '0',
      color: '#fff',
      cursor: 'pointer',
      padding: '4px',
      'border-radius': '6px',
      display: 'flex',
      'align-items': 'center',
    }),
    styleRule('.mc-mt-close:hover', { background: 'rgba(255,255,255,0.1)' }),
    styleRule('.mc-mt-body', {
      display: 'flex',
      flex: '1',
      'min-height': '0',
    }),
  ];
}

export function readoutRules() {
  return [
    styleRule('.mc-mt-readout', {
      display: 'flex',
      'align-items': 'center',
      gap: '8px',
      'flex-wrap': 'wrap',
    }),
    styleRule('.mc-mt-pill', {
      display: 'inline-flex',
      'align-items': 'center',
      background: RAISED_BACKGROUND,
      border: `1px solid ${BORDER_COLOR}`,
      'border-radius': '6px',
      padding: '2px 6px',
      'font-size': '11px',
      gap: '4px',
    }),
    styleRule('.mc-mt-pill span', {
      color: MUTED_TEXT,
      'font-weight': '600',
      'font-size': '10px',
    }),
    styleRule('.mc-mt-pill input', {
      background: 'transparent',
      border: '0',
      color: PRIMARY_TEXT,
      'font-family': 'monospace',
      'font-size': '11px',
      'font-weight': '600',
      width: '58px',
      outline: 'none',
      padding: '0',
    }),
    styleRule('.mc-mt-pill input:focus', { color: '#fff' }),
    styleRule('.mc-mt-btn-toggle', {
      background: RAISED_BACKGROUND,
      border: `1px solid ${BORDER_COLOR}`,
      'border-radius': '6px',
      padding: '2px 8px',
      color: MUTED_TEXT,
      'font-size': '11px',
      cursor: 'pointer',
    }),
    styleRule('.mc-mt-btn-toggle.active', {
      background: 'rgba(169, 169, 169,0.15)',
      'border-color': PRIMARY_TEXT,
      color: PRIMARY_TEXT,
    }),
  ];
}

export function tabRailRules() {
  return [
    styleRule('.mc-mt-left-rail', {
      width: '62px',
      'border-right': `1px solid ${BORDER_COLOR}`,
      display: 'flex',
      'flex-direction': 'column',
      padding: '6px 4px',
      gap: '6px',
    }),
    styleRule('.mc-mt-tab-btn', {
      flex: '1',
      'border-radius': '8px',
      background: RAISED_BACKGROUND,
      border: '1px solid transparent',
      color: MUTED_TEXT,
      display: 'flex',
      'flex-direction': 'column',
      'align-items': 'center',
      'justify-content': 'center',
      gap: '3px',
      cursor: 'pointer',
      'font-size': '10px',
      'font-weight': '600',
      transition: 'all 0.15s',
    }),
    styleRule('.mc-mt-tab-btn img', {
      width: '22px',
      height: '22px',
      opacity: '0.7',
      transition: 'opacity 0.15s',
    }),
    styleRule('.mc-mt-tab-btn:hover', {
      background: HOVER_BACKGROUND,
      color: '#fff',
    }),
    styleRule('.mc-mt-tab-btn:hover img', { opacity: '1' }),
    styleRule('.mc-mt-tab-btn.active', {
      background: 'rgba(169, 169, 169,0.12)',
      'border-color': PRIMARY_TEXT,
      color: PRIMARY_TEXT,
    }),
    styleRule('.mc-mt-tab-btn.active img', {
      opacity: '1',
      filter: 'drop-shadow(0 0 4px rgba(169, 169, 169,0.4))',
    }),
    styleRule('.mc-mt-tab-btn.pivot-mode', {
      background: 'rgba(202, 202, 202,0.16)',
      'border-color': EMPHASIS_TEXT,
      color: EMPHASIS_TEXT,
    }),
    styleRule('.mc-mt-tab-btn.pivot-mode img', {
      opacity: '1',
      filter: 'drop-shadow(0 0 4px rgba(202, 202, 202,0.4))',
    }),
  ];
}
