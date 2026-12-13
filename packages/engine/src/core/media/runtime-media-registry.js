export function createMediaRegistryTools(state) {
  class MediaRegistry {
    constructor() {
      this.entries = [];
      this.byName = new Map();
      this.aliasToName = new Map();
    }

    add(entry) {
      const url = entry && (entry.url || entry.src);
      const name = entry && (entry.name || String(url || "").split("/").pop());
      if (!url || !name) return false;
      const existing = this.byName.get(name);
      if (existing) {
        existing.url = url;
        return false;
      }
      const kind = state.detectMediaKind(entry.mime, name);
      const record = {
        name,
        url,
        mime: String((entry && entry.mime) || ""),
        kind,
        isVideo: kind === "video",
        isAudio: kind === "audio"
      };
      this.entries.push(record);
      this.byName.set(name, record);
      for (const alias of state.collectNameVariants(name)) {
        if (!this.aliasToName.has(alias)) this.aliasToName.set(alias, name);
      }
      return true;
    }

    list() {
      return this.entries;
    }

    has(name) {
      return this.byName.has(String(name ?? ""));
    }

    byFileName(name) {
      return this.byName.get(String(name ?? "")) || null;
    }

    find(name) {
      const trimmed = String(name ?? "").trim();
      if (!trimmed) return null;
      const direct = this.byName.get(trimmed);
      if (direct) return direct;
      for (const alias of state.collectNameVariants(trimmed)) {
        const canonicalName = this.aliasToName.get(alias);
        if (canonicalName) return this.byName.get(canonicalName) || null;
      }
      return null;
    }

    candidates(kind, excludedNames) {
      const excluded = excludedNames || new Set();
      return this.entries.filter((entry) => entry.kind === kind && !excluded.has(entry.name));
    }

    clear() {
      this.entries = [];
      this.byName.clear();
      this.aliasToName.clear();
    }
  }

  function findInRegistry(registry, key, mediaEntries) {
    const direct = registry.find(key);
    if (direct) return direct;
    for (const alternateKey of state.collectAlternateNames(mediaEntries, key)) {
      const found = registry.find(alternateKey);
      if (found) return found;
    }
    return null;
  }

  function resolveSlotMediaName(registry, slot, options = {}) {
    if (!slot) return "";
    const mediaEntries = options.mediaEntries || [];
    const usedNames = options.used || new Set();
    const matched = findInRegistry(registry, slot.uri, mediaEntries)
      || findInRegistry(registry, slot.filename, mediaEntries);
    if (matched) return matched.name;
    const kind = state.detectMediaKind(slot.type, slot.filename || slot.uri);
    if (!kind || kind === "audio") return "";
    const optionsForKind = registry.candidates(kind, usedNames);
    return optionsForKind.length === 1 ? optionsForKind[0].name : "";
  }

  return {
    MediaRegistry,
    findInRegistry,
    resolveSlotMediaName,
  };
}
