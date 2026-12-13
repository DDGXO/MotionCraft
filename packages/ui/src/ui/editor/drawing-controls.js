const STROKE_WIDTHS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
  22, 24, 26, 28, 30, 33, 36, 40, 45, 50, 60, 70, 80, 90, 100, 120, 140, 160, 180, 200, 250, 300,
];
const SWATCH_COLORS = ['#ffffff', '#2fbf71', '#00c2ff', '#ffcc00', '#ff3b30', '#af52de', '#5856d6', '#191a1c'];
const TOOL_BUTTONS = [
  ['mc-draw-tool-pen', 'pen'],
  ['mc-draw-tool-brush', 'brush'],
  ['mc-draw-tool-fill', 'fill'],
  ['mc-draw-tool-eraser', 'eraser'],
];

const byId = (id) => document.getElementById(id);

function onClick(id, handler) {
  const node = byId(id);
  if (node) node.addEventListener('click', handler);
}

export function createDrawingControls(drawing, hooks) {
  function initDrawingUI() {
    if (drawing.controlsReady) return;
    drawing.controlsReady = true;

    onClick('mc-btn-drawing-back', () => {
      if (drawing.strokes.length > 0) hooks.commitDrawing();
      else hooks.closeDrawingMode(false);
    });
    onClick('mc-btn-draw-done', () => hooks.commitDrawing());
    onClick('mc-btn-draw-undo', () => {
      if (drawing.strokes.length === 0) return;
      drawing.redoStack.push(drawing.strokes.pop());
      hooks.syncHistoryButtons();
      hooks.repaintSurface();
    });
    onClick('mc-btn-draw-redo', () => {
      if (drawing.redoStack.length === 0) return;
      drawing.strokes.push(drawing.redoStack.pop());
      hooks.syncHistoryButtons();
      hooks.repaintSurface();
    });

    const sizeSlider = byId('mc-draw-size-slider');
    const sizeBadge = byId('mc-draw-size-badge');
    if (sizeSlider && sizeBadge) {
      sizeSlider.addEventListener('input', () => {
        drawing.widthIndex = parseInt(sizeSlider.value, 10);
        drawing.width = STROKE_WIDTHS[drawing.widthIndex] || 12;
        sizeBadge.textContent = `${drawing.width} px`;
      });
    }

    const smoothingSlider = byId('mc-draw-smooth-slider');
    const smoothingBadge = byId('mc-draw-smooth-badge');
    if (smoothingSlider && smoothingBadge) {
      smoothingSlider.addEventListener('input', () => {
        drawing.smoothing = parseInt(smoothingSlider.value, 10);
        smoothingBadge.textContent = `${drawing.smoothing}%`;
      });
    }

    TOOL_BUTTONS.forEach(([id, tool]) => {
      onClick(id, () => {
        drawing.tool = tool;
        TOOL_BUTTONS.forEach(([otherId, otherTool]) => {
          const button = byId(otherId);
          if (button) button.classList.toggle('active', otherTool === tool);
        });
      });
    });

    const swatchHost = byId('mc-draw-swatches');
    const colorInput = byId('mc-draw-color-picker');
    if (swatchHost) {
      swatchHost.innerHTML = '';
      SWATCH_COLORS.forEach((color) => {
        const swatch = document.createElement('div');
        swatch.className = `mc-draw-swatch${color === drawing.color ? ' active' : ''}`;
        swatch.style.backgroundColor = color;
        swatch.dataset.color = color;
        swatch.addEventListener('click', () => {
          drawing.color = color;
          swatchHost.querySelectorAll('.mc-draw-swatch').forEach((node) => node.classList.remove('active'));
          swatch.classList.add('active');
          if (colorInput) colorInput.value = color;
        });
        swatchHost.appendChild(swatch);
      });
    }
    if (colorInput) {
      colorInput.addEventListener('input', (event) => {
        drawing.color = event.target.value;
        if (!swatchHost) return;
        swatchHost.querySelectorAll('.mc-draw-swatch').forEach((node) => {
          node.classList.toggle('active', node.dataset.color.toLowerCase() === drawing.color.toLowerCase());
        });
      });
    }
  }

  return { initDrawingUI };
}
