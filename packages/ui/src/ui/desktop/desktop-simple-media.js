import { getActiveScene } from '../../core/state/engine-runtime.js';
import { pickFiles } from './desktop-simple-file-picker.js';

export function createSimpleMedia(live, byId) {
  let presetMediaSlots = [];

  async function assignMediaToSlot(slot, fileName) {
    live.mediaChoiceByUri.set(slot.uri, fileName);
    await live.waitMediaReady(fileName);
  }

  async function refreshAfterMediaChange(taskLabel, work) {
    await live.runWithBusyIndicator("media:pick", taskLabel, async () => {
      await work();
      live.renderEngine.setImages(live.buildImageMediaMap());
      live.isDirty = true;
    });
    live.renderMediaSlots();
    live.renderGallery();
  }

  async function replaceSingleMedia(slot, file) {
    const countBefore = live.sampleEntries.length;
    await live.importMediaFiles([file]);
    const added = live.sampleEntries[live.sampleEntries.length - 1];
    if (!added || live.sampleEntries.length === countBefore) return;
    await refreshAfterMediaChange("Loading " + added.name + "…", () => assignMediaToSlot(slot, added.name));
  }

  async function replaceAllMedia(files) {
    const countBefore = live.sampleEntries.length;
    await live.importMediaFiles(files);
    const added = live.sampleEntries.slice(countBefore);
    if (!added.length) return;
    await refreshAfterMediaChange("Loading media…", async () => {
      const limit = Math.min(presetMediaSlots.length, added.length);
      for (let index = 0; index < limit; index++) {
        await assignMediaToSlot(presetMediaSlots[index], added[index].name);
      }
    });
  }

  function renderMediaSlots(slots) {
    presetMediaSlots = slots;
    const strip = byId("sMediaStrip");
    if (!strip) return;
    strip.innerHTML = "";
    byId("sFillAll").hidden = slots.length < 2;
    if (!slots.length) {
      strip.innerHTML = '<div class="s-empty">This project does not use photos or videos.</div>';
      return;
    }
    slots.forEach((slot, index) => {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "s-tile";
      tile.setAttribute("aria-label", "Replace media " + (index + 1));
      const previewName = live.mediaChoiceByUri.get(slot.uri) || live.sampleNames[0] || "";
      tile.appendChild(live.createMediaThumbnail(previewName, "s-thumb", { preview: false }));

      const numberBadge = document.createElement("span");
      numberBadge.className = "s-num";
      numberBadge.textContent = String(index + 1);
      const swapBadge = document.createElement("span");
      swapBadge.className = "s-swap";
      swapBadge.innerHTML = '<svg class="i"><use href="#i-upload"/></svg>';
      tile.append(numberBadge, swapBadge);

      tile.addEventListener("click", () => {
        pickFiles("image/*,video/*", false, ([file]) => {
          replaceSingleMedia(slot, file).catch(error => live.appendLogMessage("[SIMPLE] " + error.message));
        });
      });
      strip.appendChild(tile);
    });
  }

  function renderAudioSlots(entries) {
    const list = byId("sAudioList");
    if (!list) return;
    list.innerHTML = "";
    if (!entries.length) {
      list.innerHTML = '<div class="s-empty" style="padding-left:14px">This preset has no audio.</div>';
      return;
    }
    entries.forEach((entry, index) => {
      const row = document.createElement("div");
      row.className = "s-row";
      row.innerHTML =
        '<svg class="i"><use href="#i-music"/></svg>' +
        '<div class="s-row-body"><div class="s-row-title"></div><div class="s-row-sub"></div></div>';
      row.querySelector(".s-row-title").textContent = entries.length > 1 ? "Audio " + (index + 1) : "Audio";
      row.querySelector(".s-row-sub").textContent =
        live.chosenAudioByLayerId.get(entry.id) || entry.label || "-";

      const replaceButton = document.createElement("button");
      replaceButton.type = "button";
      replaceButton.className = "btn sm";
      replaceButton.innerHTML = '<svg class="i sm"><use href="#i-upload"/></svg>Replace';
      replaceButton.addEventListener("click", () => {
        pickFiles("audio/*,video/*", false, ([file]) => {
          const scene = getActiveScene();
          const mainEntry = scene ? live.collectAudioLayers(scene, 0, [])[0] : null;
          const mainId = mainEntry ? mainEntry.layer.id || "audio-0" : "main-audio";
          const previousMainName = live.chosenAudioByLayerId.get(mainId);

          live.chosenAudioByLayerId.set(entry.id, file.name);
          live.addAudioFile(file);
          if (entry.id !== mainId) {
            if (previousMainName) live.chosenAudioByLayerId.set(mainId, previousMainName);
            else live.chosenAudioByLayerId.delete(mainId);
            live.rebuildAudioTracks();
            live.syncAllAudio({ force: true });
            live.renderAudioTrackRows();
          }
          live.appendLogMessage("[SIMPLE] Audio " + (index + 1) + " replaced: " + file.name);
        });
      });
      row.appendChild(replaceButton);
      list.appendChild(row);
    });
  }

  return { renderMediaSlots, renderAudioSlots, replaceAllMedia };
}
