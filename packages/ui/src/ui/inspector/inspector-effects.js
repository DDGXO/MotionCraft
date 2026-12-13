import { registerUiAction } from '../shared/ui-store.js';
import { loadEffectCatalog } from '../../catalog/effects/effects-catalog.js';
import { openMobileEffectPicker } from './inspector-effects-picker.js';

registerUiAction('openMobileEffectPicker', openMobileEffectPicker);
registerUiAction('loadEffectCatalog', loadEffectCatalog);

export { openMobileEffectPicker } from './inspector-effects-picker.js';
export { renderEffects, renderEffectInspector } from './inspector-effects-panel.js';
export {
  previousOnLayerSelected,
  previousOnLayerSelected as origOnLayerSelected,
  initLayerSelectionHook,
} from './inspector-effects-selection.js';
