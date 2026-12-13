const ACCENT_COLOR = '#00e5ff';
const VALUE_COLOR = '#e5e5e5';
const BADGE_BACKGROUND = '#1e222d';
const BADGE_FONT_FAMILY = "'Space Grotesk', -apple-system, sans-serif";

function pixelRatio() {
  return window.devicePixelRatio || 1;
}

function fitCanvasToDisplaySize(canvas, fallbackWidth, fallbackHeight) {
  const bounds = canvas.getBoundingClientRect();
  const ratio = pixelRatio();
  const width = Math.round((bounds.width || fallbackWidth) * ratio);
  const height = Math.round((bounds.height || fallbackHeight) * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

function watchCanvasSize(canvas, onResize) {
  const observer = new ResizeObserver(onResize);
  observer.observe(canvas);
  setTimeout(onResize, 0);
}

function capturePointer(canvas, pointerId) {
  try {
    canvas.setPointerCapture(pointerId);
  } catch {
    canvas.dataset.pointerCaptureFailed = 'true';
  }
}

function releasePointer(canvas, pointerId) {
  try {
    canvas.releasePointerCapture(pointerId);
  } catch {
    canvas.dataset.pointerCaptureFailed = 'true';
  }
}

function roundToOneDecimal(value) {
  return Math.round(value * 10) / 10;
}

function createValueSpinner(canvas, options) {
  if (!canvas) return null;
  const context = canvas.getContext('2d');
  const drag = { active: false, startClientX: 0, startValue: 0 };

  function paintTicks() {
    if (!context) return;
    const width = canvas.width;
    const height = canvas.height;
    context.clearRect(0, 0, width, height);
    if (!width || !height) return;

    const ratio = pixelRatio();
    const centerX = width / 2;
    const tickGap = 5.5 * ratio;
    const step = options.step || 1;
    const currentValue = options.getVal();
    const scrollOffset = (currentValue / step) * tickGap;
    const ticksPerSide = Math.ceil(centerX / tickGap) + 2;
    const centerTickIndex = Math.round(currentValue / step);

    context.lineWidth = ratio;
    context.lineCap = 'round';

    for (
      let tickIndex = centerTickIndex - ticksPerSide;
      tickIndex <= centerTickIndex + ticksPerSide;
      tickIndex += 1
    ) {
      const tickX = centerX + tickIndex * tickGap - scrollOffset;
      if (tickX < 0 || tickX > width) continue;
      const fade = Math.max(0, 1 - Math.abs(tickX - centerX) / centerX);
      const majorTick = tickIndex % 10 === 0;
      const inset = (majorTick ? 6 : 14) * ratio;
      context.strokeStyle = majorTick
        ? `rgba(255, 255, 255, ${fade * 0.95})`
        : `rgba(112, 121, 140, ${fade * 0.65})`;
      context.beginPath();
      context.moveTo(tickX, inset);
      context.lineTo(tickX, height - inset);
      context.stroke();
    }

    context.beginPath();
    context.strokeStyle = ACCENT_COLOR;
    context.lineWidth = 1.5 * ratio;
    context.moveTo(centerX, 0);
    context.lineTo(centerX, height);
    context.stroke();
  }

  function resize() {
    fitCanvasToDisplaySize(canvas, 120, 45);
    paintTicks();
  }

  function clampedDragValue(clientX) {
    const step = options.step || 1;
    const sensitivity = options.isAngle ? 0.5 : 0.8;
    const travelled = clientX - drag.startClientX;
    let nextValue = drag.startValue - travelled * step * sensitivity;
    if (options.min !== undefined) nextValue = Math.max(options.min, nextValue);
    if (options.max !== undefined) nextValue = Math.min(options.max, nextValue);
    return step >= 1 ? Math.round(nextValue) : roundToOneDecimal(nextValue);
  }

  canvas.addEventListener('pointerdown', (event) => {
    drag.active = true;
    drag.startClientX = event.clientX;
    drag.startValue = options.getVal();
    capturePointer(canvas, event.pointerId);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!drag.active) return;
    const nextValue = clampedDragValue(event.clientX);
    options.setVal(nextValue);
    paintTicks();
    options.onChange?.(nextValue);
  });

  function finishDrag(event) {
    if (!drag.active) return;
    drag.active = false;
    releasePointer(canvas, event.pointerId);
    paintTicks();
    options.onEnd?.(options.getVal());
  }

  canvas.addEventListener('pointerup', finishDrag);
  canvas.addEventListener('pointercancel', finishDrag);
  watchCanvasSize(canvas, resize);

  return { redraw: paintTicks, resize };
}

function pointerAngleDegrees(canvas, event) {
  const bounds = canvas.getBoundingClientRect();
  const centerX = bounds.left + bounds.width / 2;
  const centerY = bounds.top + bounds.height / 2;
  return Math.atan2(event.clientY - centerY, event.clientX - centerX) * (180 / Math.PI);
}

function shortestAngleDifference(nextAngle, previousAngle) {
  let difference = nextAngle - previousAngle;
  if (difference > 180) difference -= 360;
  else if (difference < -180) difference += 360;
  return difference;
}

function paintAngleBadge(context, centerX, centerY, ratio, angleDegrees, fullTurns) {
  const badgeWidth = 90 * ratio;
  const badgeHeight = 32 * ratio;
  context.beginPath();
  context.roundRect(
    centerX - badgeWidth / 2,
    centerY - badgeHeight / 2,
    badgeWidth,
    badgeHeight,
    6 * ratio,
  );
  context.fillStyle = BADGE_BACKGROUND;
  context.fill();
  context.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  context.lineWidth = ratio;
  context.stroke();
  context.textBaseline = 'middle';

  if (!fullTurns) {
    context.textAlign = 'center';
    context.font = `bold ${12 * ratio}px ${BADGE_FONT_FAMILY}`;
    context.fillStyle = VALUE_COLOR;
    context.fillText(`${roundToOneDecimal(angleDegrees).toFixed(1)}°`, centerX, centerY);
    return;
  }

  const turnLabel = `${angleDegrees < 0 ? '-' : '+'}${fullTurns}× `;
  const remainderLabel = `${Math.abs(roundToOneDecimal(angleDegrees % 360)).toFixed(1)}°`;
  context.font = `bold ${10 * ratio}px ${BADGE_FONT_FAMILY}`;
  const turnLabelWidth = context.measureText(turnLabel).width;
  context.font = `bold ${12 * ratio}px ${BADGE_FONT_FAMILY}`;
  const remainderWidth = context.measureText(remainderLabel).width;
  const textStartX = centerX - (turnLabelWidth + remainderWidth) / 2;

  context.textAlign = 'left';
  context.fillStyle = '#8c93a7';
  context.font = `bold ${10 * ratio}px ${BADGE_FONT_FAMILY}`;
  context.fillText(turnLabel, textStartX, centerY);
  context.fillStyle = VALUE_COLOR;
  context.font = `bold ${12 * ratio}px ${BADGE_FONT_FAMILY}`;
  context.fillText(remainderLabel, textStartX + turnLabelWidth, centerY);
}

function createRotateView(canvas, options) {
  if (!canvas) return null;
  const context = canvas.getContext('2d');
  const drag = { active: false, startPointerAngle: 0, startValueAngle: 0 };

  function paintDial() {
    if (!context) return;
    const width = canvas.width;
    const height = canvas.height;
    context.clearRect(0, 0, width, height);
    if (!width || !height) return;

    const ratio = pixelRatio();
    const centerX = width / 2;
    const centerY = height / 2;
    const ringRadius = Math.min(centerX, centerY) - 20 * ratio;
    if (ringRadius <= 0) return;

    const angleDegrees = options.getVal();
    const fullTurns = Math.floor(Math.abs(angleDegrees) / 360);
    const topOfRing = -Math.PI / 2;
    const angleRadians = (angleDegrees * Math.PI) / 180;

    context.beginPath();
    context.arc(centerX, centerY, ringRadius, 0, Math.PI * 2);
    context.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    context.lineWidth = 3.5 * ratio;
    context.stroke();

    if (Math.abs(angleDegrees) > 0.01) {
      context.beginPath();
      context.arc(
        centerX,
        centerY,
        ringRadius,
        topOfRing,
        topOfRing + angleRadians,
        angleDegrees < 0,
      );
      context.strokeStyle = ACCENT_COLOR;
      context.lineWidth = (fullTurns > 0 ? 5.5 : 3.5) * ratio;
      context.lineCap = 'round';
      context.stroke();
    }

    const handleAngle = topOfRing + angleRadians;
    const handleX = centerX + ringRadius * Math.cos(handleAngle);
    const handleY = centerY + ringRadius * Math.sin(handleAngle);

    context.beginPath();
    context.arc(handleX, handleY, 7 * ratio, 0, Math.PI * 2);
    context.fillStyle = ACCENT_COLOR;
    context.shadowColor = 'rgba(0, 229, 255, 0.5)';
    context.shadowBlur = 8 * ratio;
    context.fill();
    context.shadowBlur = 0;

    context.beginPath();
    context.arc(handleX, handleY, 3.5 * ratio, 0, Math.PI * 2);
    context.fillStyle = '#ffffff';
    context.fill();

    paintAngleBadge(context, centerX, centerY, ratio, angleDegrees, fullTurns);
  }

  function resize() {
    fitCanvasToDisplaySize(canvas, 180, 180);
    paintDial();
  }

  canvas.addEventListener('pointerdown', (event) => {
    drag.active = true;
    capturePointer(canvas, event.pointerId);
    drag.startPointerAngle = pointerAngleDegrees(canvas, event);
    drag.startValueAngle = options.getVal();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!drag.active) return;
    const travelled = shortestAngleDifference(
      pointerAngleDegrees(canvas, event),
      drag.startPointerAngle,
    );
    const nextAngle = roundToOneDecimal(drag.startValueAngle + travelled);
    options.setVal(nextAngle);
    paintDial();
    options.onChange?.(nextAngle);
  });

  function finishDrag(event) {
    if (!drag.active) return;
    drag.active = false;
    releasePointer(canvas, event.pointerId);
    paintDial();
    options.onEnd?.(options.getVal());
  }

  canvas.addEventListener('pointerup', finishDrag);
  canvas.addEventListener('pointercancel', finishDrag);
  watchCanvasSize(canvas, resize);

  return { redraw: paintDial, resize };
}

export { createValueSpinner, createRotateView };
