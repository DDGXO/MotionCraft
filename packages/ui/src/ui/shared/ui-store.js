import { getInternalState, getPublicApi } from '../../core/state/state.js';

const actionRegistry = new Map();

export const uiState = {
  currentSelectedLayer: null,
  isAddPopupOpen: false,
};

function lookupProperty(property) {
  const internalState = getInternalState();
  if (internalState && property in internalState) {
    return { found: true, owner: internalState, value: internalState[property] };
  }
  const publicApi = getPublicApi();
  if (publicApi && property in publicApi) {
    return { found: true, owner: publicApi, value: publicApi[property] };
  }
  return { found: false, owner: null, value: undefined };
}

export const mcInternal = new Proxy({}, {
  get(_target, property) {
    const result = lookupProperty(property);
    if (!result.found) return undefined;
    return typeof result.value === 'function'
      ? result.value.bind(result.owner)
      : result.value;
  },
  set(_target, property, value) {
    const internalState = getInternalState();
    if (internalState) internalState[property] = value;
    return true;
  },
  has(_target, property) {
    return lookupProperty(property).found;
  },
});

export function registerUiAction(name, handler) {
  actionRegistry.set(name, handler);
}

export function getUiAction(name) {
  return actionRegistry.get(name);
}

export function callUiAction(name, ...args) {
  const handler = actionRegistry.get(name);
  return typeof handler === 'function' ? handler(...args) : undefined;
}

export function onReady(callback) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', callback);
  } else {
    callback();
  }
}

export function updateParentButtonState(layer) {
  const parentButton = document.getElementById('mc-btn-elem-parent');
  if (!parentButton) return;

  const parentId = layer?.parentId;
  parentButton.classList.toggle('has-parent', Boolean(parentId));
  if (!parentId) {
    parentButton.title = 'Parenting Layer';
    return;
  }
  const parentLabel = layer.parentLayer?.label || layer.parentLayer?.id || parentId;
  parentButton.title = `Parent: ${parentLabel}`;
}

export function isDockMode() {
  return window.innerWidth >= 768;
}
