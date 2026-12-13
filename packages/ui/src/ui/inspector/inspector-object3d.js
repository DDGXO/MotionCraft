// Inspector panel for experimental 3D layers (object3d and light).
// Numeric fields edit the same channels the renderer evaluates;
// the diamond buttons insert keyframes per axis through the shared
// keyframe system (loc carries xyz, rotX/rotY are their own tracks).

function channelValue(channel, fallback) {
  if (channel && Array.isArray(channel.value) && channel.value[0] !== undefined) {
    return Number(channel.value[0]);
  }
  if (channel && typeof channel.value === 'number') return channel.value;
  return fallback;
}

export function renderObject3dOptions(host, layer) {
  if (!layer) return;
  const app = window.__MC_INTERNAL || {};
  let snapshotBeforeEdit = null;

  const beginEdit = () => {
    if (!snapshotBeforeEdit && app.sceneSnapshot) {
      snapshotBeforeEdit = app.sceneSnapshot();
    }
  };
  const commitEdit = () => {
    if (snapshotBeforeEdit && app.pushUndo) app.pushUndo(snapshotBeforeEdit);
    snapshotBeforeEdit = null;
    layer.userTouched = true;
    app.isDirty = true;
    app.renderTimeline?.();
    app.scheduleProjectSave?.();
    if (app.renderEngine) {
      try { app.renderEngine.renderAt(app.playheadTimeMs || 0); } catch {}
    }
  };
  const ensureChannel = (name, fallback) => {
    layer.transform ||= {};
    if (!layer.transform[name]) {
      layer.transform[name] = { value: [fallback], keyframes: [] };
    }
    return layer.transform[name];
  };
  const setChannel = (name, fallback, value) => {
    const channel = ensureChannel(name, fallback);
    if (app.setKeyableValue) app.setKeyableValue(channel, value, layer);
    else channel.value = [value];
  };

  const transform = layer.transform || {};
  const location = Array.isArray(transform.location?.value)
    ? transform.location.value : [0, 0, 0];
  const isObject = layer.tag === 'object3d';
  const settings = isObject ? (layer.object3d || {}) : (layer.light || {});
  const dimensions = settings.dimensions || [200, 200, 200];

  const field = (id, label, value, step = '1') => `
    <label style="flex:1;min-width:70px;font-size:.72rem;color:var(--muted,#9aa)">${label}
      <input type="number" id="${id}" step="${step}" value="${value}"
        style="width:100%;margin-top:4px;background:var(--card,#1c1f26);border:1px solid var(--line2,#333);border-radius:8px;color:var(--text,#eee);padding:7px 8px">
    </label>`;
  const row = (inner) => `
    <div style="display:flex;gap:8px;margin-bottom:10px">${inner}</div>`;
  const kfButton = (property, label) => `
    <button type="button" class="btn sm" data-kf="${property}"
      title="Add ${label} keyframe at playhead">◇ ${label}</button>`;

  host.innerHTML = `
    <div style="padding:12px;overflow:auto">
      <div style="font-weight:600;margin-bottom:10px">
        ${isObject ? '3D Object (experimental)' : 'Light (experimental)'}
      </div>
      ${row(
        field('mc-3d-z', 'Z position', Math.round(location[2] || 0))
        + field('mc-3d-rotx', 'Rot X °',
          channelValue(transform.rotationX, 0).toFixed(1), '0.1')
        + field('mc-3d-roty', 'Rot Y °',
          channelValue(transform.rotationY, 0).toFixed(1), '0.1')
        + field('mc-3d-scalez', 'Scale Z %',
          (channelValue(transform.scaleZ, 1) * 100).toFixed(1), '0.1'),
      )}
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">
        ${kfButton('loc', 'Position')}
        ${kfButton('rotX', 'Rot X')}
        ${kfButton('rotY', 'Rot Y')}
        ${kfButton('rot', 'Rot Z')}
      </div>
      ${isObject ? `
      <label style="display:block;font-size:.72rem;color:var(--muted,#9aa);margin-bottom:10px">Primitive
        <select id="mc-3d-primitive"
          style="width:100%;margin-top:4px;background:var(--card,#1c1f26);border:1px solid var(--line2,#333);border-radius:8px;color:var(--text,#eee);padding:7px 8px">
          ${['box', 'sphere', 'plane', 'model'].map((name) => `
            <option value="${name}" ${settings.primitive === name ? 'selected' : ''}>
              ${name === 'model' ? 'GLB Model' : name[0].toUpperCase() + name.slice(1)}
            </option>`).join('')}
        </select>
      </label>
      ${settings.modelName
        ? `<div style="font-size:.75rem;margin-bottom:10px">Model: ${settings.modelName}</div>`
        : ''}
      ${row(
        field('mc-3d-dimx', 'Size X', Math.round(dimensions[0] || 200))
        + field('mc-3d-dimy', 'Size Y', Math.round(dimensions[1] || 200))
        + field('mc-3d-dimz', 'Size Z', Math.round(dimensions[2] || 200)),
      )}
      ${row(
        field('mc-3d-rough', 'Roughness',
          settings.roughness === undefined ? 0.55 : settings.roughness, '0.05')
        + field('mc-3d-metal', 'Metalness',
          settings.metalness === undefined ? 0.05 : settings.metalness, '0.05'),
      )}` : `
      <label style="display:block;font-size:.72rem;color:var(--muted,#9aa);margin-bottom:10px">Light type
        <select id="mc-3d-lightkind"
          style="width:100%;margin-top:4px;background:var(--card,#1c1f26);border:1px solid var(--line2,#333);border-radius:8px;color:var(--text,#eee);padding:7px 8px">
          ${['point', 'directional', 'ambient'].map((name) => `
            <option value="${name}" ${settings.kind === name ? 'selected' : ''}>
              ${name[0].toUpperCase() + name.slice(1)}
            </option>`).join('')}
        </select>
      </label>
      ${row(
        field('mc-3d-intensity', 'Intensity',
          settings.intensity === undefined ? 1 : settings.intensity, '0.1')
        + field('mc-3d-range', 'Range (0 = auto)', settings.range || 0, '10'),
      )}`}
      <div style="font-size:.72rem;color:var(--muted,#9aa)">
        Color comes from Fill Style. Parenting follows the layer parent:
        the whole parent transform chain applies as a 3D matrix.
      </div>
    </div>`;

  const bindNumber = (id, apply) => {
    const input = host.querySelector('#' + id);
    if (!input) return;
    input.addEventListener('change', () => {
      beginEdit();
      apply(Number(input.value) || 0);
      commitEdit();
    });
  };
  bindNumber('mc-3d-z', (value) => {
    const channel = ensureChannel('location', 0);
    const current = Array.isArray(channel.value) ? channel.value : [0, 0, 0];
    const next = [current[0] || 0, current[1] || 0, value];
    if (app.setKeyableValue) app.setKeyableValue(channel, next, layer);
    else channel.value = next;
  });
  bindNumber('mc-3d-rotx', (value) => setChannel('rotationX', 0, value));
  bindNumber('mc-3d-roty', (value) => setChannel('rotationY', 0, value));
  bindNumber('mc-3d-scalez', (value) => setChannel('scaleZ', 1, value / 100));

  host.querySelectorAll('button[data-kf]').forEach((button) => {
    button.addEventListener('click', () => {
      const property = button.dataset.kf;
      if (typeof window.insertKeyframe === 'function') {
        window.insertKeyframe(property, layer);
      } else if (app.insertKeyframe) {
        app.insertKeyframe(property, layer);
      }
      app.isDirty = true;
      app.renderTimeline?.();
    });
  });

  if (isObject) {
    const primitive = host.querySelector('#mc-3d-primitive');
    primitive?.addEventListener('change', () => {
      beginEdit();
      layer.object3d = layer.object3d || {};
      layer.object3d.primitive = primitive.value;
      commitEdit();
    });
    for (const [id, axis] of [
      ['mc-3d-dimx', 0], ['mc-3d-dimy', 1], ['mc-3d-dimz', 2],
    ]) {
      bindNumber(id, (value) => {
        layer.object3d = layer.object3d || {};
        const next = Array.isArray(layer.object3d.dimensions)
          ? layer.object3d.dimensions.slice() : [200, 200, 200];
        next[axis] = Math.max(1, value);
        layer.object3d.dimensions = next;
      });
    }
    bindNumber('mc-3d-rough', (value) => {
      layer.object3d = layer.object3d || {};
      layer.object3d.roughness = Math.max(0, Math.min(1, value));
    });
    bindNumber('mc-3d-metal', (value) => {
      layer.object3d = layer.object3d || {};
      layer.object3d.metalness = Math.max(0, Math.min(1, value));
    });
  } else {
    const kind = host.querySelector('#mc-3d-lightkind');
    kind?.addEventListener('change', () => {
      beginEdit();
      layer.light = layer.light || {};
      layer.light.kind = kind.value;
      commitEdit();
    });
    bindNumber('mc-3d-intensity', (value) => {
      layer.light = layer.light || {};
      layer.light.intensity = Math.max(0, value);
    });
    bindNumber('mc-3d-range', (value) => {
      layer.light = layer.light || {};
      layer.light.range = Math.max(0, value);
    });
  }
}
