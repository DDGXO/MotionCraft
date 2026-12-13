import { getActiveScene } from '../../core/state/engine-runtime.js';
import { pickFiles } from './desktop-simple-file-picker.js';

export function createSimpleText(live, byId) {
  let presetTextEntries = [];
  let selectedTextIndex = -1;

  function collectTextEntries(layers, offsetMs, output, visitedScenes) {
    for (const layer of layers || []) {
      if (!layer) continue;
      if (String(layer.tag || "").toLowerCase() === "text") {
        output.push({
          layer,
          start: offsetMs + (layer.startMs || 0),
          end: offsetMs + (Number(layer.endMs) || (layer.startMs || 0) + 1000)
        });
      } else if (live.isGroupLayer(layer) && !visitedScenes.has(layer.scene)) {
        visitedScenes.add(layer.scene);
        collectTextEntries(layer.scene.layers, offsetMs + (layer.startMs || 0), output, visitedScenes);
      }
    }
  }

  function selectTextEntry(index) {
    const entry = presetTextEntries[index];
    if (!entry) return;
    selectedTextIndex = index;
    [...byId("sTextStrip").children].forEach((chip, chipIndex) => {
      if (chip.classList) chip.classList.toggle("on", chipIndex === index);
    });
    byId("sTextEditWrap").hidden = false;
    byId("sTextEdit").value = entry.layer.textContent || "";
    const duration = Math.max(0, entry.end - entry.start);
    live.seekTo(entry.start + Math.min(800, duration / 2));
  }

  function renderTextSlots() {
    const scene = getActiveScene();
    if (!scene) return;
    const entries = [];
    collectTextEntries(scene.layers, 0, entries, new Set());
    presetTextEntries = entries;
    if (selectedTextIndex >= entries.length) selectedTextIndex = -1;

    const strip = byId("sTextStrip");
    strip.innerHTML = "";
    if (!entries.length) {
      strip.innerHTML = '<div class="s-empty">This preset has no text layers.</div>';
    }
    entries.forEach((entry, index) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "s-chip" + (index === selectedTextIndex ? " on" : "");
      chip.textContent = String(entry.layer.textContent || "").trim() || "(empty)";
      chip.addEventListener("click", () => selectTextEntry(index));
      strip.appendChild(chip);
    });
    byId("sTextEditWrap").hidden = selectedTextIndex < 0;
    renderFontRows();
  }

  function importedFontNames() {
    const fonts = new Map();
    for (const entry of presetTextEntries) {
      const fontValue = entry.layer.font || "";
      if (!fontValue.includes("imported?name=")) continue;
      const match = fontValue.match(/name=([^&]+)/);
      if (!match) continue;
      const fullName = decodeURIComponent(match[1]);
      fonts.set(fullName.replace(/\.[^/.]+$/, ""), fullName);
    }
    return fonts;
  }

  function fontRow(title, subtitle) {
    const row = document.createElement("div");
    row.className = "s-row";
    row.innerHTML =
      '<svg class="i"><use href="#i-type"/></svg>' +
      '<div class="s-row-body"><div class="s-row-title"></div><div class="s-row-sub"></div></div>';
    row.querySelector(".s-row-title").textContent = title;
    row.querySelector(".s-row-sub").textContent = subtitle;
    return row;
  }

  function renderFontRows() {
    const box = byId("sFontBox");
    if (!box) return;
    box.innerHTML = "";
    const fonts = importedFontNames();
    const isLoaded = (baseName, fullName) => Boolean(
      live.renderEngine &&
      live.renderEngine.customFonts &&
      (live.renderEngine.customFonts.has(baseName) || live.renderEngine.customFonts.has(fullName))
    );
    const chooseFont = fontName => {
      pickFiles(".ttf,.otf,.woff,.woff2", false, async ([file]) => {
        try {
          await window.MC.loadFont(fontName || file.name, file);
        } catch (error) {
          alert("Failed to load font: " + error.message);
        }
        renderFontRows();
      });
    };
    const addImportButton = (row, label, primary, fontName) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn sm" + (primary ? " primary" : "");
      button.innerHTML = '<svg class="i sm"><use href="#i-upload"/></svg>' + label;
      button.addEventListener("click", () => chooseFont(fontName));
      row.appendChild(button);
      box.appendChild(row);
    };

    if (!fonts.size) {
      addImportButton(
        fontRow("Custom font", "This preset does not require imported fonts"),
        "Import font",
        false,
        null
      );
      return;
    }
    for (const [baseName, fullName] of fonts) {
      const loaded = isLoaded(baseName, fullName);
      addImportButton(
        fontRow(baseName, loaded ? "Font active" : "Not imported yet"),
        loaded ? "Replace font" : "Import font",
        !loaded,
        baseName
      );
    }
  }

  function bindTextEdit() {
    byId("sTextEdit").addEventListener("input", event => {
      const entry = presetTextEntries[selectedTextIndex];
      if (!entry) return;
      entry.layer.textContent = event.target.value;
      const chip = byId("sTextStrip").children[selectedTextIndex];
      if (chip) chip.textContent = event.target.value.trim() || "(empty)";
      live.isDirty = true;
    });
  }

  return {
    renderTextSlots,
    bindTextEdit,
    getSelectedTextIndex: () => selectedTextIndex,
    setSelectedTextIndex: value => { selectedTextIndex = value; }
  };
}
