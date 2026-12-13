import { registerUiAction } from '../shared/ui-store.js';
import { openEditPoints, closeEditPoints } from './edit-points-panel.js';

registerUiAction('openEditPoints', openEditPoints);
registerUiAction('closeEditPoints', closeEditPoints);

export { editPointsState, applyPointsToLayer } from './edit-points-state.js';
export {
  computePathBounds,
  pointsToCommands,
  commandsToPoints,
  defaultPointsForLayer,
} from './edit-points-path.js';
export { openEditPoints, closeEditPoints, updateEditPointsUI } from './edit-points-panel.js';
export {
  initEditPointsCanvasOverlay,
  removeEditPointsCanvasOverlay,
  renderCanvasOverlay,
} from './edit-points-overlay.js';
