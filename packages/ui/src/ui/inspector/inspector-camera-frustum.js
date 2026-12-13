export const FOG_SWATCHES = ['#ffffff', '#000000', '#888888', '#64b5f6', '#ffb74d', '#ba68c8', '#81c784', '#e57373'];

export function drawFrustumCanvas(canvas, layer) {
  const context = canvas?.getContext('2d');
  if (!context) return;

  const bounds = canvas.getBoundingClientRect();
  const pixelRatio = window.devicePixelRatio || 1;
  const width = bounds.width || canvas.width || 300;
  const height = bounds.height || canvas.height || 72;
  const backingWidth = Math.round(width * pixelRatio);
  const backingHeight = Math.round(height * pixelRatio);
  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth;
    canvas.height = backingHeight;
  }
  context.resetTransform();
  context.scale(pixelRatio, pixelRatio);
  context.clearRect(0, 0, width, height);

  const centerY = height / 2;
  const lensX = 28;
  const farX = width - 16;
  const perspective = !layer.cameraType || layer.cameraType === 'perspective';
  let nearTop;
  let nearBottom;
  let farTop;
  let farBottom;

  if (perspective) {
    const fieldOfView = layer.fov > 0 ? layer.fov : 60;
    const halfAngle = (fieldOfView / 2) * Math.PI / 180;
    const spread = Math.min(centerY - 6, (farX - lensX) * Math.tan(halfAngle) * 0.45);
    nearTop = centerY - 6;
    nearBottom = centerY + 6;
    farTop = Math.max(4, centerY - spread);
    farBottom = Math.min(height - 4, centerY + spread);
    const gradient = context.createLinearGradient(lensX, centerY, farX, centerY);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(lensX, nearTop);
    context.lineTo(farX, farTop);
    context.lineTo(farX, farBottom);
    context.lineTo(lensX, nearBottom);
    context.closePath();
    context.fill();
  } else {
    nearTop = farTop = centerY - 16;
    nearBottom = farBottom = centerY + 16;
    context.fillStyle = 'rgba(255, 255, 255, 0.08)';
    context.fillRect(lensX, farTop, farX - lensX, farBottom - farTop);
  }

  context.strokeStyle = '#e5e5e5';
  context.lineWidth = 1.8;
  context.setLineDash(perspective ? [] : [5, 5]);
  context.beginPath();
  context.moveTo(lensX, nearTop);
  context.lineTo(farX, farTop);
  context.moveTo(lensX, nearBottom);
  context.lineTo(farX, farBottom);
  context.stroke();
  context.setLineDash([]);

  context.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(farX, farTop);
  context.lineTo(farX, farBottom);
  context.stroke();

  context.fillStyle = '#ffffff';
  context.beginPath();
  context.arc(lensX - 6, centerY, 4, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  context.lineWidth = 1.2;
  context.strokeRect(lensX - 18, centerY - 9, 12, 18);
}

export function steppedRangeMarkup(control) {
  return `
    <div class="mc-camera-param-block"${control.topMargin ? ' style="margin-top:12px;"' : ''}>
      <div class="mc-param-header">
        <span class="mc-param-label">${control.label}</span>
        <span class="mc-val-readout" id="${control.readoutId}">${control.readout}</span>
      </div>
      <div class="mc-val-stepper">
        <button type="button" class="mc-cam-step-btn" id="${control.decreaseId}">-</button>
        <input type="range" id="${control.sliderId}" class="mc-vol-slider"
          min="${control.min}" max="${control.max}" step="${control.step}" value="${control.value}">
        <button type="button" class="mc-cam-step-btn" id="${control.increaseId}">+</button>
      </div>
    </div>`;
}

export function prepareCameraLayer(layer) {
  layer.cameraType ||= 'perspective';
  if (typeof layer.fov !== 'number' || layer.fov <= 0) layer.fov = 60;
  if (typeof layer.cameraZoom !== 'number' || layer.cameraZoom <= 0) {
    const location = layer.transform?.location;
    const locationValues = Array.isArray(location?.value) ? location.value : location;
    layer.cameraZoom = (Array.isArray(locationValues) && locationValues[2]) || 500;
  }
  layer.focusBlur ??= {
    enabled: false,
    distance: layer.cameraZoom || 500,
    depthOfField: 100,
    strength: 0.5,
  };
  layer.fog ??= {
    enabled: false,
    color: [1, 1, 1, 1],
    nearZ: 0,
    farZ: Math.round((layer.cameraZoom || 500) * 1.5),
  };
}
