// Named bookmark sets for the timeline.
//
// A bookmark set is { id, name, bookmarks, createdAt, updatedAt } where
// bookmarks is a sorted list of unique millisecond times. Sets live on
// the runtime scene (scene.bookmarkSets) and in the native project
// document under timeline.bookmarkSets, so they are saved and reopened
// with the project. The previous bookmark state kept before a restore
// or merge is { bookmarks, savedAt, source } on scene.bookmarkPrevious
// and timeline.bookmarkPrevious.
//
// The operations below are pure state transitions over a plain
// { bookmarks, bookmarkSets, bookmarkPrevious } object (the scene
// itself has that shape). The runtime wraps them with undo snapshots,
// rendering, logging, and project saving.

export function normalizeBookmarkTimes(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(
    values
      .map((value) => Math.round(Number(value)))
      .filter((value) => Number.isFinite(value) && value >= 0),
  )].sort((a, b) => a - b);
}

function cleanName(name) {
  return String(name == null ? '' : name).trim().slice(0, 80);
}

export function normalizeBookmarkSet(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const name = cleanName(entry.name);
  if (!name) return null;
  const createdAt = Number(entry.createdAt) || 0;
  return {
    id: String(entry.id || ''),
    name,
    bookmarks: normalizeBookmarkTimes(entry.bookmarks),
    createdAt,
    updatedAt: Number(entry.updatedAt) || createdAt,
  };
}

export function normalizeBookmarkSets(list) {
  if (!Array.isArray(list)) return [];
  const sets = [];
  const seenIds = new Set();
  for (const entry of list) {
    const set = normalizeBookmarkSet(entry);
    if (!set) continue;
    if (!set.id) set.id = 'bmset-' + (sets.length + 1) + '-' + set.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (seenIds.has(set.id)) continue;
    seenIds.add(set.id);
    sets.push(set);
  }
  return sets;
}

export function normalizeBookmarkPrevious(entry) {
  if (!entry || typeof entry !== 'object' || !Array.isArray(entry.bookmarks)) return null;
  return {
    bookmarks: normalizeBookmarkTimes(entry.bookmarks),
    savedAt: Number(entry.savedAt) || 0,
    source: String(entry.source || ''),
  };
}

export function findBookmarkSet(sets, idOrName) {
  const key = String(idOrName == null ? '' : idOrName);
  return (sets || []).find((set) => set.id === key)
    || (sets || []).find((set) => set.name.toLowerCase() === key.trim().toLowerCase())
    || null;
}

function nameTaken(sets, name, exceptId) {
  const wanted = name.toLowerCase();
  return sets.some((set) => set.id !== exceptId && set.name.toLowerCase() === wanted);
}

function sameTimes(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function ensureState(state) {
  state.bookmarks = normalizeBookmarkTimes(state.bookmarks);
  state.bookmarkSets = normalizeBookmarkSets(state.bookmarkSets);
  state.bookmarkPrevious = normalizeBookmarkPrevious(state.bookmarkPrevious);
  return state;
}

function rememberPrevious(state, source, now) {
  state.bookmarkPrevious = {
    bookmarks: state.bookmarks.slice(),
    savedAt: now,
    source,
  };
}

export function saveBookmarkSet(state, name, options = {}) {
  ensureState(state);
  const clean = cleanName(name);
  if (!clean) return { ok: false, error: 'Set name is empty.', changed: false };
  if (nameTaken(state.bookmarkSets, clean, null)) {
    return { ok: false, error: 'A bookmark set named "' + clean + '" already exists.', changed: false };
  }
  const now = Number(options.now) || Date.now();
  const set = {
    id: String(options.id || ('bmset-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 8))),
    name: clean,
    bookmarks: state.bookmarks.slice(),
    createdAt: now,
    updatedAt: now,
  };
  state.bookmarkSets.push(set);
  return { ok: true, changed: true, set, bookmarkCount: set.bookmarks.length, setCount: state.bookmarkSets.length };
}

export function overwriteBookmarkSet(state, idOrName, options = {}) {
  ensureState(state);
  const set = findBookmarkSet(state.bookmarkSets, idOrName);
  if (!set) return { ok: false, error: 'Bookmark set not found.', changed: false };
  const now = Number(options.now) || Date.now();
  const beforeCount = set.bookmarks.length;
  set.bookmarks = state.bookmarks.slice();
  set.updatedAt = now;
  return {
    ok: true, changed: true, set, beforeCount,
    bookmarkCount: set.bookmarks.length, setCount: state.bookmarkSets.length,
  };
}

export function restoreBookmarkSet(state, idOrName, options = {}) {
  ensureState(state);
  const set = findBookmarkSet(state.bookmarkSets, idOrName);
  if (!set) return { ok: false, error: 'Bookmark set not found.', changed: false };
  const beforeCount = state.bookmarks.length;
  if (sameTimes(state.bookmarks, set.bookmarks)) {
    return { ok: true, changed: false, set, beforeCount, bookmarkCount: beforeCount, setCount: state.bookmarkSets.length };
  }
  rememberPrevious(state, 'restore:' + set.name, Number(options.now) || Date.now());
  state.bookmarks = set.bookmarks.slice();
  return {
    ok: true, changed: true, set, beforeCount,
    bookmarkCount: state.bookmarks.length, setCount: state.bookmarkSets.length,
    previousCount: state.bookmarkPrevious.bookmarks.length,
  };
}

export function mergeBookmarkSet(state, idOrName, options = {}) {
  ensureState(state);
  const set = findBookmarkSet(state.bookmarkSets, idOrName);
  if (!set) return { ok: false, error: 'Bookmark set not found.', changed: false };
  const beforeCount = state.bookmarks.length;
  const merged = normalizeBookmarkTimes([...state.bookmarks, ...set.bookmarks]);
  const addedCount = merged.length - beforeCount;
  if (!addedCount) {
    return {
      ok: true, changed: false, set, beforeCount, addedCount: 0,
      bookmarkCount: beforeCount, setCount: state.bookmarkSets.length,
    };
  }
  rememberPrevious(state, 'merge:' + set.name, Number(options.now) || Date.now());
  state.bookmarks = merged;
  return {
    ok: true, changed: true, set, beforeCount, addedCount,
    bookmarkCount: state.bookmarks.length, setCount: state.bookmarkSets.length,
    previousCount: state.bookmarkPrevious.bookmarks.length,
  };
}

export function deleteBookmarkSet(state, idOrName) {
  ensureState(state);
  const set = findBookmarkSet(state.bookmarkSets, idOrName);
  if (!set) return { ok: false, error: 'Bookmark set not found.', changed: false };
  state.bookmarkSets = state.bookmarkSets.filter((entry) => entry.id !== set.id);
  return {
    ok: true, changed: true, set,
    bookmarkCount: set.bookmarks.length, setCount: state.bookmarkSets.length,
  };
}

export function renameBookmarkSet(state, idOrName, name, options = {}) {
  ensureState(state);
  const set = findBookmarkSet(state.bookmarkSets, idOrName);
  if (!set) return { ok: false, error: 'Bookmark set not found.', changed: false };
  const clean = cleanName(name);
  if (!clean) return { ok: false, error: 'Set name is empty.', changed: false };
  if (nameTaken(state.bookmarkSets, clean, set.id)) {
    return { ok: false, error: 'A bookmark set named "' + clean + '" already exists.', changed: false };
  }
  const beforeName = set.name;
  set.name = clean;
  set.updatedAt = Number(options.now) || Date.now();
  return {
    ok: true, changed: beforeName !== clean, set, beforeName,
    bookmarkCount: set.bookmarks.length, setCount: state.bookmarkSets.length,
  };
}

// Swap the current bookmarks with the remembered previous state, so
// restoring the previous state twice toggles back and forth.
export function restorePreviousBookmarks(state, options = {}) {
  ensureState(state);
  if (!state.bookmarkPrevious) {
    return { ok: false, error: 'No previous bookmark state.', changed: false };
  }
  const beforeCount = state.bookmarks.length;
  const previous = state.bookmarkPrevious;
  state.bookmarkPrevious = {
    bookmarks: state.bookmarks.slice(),
    savedAt: Number(options.now) || Date.now(),
    source: 'previous',
  };
  state.bookmarks = previous.bookmarks.slice();
  return {
    ok: true, changed: true, beforeCount,
    bookmarkCount: state.bookmarks.length,
    previousCount: state.bookmarkPrevious.bookmarks.length,
    setCount: state.bookmarkSets.length,
  };
}
