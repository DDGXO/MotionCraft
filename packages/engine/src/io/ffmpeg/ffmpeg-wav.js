function writeWavHeader(view, channelCount, sampleRate, dataByteLength) {
  const blockAlign = channelCount * 2;
  const putText = (offset, text) => {
    for (let index = 0; index < text.length; index++) view.setUint8(offset + index, text.charCodeAt(index));
  };
  putText(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  putText(8, "WAVE");
  putText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  putText(36, "data");
  view.setUint32(40, dataByteLength, true);
}

function encodeAudioBufferAsWav(audioBuffer) {
  const channelCount = audioBuffer.numberOfChannels;
  const sampleCount = audioBuffer.length;
  const dataByteLength = sampleCount * channelCount * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  writeWavHeader(new DataView(buffer), channelCount, audioBuffer.sampleRate, dataByteLength);

  const channelData = [];
  for (let channel = 0; channel < channelCount; channel++) channelData.push(audioBuffer.getChannelData(channel));

  const pcmSamples = new Int16Array(buffer, 44, sampleCount * channelCount);
  let writePosition = 0;
  for (let frame = 0; frame < sampleCount; frame++) {
    for (let channel = 0; channel < channelCount; channel++) {
      const sample = Math.max(-1, Math.min(1, channelData[channel][frame] || 0));
      pcmSamples[writePosition++] = sample < 0 ? (sample * 32768) | 0 : (sample * 32767) | 0;
    }
  }
  return new Uint8Array(buffer);
}

export { encodeAudioBufferAsWav };
