class StateStore {
  #buckets = new Map([
    ['internal', {}],
    ['publicApi', {}],
  ]);

  bucket(name) {
    return this.#buckets.get(name);
  }

  mergeInto(name, source) {
    const target = this.bucket(name);
    if (source && typeof source === 'object' && source !== target) {
      Object.defineProperties(target, Object.getOwnPropertyDescriptors(source));
    }
    return target;
  }

  exposeOnWindow(name, globalKey) {
    const bucket = this.bucket(name);
    const previous = window[globalKey];
    if (previous && typeof previous === 'object') {
      this.mergeInto(name, previous);
    }
    Object.defineProperty(window, globalKey, {
      configurable: true,
      enumerable: true,
      get: () => bucket,
      set: (incoming) => {
        this.mergeInto(name, incoming);
      },
    });
  }

  writeInternal(key, value) {
    this.bucket('internal')[key] = value;
    return value;
  }

  readInternal(key) {
    const internal = this.bucket('internal');
    return Object.hasOwn(internal, key) ? internal[key] : undefined;
  }
}

const store = new StateStore();

if (typeof window !== 'undefined') {
  store.exposeOnWindow('internal', '__MC_INTERNAL');
  store.exposeOnWindow('publicApi', 'MC');
}

export const getInternalState = () => store.bucket('internal');
export const getPublicApi = () => store.bucket('publicApi');
export const assignInternalState = (source) => store.mergeInto('internal', source);
export const assignPublicApi = (source) => store.mergeInto('publicApi', source);
export const setInternalValue = (key, value) => store.writeInternal(key, value);
export const getInternalValue = (key) => store.readInternal(key);
