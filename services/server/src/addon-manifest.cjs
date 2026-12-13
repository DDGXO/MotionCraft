"use strict";

// Strict addon manifest schema for MotionCraft.
//
// A manifest is the contract between an addon package and the host:
// identity, semantic version, the host/API version ranges it supports,
// the granular permissions it asks for, its dependencies and conflicts
// with other addons, the import/export capabilities it exposes, and
// the declarative contributions (menu, panel, tool, effect provider,
// render pass) it wants placed into host slots. Anything outside the
// schema is rejected with a named reason; nothing is guessed.
//
// Manifests written before schemaVersion existed stay readable: the
// new fields are optional for them and permissions are derived from
// their capabilities. A manifest that declares schemaVersion 1 must
// declare permissions explicitly.

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/;
const SLOT_PATTERN = /^[a-z0-9][a-z0-9/-]{0,63}$/;
const ADDON_API_VERSION = "1.0.0";
const MANIFEST_SCHEMA_VERSION = 1;

const PERMISSIONS = new Set([
  "import-file", // translate a user-picked file into a native project
  "export-file", // write a native project out to a file
  "import-link", // fetch and translate a project from a link
  "media", // serve package media bytes to the editor
  "network", // reach the network from the handler
  "storage", // use the per-addon JSON storage quota
  "contributions", // register menu/panel/tool/effect/render contributions
]);

const CAPABILITY_TYPES = new Set(["import-link", "import-file", "export-file"]);
const CONTRIBUTION_KINDS = new Set([
  "menu", "panel", "tool", "effect-provider", "render-pass",
]);

const MANIFEST_FIELDS = new Set([
  "schemaVersion", "id", "name", "version", "category", "description",
  "author", "license", "homepage", "entry", "capabilities",
  "permissions", "engines", "dependencies", "conflicts", "contributions",
]);
const CAPABILITY_FIELDS = new Set([
  "type", "id", "label", "placeholder", "buttonLabel", "accept",
]);
const CONTRIBUTION_FIELDS = new Set([
  "kind", "id", "slot", "priority", "label", "capabilityId",
]);

function fail(reason) {
  throw new Error(`Addon manifest: ${reason}`);
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isValidText(value, maxLength) {
  return typeof value === "string" && value.trim().length > 0
    && value.length <= maxLength;
}

function rejectUnknownFields(object, allowed, where) {
  for (const key of Object.keys(object)) {
    if (!allowed.has(key)) fail(`unknown field "${key}" in ${where}`);
  }
}

// --- Semantic versions -------------------------------------------------
// Versions are strict semver: MAJOR.MINOR.PATCH with optional
// prerelease and build metadata. Ranges are space-separated AND
// comparators (>=, <=, >, <, =, ^, ~, bare exact, x wildcards),
// with "||" separating OR alternatives. "*" matches everything.

const SEMVER_PATTERN = new RegExp(
  "^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)"
  + "(?:-((?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)"
  + "(?:\\.(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?"
  + "(?:\\+([0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*))?$");

function parseSemver(value) {
  if (typeof value !== "string") return null;
  const match = SEMVER_PATTERN.exec(value.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split(".") : [],
  };
}

function isSemver(value) {
  return parseSemver(value) !== null;
}

function compareSemver(a, b) {
  const left = typeof a === "string" ? parseSemver(a) : a;
  const right = typeof b === "string" ? parseSemver(b) : b;
  if (!left || !right) throw new Error("Cannot compare invalid versions");
  for (const part of ["major", "minor", "patch"]) {
    if (left[part] !== right[part]) return left[part] < right[part] ? -1 : 1;
  }
  const lp = left.prerelease;
  const rp = right.prerelease;
  if (!lp.length && !rp.length) return 0;
  if (!lp.length) return 1; // release outranks prerelease
  if (!rp.length) return -1;
  for (let i = 0; i < Math.max(lp.length, rp.length); i++) {
    if (lp[i] === undefined) return -1;
    if (rp[i] === undefined) return 1;
    if (lp[i] === rp[i]) continue;
    const ln = /^\d+$/.test(lp[i]) ? Number(lp[i]) : null;
    const rn = /^\d+$/.test(rp[i]) ? Number(rp[i]) : null;
    if (ln !== null && rn !== null) return ln < rn ? -1 : 1;
    if (ln !== null) return -1; // numeric identifiers rank lower
    if (rn !== null) return 1;
    return lp[i] < rp[i] ? -1 : 1;
  }
  return 0;
}

function parseComparator(token) {
  if (token === "*" || token.toLowerCase() === "x") return { op: "*" };
  const match = /^(>=|<=|>|<|=|\^|~)?(.+)$/.exec(token);
  if (!match) return null;
  const op = match[1] || "=";
  const body = match[2];
  const wildcard = /^(\d+)(?:\.(\d+|x|X|\*))?(?:\.(\d+|x|X|\*))?$/.exec(body);
  if (wildcard && (/[xX*]/.test(body) || !body.includes("."))) {
    const major = Number(wildcard[1]);
    const minor = wildcard[2] && /^\d+$/.test(wildcard[2])
      ? Number(wildcard[2]) : null;
    if (op !== "=") return null;
    if (minor === null) {
      return {
        op: "range",
        low: { major, minor: 0, patch: 0, prerelease: [] },
        high: { major: major + 1, minor: 0, patch: 0, prerelease: [] },
      };
    }
    return {
      op: "range",
      low: { major, minor, patch: 0, prerelease: [] },
      high: { major, minor: minor + 1, patch: 0, prerelease: [] },
    };
  }
  const version = parseSemver(body);
  if (!version) return null;
  if (op === "^") {
    const high = version.major > 0
      ? { major: version.major + 1, minor: 0, patch: 0, prerelease: [] }
      : version.minor > 0
        ? { major: 0, minor: version.minor + 1, patch: 0, prerelease: [] }
        : { major: 0, minor: 0, patch: version.patch + 1, prerelease: [] };
    return { op: "range", low: version, high };
  }
  if (op === "~") {
    return {
      op: "range",
      low: version,
      high: {
        major: version.major, minor: version.minor + 1, patch: 0,
        prerelease: [],
      },
    };
  }
  return { op, version };
}

function parseRange(range) {
  if (typeof range !== "string" || !range.trim() || range.length > 120) {
    return null;
  }
  const alternatives = range.split("||").map((part) => part.trim());
  if (alternatives.some((part) => !part)) return null;
  const parsed = alternatives.map((part) => part.split(/\s+/)
    .map(parseComparator));
  if (parsed.some((group) => group.some((entry) => entry === null))) {
    return null;
  }
  return parsed;
}

function isValidRange(range) {
  return parseRange(range) !== null;
}

function satisfiesRange(version, range) {
  const parsedVersion = parseSemver(version);
  const parsedRange = parseRange(range);
  if (!parsedVersion || !parsedRange) return false;
  return parsedRange.some((group) => group.every((comparator) => {
    if (comparator.op === "*") return true;
    if (comparator.op === "range") {
      return compareSemver(parsedVersion, comparator.low) >= 0
        && compareSemver(parsedVersion, comparator.high) < 0;
    }
    const order = compareSemver(parsedVersion, comparator.version);
    if (comparator.op === "=") return order === 0;
    if (comparator.op === ">") return order > 0;
    if (comparator.op === ">=") return order >= 0;
    if (comparator.op === "<") return order < 0;
    if (comparator.op === "<=") return order <= 0;
    return false;
  }));
}

// --- Manifest validation ----------------------------------------------

function validateIdMap(value, field, manifestId) {
  if (value === undefined) return {};
  if (!isPlainObject(value)) fail(`${field} must be an object of id to version range`);
  const entries = Object.entries(value);
  if (entries.length > 32) fail(`${field} must contain at most 32 entries`);
  for (const [id, range] of entries) {
    if (!ID_PATTERN.test(id)) fail(`${field} contains invalid addon id "${id}"`);
    if (id === manifestId) fail(`${field} must not reference the addon itself`);
    if (!isValidRange(range)) {
      fail(`${field}.${id} is not a valid version range: ${JSON.stringify(range)}`);
    }
  }
  return { ...value };
}

function validateManifest(manifest) {
  if (!isPlainObject(manifest)) fail("manifest must be a JSON object");
  rejectUnknownFields(manifest, MANIFEST_FIELDS, "manifest");

  if (manifest.schemaVersion !== undefined
      && manifest.schemaVersion !== MANIFEST_SCHEMA_VERSION) {
    fail(`unsupported schemaVersion ${JSON.stringify(manifest.schemaVersion)}`
      + ` (this host reads schemaVersion ${MANIFEST_SCHEMA_VERSION})`);
  }
  if (typeof manifest.id !== "string" || !ID_PATTERN.test(manifest.id)) {
    fail("id must be 3-64 chars of lowercase letters, digits, and dashes");
  }
  if (!isValidText(manifest.name, 80)) fail("name is required (max 80 chars)");
  if (!isSemver(manifest.version)) {
    fail(`version must be semantic (MAJOR.MINOR.PATCH), got ${JSON.stringify(manifest.version)}`);
  }
  if (typeof manifest.category !== "string"
      || !ID_PATTERN.test(manifest.category)) {
    fail("category must be lowercase letters, digits, and dashes");
  }
  if (manifest.description !== undefined
      && !isValidText(manifest.description, 300)) {
    fail("description must be text of at most 300 chars");
  }
  if (manifest.author !== undefined && !isValidText(manifest.author, 80)) {
    fail("author must be text of at most 80 chars");
  }
  if (manifest.license !== undefined && !isValidText(manifest.license, 64)) {
    fail("license must be text of at most 64 chars");
  }
  if (manifest.homepage !== undefined) {
    let url = null;
    try { url = new URL(manifest.homepage); } catch { /* rejected below */ }
    if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) {
      fail("homepage must be an http(s) URL");
    }
  }
  const entry = manifest.entry;
  if (typeof entry !== "string" || !entry.endsWith(".cjs")
      || entry.includes("..") || entry.includes("\\")
      || entry.startsWith("/")) {
    fail("entry must be a .cjs file inside the addon folder");
  }

  // Engines: the MotionCraft and addon-API ranges this addon supports.
  const engines = manifest.engines === undefined ? {} : manifest.engines;
  if (!isPlainObject(engines)) fail("engines must be an object");
  rejectUnknownFields(engines, new Set(["motioncraft", "api"]), "engines");
  for (const key of ["motioncraft", "api"]) {
    if (engines[key] !== undefined && !isValidRange(engines[key])) {
      fail(`engines.${key} is not a valid version range: ${JSON.stringify(engines[key])}`);
    }
  }

  // Capabilities: import/export entry points the UI renders.
  const capabilities = manifest.capabilities === undefined
    ? [] : manifest.capabilities;
  if (!Array.isArray(capabilities) || capabilities.length > 8) {
    fail("capabilities must be an array of at most 8 entries");
  }
  const capabilityIds = new Set();
  for (const capability of capabilities) {
    if (!isPlainObject(capability)) fail("each capability must be an object");
    rejectUnknownFields(capability, CAPABILITY_FIELDS, "capability");
    if (!CAPABILITY_TYPES.has(capability.type)) {
      fail(`capability type must be import-link, import-file, or export-file, got ${JSON.stringify(capability.type)}`);
    }
    if (typeof capability.id !== "string"
        || !ID_PATTERN.test(capability.id)) {
      fail("capability id must be lowercase letters, digits, and dashes");
    }
    if (capabilityIds.has(capability.id)) {
      fail(`duplicate capability id "${capability.id}"`);
    }
    capabilityIds.add(capability.id);
    if (!isValidText(capability.label, 80)) {
      fail(`capability "${capability.id}" label is required`);
    }
    if (capability.type === "import-link"
        && !isValidText(capability.placeholder, 120)) {
      fail(`capability "${capability.id}" placeholder is required for import-link`);
    }
    if (capability.placeholder !== undefined
        && !isValidText(capability.placeholder, 120)) {
      fail(`capability "${capability.id}" placeholder is invalid`);
    }
    if (!isValidText(capability.buttonLabel, 32)) {
      fail(`capability "${capability.id}" buttonLabel is required`);
    }
    if (capability.accept !== undefined
        && !isValidText(capability.accept, 120)) {
      fail(`capability "${capability.id}" accept is invalid`);
    }
  }

  // Contributions: declarative placements into host slots.
  const contributions = manifest.contributions === undefined
    ? [] : manifest.contributions;
  if (!Array.isArray(contributions) || contributions.length > 32) {
    fail("contributions must be an array of at most 32 entries");
  }
  const contributionIds = new Set();
  for (const contribution of contributions) {
    if (!isPlainObject(contribution)) fail("each contribution must be an object");
    rejectUnknownFields(contribution, CONTRIBUTION_FIELDS, "contribution");
    if (!CONTRIBUTION_KINDS.has(contribution.kind)) {
      fail(`contribution kind must be menu, panel, tool, effect-provider, or render-pass, got ${JSON.stringify(contribution.kind)}`);
    }
    if (typeof contribution.id !== "string"
        || !ID_PATTERN.test(contribution.id)) {
      fail("contribution id must be lowercase letters, digits, and dashes");
    }
    if (contributionIds.has(contribution.id)) {
      fail(`duplicate contribution id "${contribution.id}"`);
    }
    contributionIds.add(contribution.id);
    if (typeof contribution.slot !== "string"
        || !SLOT_PATTERN.test(contribution.slot)) {
      fail(`contribution "${contribution.id}" slot must be a lowercase slot name`);
    }
    if (contribution.priority !== undefined
        && (!Number.isInteger(contribution.priority)
          || contribution.priority < -1000
          || contribution.priority > 1000)) {
      fail(`contribution "${contribution.id}" priority must be an integer from -1000 to 1000`);
    }
    if (contribution.label !== undefined
        && !isValidText(contribution.label, 80)) {
      fail(`contribution "${contribution.id}" label is invalid`);
    }
    if (["menu", "panel", "tool"].includes(contribution.kind)
        && !isValidText(contribution.label, 80)) {
      fail(`contribution "${contribution.id}" label is required for kind ${contribution.kind}`);
    }
    if (contribution.capabilityId !== undefined
        && !capabilityIds.has(contribution.capabilityId)) {
      fail(`contribution "${contribution.id}" references unknown capabilityId ${JSON.stringify(contribution.capabilityId)}`);
    }
  }

  if (!capabilities.length && !contributions.length) {
    fail("manifest must declare at least one capability or contribution");
  }

  // Permissions: granular, user-approved before any addon code loads.
  let permissions;
  if (manifest.permissions === undefined) {
    if (manifest.schemaVersion === MANIFEST_SCHEMA_VERSION) {
      fail("permissions is required for schemaVersion 1 manifests");
    }
    permissions = [...new Set(capabilities.map((capability) => capability.type))];
    if (contributions.length) permissions.push("contributions");
  } else {
    if (!Array.isArray(manifest.permissions)
        || manifest.permissions.length > PERMISSIONS.size) {
      fail("permissions must be an array of permission names");
    }
    permissions = [];
    for (const permission of manifest.permissions) {
      if (!PERMISSIONS.has(permission)) {
        fail(`unknown permission ${JSON.stringify(permission)}`
          + ` (known: ${[...PERMISSIONS].join(", ")})`);
      }
      if (permissions.includes(permission)) {
        fail(`duplicate permission "${permission}"`);
      }
      permissions.push(permission);
    }
  }
  for (const capability of capabilities) {
    if (!permissions.includes(capability.type)) {
      fail(`capability "${capability.id}" needs the "${capability.type}" permission declared`);
    }
  }
  if (contributions.length && !permissions.includes("contributions")) {
    fail("declared contributions need the \"contributions\" permission");
  }

  const dependencies = validateIdMap(
    manifest.dependencies, "dependencies", manifest.id);
  const conflicts = validateIdMap(
    manifest.conflicts, "conflicts", manifest.id);
  for (const id of Object.keys(dependencies)) {
    if (id in conflicts) {
      fail(`addon "${id}" cannot be both a dependency and a conflict`);
    }
  }

  // Normalized copy: defaults filled, caller data never mutated.
  return {
    ...manifest,
    schemaVersion: manifest.schemaVersion ?? null,
    description: manifest.description || "",
    capabilities,
    contributions: contributions.map((contribution) => ({
      priority: 0, label: "", capabilityId: null, ...contribution,
    })),
    permissions,
    engines,
    dependencies,
    conflicts,
  };
}

// Why this addon cannot run on this host, or null when it can.
function engineMismatch(manifest, hostVersion, apiVersion = ADDON_API_VERSION) {
  const engines = manifest.engines || {};
  if (engines.motioncraft
      && !satisfiesRange(hostVersion, engines.motioncraft)) {
    return `requires MotionCraft ${engines.motioncraft}, this host is ${hostVersion}`;
  }
  if (engines.api && !satisfiesRange(apiVersion, engines.api)) {
    return `requires addon API ${engines.api}, this host provides ${apiVersion}`;
  }
  return null;
}

function publicManifest(manifest) {
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    category: manifest.category,
    description: manifest.description || "",
    author: manifest.author || "",
    license: manifest.license || "",
    homepage: manifest.homepage || "",
    schemaVersion: manifest.schemaVersion ?? null,
    engines: manifest.engines || {},
    permissions: [...(manifest.permissions || [])],
    dependencies: { ...(manifest.dependencies || {}) },
    conflicts: { ...(manifest.conflicts || {}) },
    capabilities: (manifest.capabilities || []).map((capability) => ({
      type: capability.type, id: capability.id, label: capability.label,
      placeholder: capability.placeholder || "",
      buttonLabel: capability.buttonLabel,
      accept: capability.accept || "",
    })),
    contributions: (manifest.contributions || []).map((contribution) => ({
      kind: contribution.kind, id: contribution.id,
      slot: contribution.slot, priority: contribution.priority ?? 0,
      label: contribution.label || "",
      capabilityId: contribution.capabilityId || null,
    })),
  };
}

module.exports = {
  ID_PATTERN, SLOT_PATTERN, ADDON_API_VERSION, MANIFEST_SCHEMA_VERSION,
  PERMISSIONS, CAPABILITY_TYPES, CONTRIBUTION_KINDS,
  parseSemver, isSemver, compareSemver, isValidRange, satisfiesRange,
  validateManifest, engineMismatch, publicManifest,
};
