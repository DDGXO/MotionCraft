// Bookmark set logic + native round-trip check (node, no browser).
// Run: node tests/bookmark-sets-check.mjs
import assert from 'node:assert/strict';
import {
  saveBookmarkSet,
  overwriteBookmarkSet,
  restoreBookmarkSet,
  mergeBookmarkSet,
  deleteBookmarkSet,
  renameBookmarkSet,
  restorePreviousBookmarks,
} from '../packages/format/src/core/native/bookmark-sets.js';
import {
  createRuntimeScene,
  sceneToNativeProject,
  sceneFromNativeProject,
} from '../packages/format/src/core/native/native-project.js';

const state = { bookmarks: [3000, 1000, 1000], bookmarkSets: [], bookmarkPrevious: null };

// Save: current bookmarks are normalized (sorted, deduped) into the set.
let result = saveBookmarkSet(state, 'Intro', { id: 'set-intro', now: 100 });
assert.equal(result.ok, true);
assert.deepEqual(result.set.bookmarks, [1000, 3000]);
assert.equal(result.bookmarkCount, 2);

// Duplicate and empty names are rejected.
assert.equal(saveBookmarkSet(state, 'intro').ok, false);
assert.equal(saveBookmarkSet(state, '   ').ok, false);

// Save a second set, then restore the first: previous state is kept.
state.bookmarks = [2000, 3000, 5000];
result = saveBookmarkSet(state, 'Chorus', { id: 'set-chorus', now: 200 });
assert.equal(result.ok, true);
result = restoreBookmarkSet(state, 'set-intro', { now: 300 });
assert.equal(result.changed, true);
assert.deepEqual(state.bookmarks, [1000, 3000]);
assert.deepEqual(state.bookmarkPrevious.bookmarks, [2000, 3000, 5000]);

// Restoring the same set again is a no-op and keeps the previous state.
result = restoreBookmarkSet(state, 'Intro', { now: 400 });
assert.equal(result.changed, false);
assert.deepEqual(state.bookmarkPrevious.bookmarks, [2000, 3000, 5000]);

// Undo via previous state, then toggle back.
result = restorePreviousBookmarks(state, { now: 500 });
assert.deepEqual(state.bookmarks, [2000, 3000, 5000]);
assert.deepEqual(state.bookmarkPrevious.bookmarks, [1000, 3000]);
restorePreviousBookmarks(state, { now: 600 });
assert.deepEqual(state.bookmarks, [1000, 3000]);

// Merge: exact duplicate times are not added twice.
result = mergeBookmarkSet(state, 'set-chorus', { now: 700 });
assert.equal(result.addedCount, 2); // 2000 and 5000; 3000 already present
assert.deepEqual(state.bookmarks, [1000, 2000, 3000, 5000]);
assert.deepEqual(state.bookmarkPrevious.bookmarks, [1000, 3000]);
result = mergeBookmarkSet(state, 'set-chorus', { now: 800 });
assert.equal(result.addedCount, 0);
assert.equal(result.changed, false);

// Overwrite a set with the current bookmarks.
result = overwriteBookmarkSet(state, 'set-intro', { now: 900 });
assert.equal(result.beforeCount, 2);
assert.deepEqual(result.set.bookmarks, [1000, 2000, 3000, 5000]);

// Rename, including a clash rejection.
assert.equal(renameBookmarkSet(state, 'set-intro', 'Chorus').ok, false);
result = renameBookmarkSet(state, 'set-intro', 'Verse', { now: 1000 });
assert.equal(result.ok, true);
assert.equal(result.set.name, 'Verse');

// Delete.
result = deleteBookmarkSet(state, 'set-chorus');
assert.equal(result.ok, true);
assert.equal(state.bookmarkSets.length, 1);
assert.equal(deleteBookmarkSet(state, 'missing').ok, false);
assert.equal(restorePreviousBookmarks({ bookmarks: [], bookmarkSets: [], bookmarkPrevious: null }).ok, false);

// Native round-trip: sets and previous state survive save + reopen.
const scene = createRuntimeScene({
  title: 'Sets',
  bookmarks: state.bookmarks,
  bookmarkSets: state.bookmarkSets,
  bookmarkPrevious: state.bookmarkPrevious,
  layers: [],
});
const document = sceneToNativeProject(scene);
assert.equal(document.timeline.bookmarkSets.length, 1);
assert.equal(document.timeline.bookmarkSets[0].name, 'Verse');
assert.deepEqual(document.timeline.bookmarkSets[0].bookmarks, [1000, 2000, 3000, 5000]);
assert.deepEqual(document.timeline.bookmarkPrevious.bookmarks, [1000, 3000]);
const reopened = sceneFromNativeProject(JSON.parse(JSON.stringify(document)));
assert.deepEqual(reopened.bookmarks, [1000, 2000, 3000, 5000]);
assert.equal(reopened.bookmarkSets[0].name, 'Verse');
assert.deepEqual(reopened.bookmarkPrevious.bookmarks, [1000, 3000]);

// Old projects without bookmark sets still open with empty defaults.
const legacy = JSON.parse(JSON.stringify(document));
delete legacy.timeline.bookmarkSets;
delete legacy.timeline.bookmarkPrevious;
const legacyScene = sceneFromNativeProject(legacy);
assert.deepEqual(legacyScene.bookmarkSets, []);
assert.equal(legacyScene.bookmarkPrevious, null);
assert.deepEqual(legacyScene.bookmarks, [1000, 2000, 3000, 5000]);

console.log('bookmark-sets-check PASSED');
