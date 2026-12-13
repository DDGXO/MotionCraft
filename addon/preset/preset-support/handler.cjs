"use strict";

// Bundled preset support addon. It ships with the MotionCraft
// repository in addon/preset/preset-support so anyone who clones the
// repo already has it; install this addon from a zip of this folder from the home page
// and external preset XML files open in the editor, and the export
// sheet gains a preset XML option. Translation lives in
// src/translate.cjs (XML to native) and src/export-xml.cjs (native
// to XML), with the shared name tables in src/id-map.cjs. Saving
// always stays in the native JSON format; XML is export only.

const { importExternalProject } = require("./src/translate.cjs");
const { writeExternalProject } = require("./src/export-xml.cjs");

function clockTime(date = new Date()) {
  const pad = (value, width = 2) => String(value).padStart(width, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:`
    + `${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

module.exports = {
  async importFile({ text, filename, fallback }) {
    const startedAt = Date.now();
    console.log(
      `[IMPORT] preset-support translating ${filename} (${String(text).length} chars)`,
    );
    const project = importExternalProject(text, filename || "preset.xml", {
      fallback: fallback || undefined,
    });
    console.log(
      `[IMPORT] preset-support translated ${filename}: "${project.title}" `
      + `${project.layers.length} layers, ${project.media.length} media, `
      + `${project.audio.length} audio (${Date.now() - startedAt}ms)`,
    );
    const baseName = String(filename || "preset").replace(/\.[^.]+$/, "");
    return {
      project,
      projectName: `${baseName}.json`,
      media: [],
      projects: [],
    };
  },

  async exportFile({ project, filename }) {
    const startedAt = Date.now();
    const step = (message) => {
      console.log(
        `[EXPORT] ${clockTime()} preset-support ${message} `
        + `(+${Date.now() - startedAt}ms)`,
      );
    };
    const title = (project && project.title) || filename || "preset";
    step(`writing "${title}" as preset XML`);
    const { xml, stats, warnings } = writeExternalProject(project);
    for (const warning of warnings) step(`warning: ${warning}`);
    step(
      `wrote "${title}": ${stats.layers} layers, ${stats.effects} effects, `
      + `${stats.parameters} parameters, ${stats.keyframes} keyframes, `
      + `${stats.media} media, ${stats.audio} audio, `
      + `${xml.length} chars, ${warnings.length} warning(s)`,
    );
    const baseName = String(filename || title || "preset")
      .replace(/\.[^.]+$/, "");
    return {
      xml,
      fileName: `${baseName}.xml`,
      stats,
      warnings,
    };
  },
};
