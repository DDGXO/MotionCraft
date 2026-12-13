const runtimeBag = {};

function isMergeable(value) {
  return Boolean(value) && typeof value === 'object';
}

function accessorDescriptor(read, write) {
  return {
    get: read,
    set: write,
    enumerable: true,
    configurable: true,
  };
}

export const sharedRuntimeState = runtimeBag;

export function registerRuntimeExports(entries) {
  if (isMergeable(entries)) {
    Object.assign(runtimeBag, entries);
  }
  return runtimeBag;
}

export function defineRuntimeProperty(name, read, write) {
  Object.defineProperty(runtimeBag, name, accessorDescriptor(read, write));
}
