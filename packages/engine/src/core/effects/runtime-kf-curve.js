import { sharedRuntimeState as state } from '../state/runtime-shared.js';

export function initRuntimeKfCurve(ctx) {
  const log = (message) => state.appendLogMessage(message);
  const currentPropsLayer = (...args) => ctx.currentPropsLayer(...args);
  const currentTransform = (...args) => ctx.currentTransform(...args);
  const keyableChannel = (...args) => ctx.keyableChannel(...args);
  const removeKeyframeAtPlayhead = (...args) => ctx.removeKeyframeAtPlayhead(...args);
  const setKeyframeEasing = (...args) => ctx.setKeyframeEasing(...args);

  function openCurveEditor(options) {
    if (typeof window.openAnimationCurvePanel === 'function') {
      window.openAnimationCurvePanel(options);
      return;
    }
    const layer = currentPropsLayer();
    if (!layer || !layer.transform || document.getElementById('mc-curve-back')) return;

    const properties = [
      ['loc', 'Position'],
      ['rot', 'Rotation'],
      ['sc', 'Scale'],
      ['op', 'Opacity'],
    ];
    const available = properties.filter(([propertyName]) => {
      const channel = keyableChannel(layer.transform, propertyName);
      return channel && channel.keyframes && channel.keyframes.length >= 2;
    });
    if (!available.length) {
      log('[EDIT] add a keyframe first (◇ button in the transform panel)');
      return;
    }
    const initialProperty = ctx.activeCurveProperty
      && available.some(([propertyName]) => propertyName === ctx.activeCurveProperty)
      ? ctx.activeCurveProperty
      : available[0][0];

    const backdrop = document.createElement('div');
    backdrop.id = 'mc-curve-back';
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:100005;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px';
    const propertyOptions = available
      .map(([propertyName, label]) => `<option value="${propertyName}">${label}</option>`)
      .join('');
    backdrop.innerHTML = '<div class="mc-dialog" style="max-width:460px"><h2>Curve Editor</h2>'
      + `<label class="field">Property<select id="mc-curve-prop">${propertyOptions}</select></label>`
      + '<canvas id="mc-curve-canvas" width="420" height="150" style="width:100%;background:#0c0e14;border:1px solid var(--line2);border-radius:8px"></canvas>'
      + '<div class="mc-props-sec">Easing preset</div><div class="mc-chips" id="mc-curve-presets" style="margin-bottom:8px"><button type="button" class="mc-chip" data-easing="linear">Linear</button><button type="button" class="mc-chip" data-easing="bezier 0.42 0.0 1.0 1.0">Ease In</button><button type="button" class="mc-chip" data-easing="bezier 0.0 0.0 0.58 1.0">Ease Out</button><button type="button" class="mc-chip" data-easing="bezier 0.42 0.0 0.58 1.0">Ease In-Out</button></div>'
      + '<button class="btn sm" type="button" id="mc-curve-delkf" style="margin-right:6px">✕ Delete KF at Playhead</button><button class="btn sm primary" type="button" id="mc-curve-close">Close</button></div>';
    document.body.appendChild(backdrop);

    const propertySelect = backdrop.querySelector('#mc-curve-prop');
    propertySelect.value = initialProperty;
    const canvas = backdrop.querySelector('#mc-curve-canvas');
    const context = canvas.getContext('2d');

    function drawCurve() {
      const transform = currentTransform();
      const channel = transform && keyableChannel(transform, propertySelect.value);
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (!channel || !channel.keyframes || channel.keyframes.length < 2) return;

      const keyframes = [...channel.keyframes].sort((left, right) => left.timeSec - right.timeSec);
      const firstTime = keyframes[0].timeSec;
      const lastTime = keyframes[keyframes.length - 1].timeSec;
      const timeSpan = Math.max(0.001, lastTime - firstTime);
      let minValue = Infinity;
      let maxValue = -Infinity;
      keyframes.forEach((keyframe) => {
        keyframe.value.forEach((value) => {
          minValue = Math.min(minValue, value);
          maxValue = Math.max(maxValue, value);
        });
      });
      if (maxValue === minValue) maxValue = minValue + 1;

      const xAt = (timeSec) => (timeSec - firstTime) / timeSpan * canvas.width;
      const yAt = (value) => canvas.height
        - (value - minValue) / (maxValue - minValue) * (canvas.height - 12) - 6;

      context.strokeStyle = 'rgba(255,255,255,.06)';
      context.beginPath();
      for (let index = 0; index <= 4; index += 1) {
        const x = index / 4 * canvas.width;
        context.moveTo(x, 0);
        context.lineTo(x, canvas.height);
      }
      context.stroke();

      context.strokeStyle = '#2FBF71';
      context.beginPath();
      keyframes.forEach((keyframe, index) => {
        if (index) context.lineTo(xAt(keyframe.timeSec), yAt(keyframe.value[0]));
        else context.moveTo(xAt(keyframe.timeSec), yAt(keyframe.value[0]));
      });
      context.stroke();

      const playheadLocalSec = state.playheadTimeMs / 1000
        - ((layer && layer.startMs) || 0) / 1000;
      const playheadX = (playheadLocalSec - firstTime) / timeSpan * canvas.width;
      context.strokeStyle = 'rgba(255,150,80,.9)';
      context.beginPath();
      context.moveTo(playheadX, 0);
      context.lineTo(playheadX, canvas.height);
      context.stroke();

      keyframes.forEach((keyframe) => {
        context.beginPath();
        context.arc(xAt(keyframe.timeSec), yAt(keyframe.value[0]), 4, 0, 7);
        context.fillStyle = '#fff';
        context.fill();
      });
    }

    propertySelect.addEventListener('change', drawCurve);
    backdrop.querySelector('#mc-curve-presets').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-easing]');
      if (!button) return;
      setKeyframeEasing(propertySelect.value, button.dataset.easing);
      drawCurve();
    });
    backdrop.querySelector('#mc-curve-delkf').addEventListener('click', () => {
      removeKeyframeAtPlayhead(propertySelect.value);
      drawCurve();
    });
    backdrop.querySelector('#mc-curve-close').addEventListener('click', () => backdrop.remove());
    backdrop.addEventListener('pointerdown', (event) => {
      if (event.target === backdrop) backdrop.remove();
    });
    drawCurve();
  }

  return { openCurveEditor };
}
