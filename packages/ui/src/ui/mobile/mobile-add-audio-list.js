import { element, image, preview, stopAudioPreview, closeAddPopup } from './mobile-add-shared.js';
import { createSynthesizedAudioBlob, addAudioLayer } from './mobile-add-audio-synth.js';

const SAMPLE_TRACKS = [
  { id: 'sample', name: 'Sample', durationLabel: '00:16', durationMs: 16000, src: './preset/Sample.mp3', artwork: '🎵' },
  { id: 'cyber_pulse', name: 'Cyber Pulse', durationLabel: '00:15', durationMs: 15000, synth: 'synth_pulse', artwork: '⚡' },
  { id: 'dramatic_hit', name: 'Dramatic Hit', durationLabel: '00:08', durationMs: 8000, synth: 'dramatic_hit', artwork: '💥' },
  { id: 'upbeat_pop', name: 'Upbeat Pop', durationLabel: '00:20', durationMs: 20000, synth: 'upbeat_pop', artwork: '✨' }
];

function addButton(title) {
  const button = element('button', 'mc-audio-card-add-btn');
  button.title = title;
  button.appendChild(image('./icons/icon-003.svg', '+'));
  return button;
}

export function renderAddAudio(area) {
  stopAudioPreview();

  const panel = element('div', 'mc-audio-add-panel');
  const scroller = element('div', 'mc-audio-list-scroller');
  scroller.id = 'mc-add-audio-list';

  const uploadCard = element('div', 'mc-audio-card mc-audio-upload-card');
  uploadCard.id = 'mc-card-upload-audio';
  const fileInput = element('input');
  fileInput.type = 'file';
  fileInput.id = 'mc-input-audio-upload';
  fileInput.accept = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg';
  fileInput.style.display = 'none';
  const uploadThumb = element('div', 'mc-audio-card-thumb upload');
  uploadThumb.appendChild(image('./icons/icon-002.svg', 'Upload'));
  const chooseButton = addButton('Choose Audio File');
  chooseButton.id = 'mc-btn-choose-file';
  uploadCard.append(
    fileInput,
    uploadThumb,
    element('div', 'mc-audio-card-name', 'Choose Audio'),
    element('div', 'mc-audio-card-dur', 'Local File'),
    chooseButton
  );
  scroller.appendChild(uploadCard);

  uploadCard.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    stopAudioPreview();
    addAudioLayer(file);
    closeAddPopup();
  });

  for (const track of SAMPLE_TRACKS) {
    const card = element('div', 'mc-audio-card');
    card.dataset.id = track.id;
    card.dataset.name = track.name;
    card.dataset.durationLabel = track.durationLabel;
    card.dataset.durationMs = track.durationMs;
    card.dataset.src = track.src || '';
    card.dataset.synth = track.synth || '';

    const thumb = element('div', 'mc-audio-card-thumb');
    thumb.appendChild(element('div', 'mc-audio-card-art', track.artwork));
    const name = element('div', 'mc-audio-card-name', track.name);
    name.title = track.name;
    const previewButton = element('button', 'mc-audio-preview-btn');
    previewButton.title = 'Listen';
    previewButton.appendChild(image('./icons/icon-114.svg', 'Play'));
    const insertButton = addButton('Add to Timeline');

    card.append(thumb, name, element('div', 'mc-audio-card-dur', track.durationLabel), previewButton, insertButton);
    scroller.appendChild(card);

    const trackSource = async () => {
      if (track.src) return track.src;
      if (track.synth) return createSynthesizedAudioBlob(track.synth, track.durationMs / 1000);
      return './preset/Sample.mp3';
    };

    previewButton.addEventListener('click', async (event) => {
      event.stopPropagation();
      if (preview.card === card) {
        stopAudioPreview();
        return;
      }
      stopAudioPreview();
      const target = await trackSource();
      const audio = new Audio(typeof target === 'string' ? target : URL.createObjectURL(target));
      preview.audio = audio;
      preview.card = card;
      card.classList.add('is-playing');
      const icon = previewButton.querySelector('img');
      if (icon) icon.src = './icons/icon-046.svg';
      audio.addEventListener('ended', stopAudioPreview);
      audio.addEventListener('error', stopAudioPreview);
      audio.play().catch(stopAudioPreview);
    });

    insertButton.addEventListener('click', async (event) => {
      event.stopPropagation();
      stopAudioPreview();
      const target = await trackSource();
      if (typeof target === 'string') {
        addAudioLayer({ name: `${track.name}.mp3`, url: target }, track.name, track.durationMs);
      } else {
        addAudioLayer(new File([target], `${track.name}.wav`, { type: 'audio/wav' }), track.name, track.durationMs);
      }
      closeAddPopup();
    });
  }

  panel.appendChild(scroller);
  area.replaceChildren(panel);
}
