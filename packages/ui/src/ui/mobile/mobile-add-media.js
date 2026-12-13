import { generateLayerId } from '../shared/dom-formatting.js';
import { host, element, image, closeAddPopup } from './mobile-add-shared.js';

function isVideoItem(item) {
  return Boolean((item.type && item.type.startsWith('video'))
    || (item.filename && item.filename.endsWith('.mp4')));
}

function mediaThumbnail(internal, item) {
  const cached = internal.renderEngine && internal.renderEngine.images
    ? internal.renderEngine.images.get(item.filename)
    : null;
  return cached ? cached.src : item.url || '';
}

export function renderAddMedia(area) {
  const internal = host() || {};
  const mediaItems = (internal.activeScene && internal.activeScene.media) || [];

  const picker = element('div', 'mc-media-picker-container');
  const fileInput = element('input');
  fileInput.type = 'file';
  fileInput.id = 'mc-input-media-upload';
  fileInput.accept = 'image/*,video/*';
  fileInput.multiple = true;
  fileInput.style.display = 'none';

  const grid = element('div', 'mc-media-grid');
  const uploadCard = element('div', 'mc-media-card mc-media-upload-card');
  uploadCard.id = 'mc-card-upload-media';
  uploadCard.title = 'Choose a photo or video from your device';
  const uploadThumb = element('div', 'mc-media-card-thumb mc-media-upload-thumb');
  uploadThumb.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#e5e5e5" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>';
  uploadCard.append(
    uploadThumb,
    element('div', 'mc-media-card-name', 'Choose File'),
    element('div', 'mc-media-card-sub', 'Photo / Video')
  );
  grid.appendChild(uploadCard);

  mediaItems.forEach((item, index) => {
    const video = isVideoItem(item);
    const thumbUrl = mediaThumbnail(internal, item);
    const card = element('div', 'mc-media-card');
    card.dataset.idx = index;
    card.dataset.filename = item.filename;
    card.title = item.title || item.filename;

    const thumb = element('div', 'mc-media-card-thumb');
    if (thumbUrl) {
      const picture = image(thumbUrl, 'Media');
      picture.style.cssText = 'width:100%;height:100%;object-fit:cover;';
      thumb.appendChild(picture);
    } else {
      const fallback = image(video ? './icons/icon-077.svg' : './icons/icon-006.svg');
      fallback.style.cssText = 'width:32px;height:32px;opacity:0.7;';
      thumb.appendChild(fallback);
    }

    const name = element('div', 'mc-media-card-name', item.title || item.filename);
    name.title = item.title || item.filename;
    const addButton = element('button', 'mc-media-card-add-btn');
    addButton.title = 'Add to Timeline';
    addButton.appendChild(image('./icons/icon-003.svg', '+'));

    card.append(thumb, name, element('div', 'mc-media-card-sub', video ? 'Video' : 'Photo'), addButton);
    card.addEventListener('click', async () => {
      const meta = internal.currentSceneDimensions ? internal.currentSceneDimensions() : { w: 720, h: 1280, total: 5000 };
      const uri = item.uri || `motioncraft-media:user-${Date.now()}`;
      const side = Math.round(Math.min(meta.width, meta.height) * 0.7);
      const start = internal.playheadTimeMs || 0;
      if (internal.createLayer && internal.appendLayerToScene) {
        const size = { value: [side, side], keyframes: [] };
        const layer = internal.createLayer({
          tag: 'shape',
          id: generateLayerId(),
          label: item.filename,
          startMs: start,
          endMs: start + 3000,
          fillKind: 'media',
          fillImageRef: uri,
          mediaScaleMode: video ? 'fit' : 'fill',
          shapeType: 'motioncraft.shape.rectangle',
          size,
          shapeProps: { dimensions: { dataType: 'vector2', channel: size } },
          transform: internal.centeredTransform(
            Math.round(meta.width / 2),
            Math.round(meta.height / 2),
            1,
          ),
        });
        if (layer) await internal.appendLayerToScene(layer, item.filename);
      }
      closeAddPopup();
    });
    grid.appendChild(card);
  });

  picker.append(fileInput, grid);
  area.replaceChildren(picker);

  uploadCard.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    for (const file of files) {
      if (internal.addMediaFileLayer) await internal.addMediaFileLayer(file);
    }
    closeAddPopup();
  });
}
