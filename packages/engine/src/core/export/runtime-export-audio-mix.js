import { probeAudioEncoderProfile } from '../../effects/webgl/engine/webgl-engine.js';
import { audioClipForRange } from './export-range.js';
import { normalizeAudioStudioSettings } from '../scene/audio-studio.js';
import {
  createPitchShifterNode,
  ensurePitchShifterWorklet,
} from '../audio-studio/runtime-audio-studio.js';

export function initRuntimeExportAudioMix(ctx, decode) {
  const {
    DEFAULT_SAMPLE_RATE,
    decodedAudioCache,
    waitMs,
    errorMessage,
    decodeAudioSource,
  } = decode;

  function gainAtPosition(points, position) {
    if (!points || !points.length) return 1;
    if (position <= points[0][0]) return points[0][1];
    for (let index = 1; index < points.length; index += 1) {
      if (position > points[index][0]) continue;
      const [previousPosition, previousGain] = points[index - 1];
      const [nextPosition, nextGain] = points[index];
      const fraction = nextPosition === previousPosition
        ? 0
        : (position - previousPosition) / (nextPosition - previousPosition);
      return previousGain + (nextGain - previousGain) * fraction;
    }
    return points[points.length - 1][1];
  }

  const clampPlaybackRate = (rate) => Math.max(0.0625, Math.min(4, Number(rate) || 1));

  async function mixAudioTracks({
    url,
    tracks = null,
    startMs = 0,
    endMs,
    rate = 1,
    offsetMs = 0,
    inTimeMs = 0,
    sampleRate = DEFAULT_SAMPLE_RATE,
    channels = 2,
    onProgress = () => {},
  }) {
    if (typeof globalThis.OfflineAudioContext !== 'function') {
      throw new Error('OfflineAudioContext is not available in this browser');
    }

    const durationSeconds = Math.max(0, (endMs - startMs) / 1000);
    const frameCount = Math.max(1, Math.round(durationSeconds * sampleRate));
    const context = new OfflineAudioContext(channels, frameCount, sampleRate);
    const decodedByUrl = new Map();

    const loadTrackAudio = async (trackUrl) => {
      if (decodedByUrl.has(trackUrl)) return decodedByUrl.get(trackUrl);
      const decoded = decodedAudioCache.get(trackUrl)
        || (await decodeAudioSource(context, trackUrl, onProgress));
      decodedByUrl.set(trackUrl, decoded);
      return decoded;
    };

    const trackList = Array.isArray(tracks) && tracks.length
      ? tracks
      : [{
        url,
        rate,
        offsetMs,
        inTimeMs,
        layerStartMs: 0,
        layerEndMs: endMs,
        speed: 1,
      }];

    const skippedReasons = [];
    let scheduledTracks = 0;

    for (const track of trackList) {
      if (!track || !track.url) continue;

      let buffer;
      try {
        buffer = await loadTrackAudio(track.url);
      } catch (error) {
        skippedReasons.push(errorMessage(error));
        onProgress({
          phase: 'audio',
          stage: 'skip',
          url: track.url,
          message: `track skipped: ${errorMessage(error)}`,
        });
        continue;
      }

      const studio = track.studio
        ? normalizeAudioStudioSettings(track.studio) : null;
      const layerSpeed = studio && !studio.followSpeed
        ? 1 : (track.speed || 1);
      const playbackRate = clampPlaybackRate(
        layerSpeed * (track.rate != null ? track.rate : rate),
      );
      const layerStartMs = Number.isFinite(track.layerStartMs) ? track.layerStartMs : startMs;
      const layerEndMs = Number.isFinite(track.layerEndMs) ? track.layerEndMs : endMs;
      const trackOffsetMs = Number(track.offsetMs != null ? track.offsetMs : offsetMs) || 0;
      const clip = audioClipForRange({
        rangeStartMs: startMs,
        rangeEndMs: endMs,
        layerStartMs,
        layerEndMs,
        offsetMs: trackOffsetMs,
        inTimeMs: track.inTimeMs,
        playbackRate,
      });
      if (!clip) continue;
      const { audibleEndMs, scheduleStartMs, sourceStartMs } = clip;

      const startOffsetSeconds = clip.startOffsetMs / 1000;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = playbackRate;
      const gainNode = context.createGain();
      gainNode.connect(context.destination);
      if (studio) {
        // Same chain as preview: pitch shifter -> low-pass -> dry
        // plus echo (feedback delay) -> gain.
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = studio.lowPassHz;
        filter.Q.value = 0.707;
        const dry = context.createGain();
        filter.connect(dry);
        dry.connect(gainNode);
        const delay = context.createDelay(2);
        delay.delayTime.value = studio.echoTimeMs / 1000;
        const feedback = context.createGain();
        feedback.gain.value = studio.echoMix > 0 ? studio.echoFeedback : 0;
        const wet = context.createGain();
        wet.gain.value = studio.echoMix;
        filter.connect(delay);
        delay.connect(feedback);
        feedback.connect(delay);
        delay.connect(wet);
        wet.connect(gainNode);
        let head = filter;
        if (studio.pitchSemitones !== 0
            && await ensurePitchShifterWorklet(context)) {
          const shifter = createPitchShifterNode(
            context, studio.pitchSemitones);
          shifter.connect(filter);
          head = shifter;
        }
        source.connect(head);
      } else {
        source.connect(gainNode);
      }

      const gainPoints = Array.isArray(track.gainPoints) && track.gainPoints.length
        ? track.gainPoints
        : [[0, 1], [1, 1]];
      const layerDurationMs = layerEndMs > layerStartMs ? layerEndMs - layerStartMs : 1;
      const gainStepCount = 32;
      for (let step = 0; step <= gainStepCount; step += 1) {
        const atMs = scheduleStartMs + (audibleEndMs - scheduleStartMs) * (step / gainStepCount);
        const position = Math.min(1, Math.max(0, (atMs - layerStartMs) / layerDurationMs));
        const gain = Math.max(0, Math.min(2, gainAtPosition(gainPoints, position) * (studio ? studio.volume : 1)));
        gainNode.gain.setValueAtTime(gain, startOffsetSeconds + (atMs - scheduleStartMs) / 1000);
      }

      source.start(startOffsetSeconds, sourceStartMs / 1000);
      source.stop(startOffsetSeconds + (audibleEndMs - scheduleStartMs) / 1000 + 0.001);
      scheduledTracks += 1;

      const startPosition = Math.min(
        1,
        Math.max(0, (scheduleStartMs - layerStartMs) / layerDurationMs),
      );
      onProgress({
        phase: 'audio',
        stage: 'info',
        message: `track ${String(track.url).slice(-40)}: ${buffer.duration.toFixed(2)}s, ${buffer.numberOfChannels}ch, layer ${(layerStartMs / 1000).toFixed(1)}-${(layerEndMs / 1000).toFixed(1)}s, start source ${(sourceStartMs / 1000).toFixed(2)}s, speed ${playbackRate}, gain@start ${gainAtPosition(gainPoints, startPosition).toFixed(2)}`
          + (studio
            ? `, studio volume ${studio.volume.toFixed(2)} pitch ${studio.pitchSemitones}st echo ${studio.echoMix.toFixed(2)} lowPass ${Math.round(studio.lowPassHz)}Hz`
            : ''),
      });
    }

    if (!scheduledTracks && skippedReasons.length) {
      throw new Error(`no audio available to mix: ${skippedReasons[0]}`);
    }
    if (!scheduledTracks) {
      // Every track decoded but none is audible inside the export
      // range (partial render before/after the audio layer). The
      // correct output is silence for exactly the range duration,
      // synced to the first frame, not a failed export.
      onProgress({
        phase: 'audio',
        stage: 'info',
        message: `no audio track inside export range ${Math.round(startMs)}ms-${Math.round(endMs)}ms `
          + `(${Math.round(endMs - startMs)}ms): exporting silent audio track`,
      });
    }

    onProgress({
      phase: 'audio',
      stage: 'render',
      frames: frameCount,
      decoded: decodedByUrl.size,
    });
    const rendered = await context.startRendering();

    let peakAmplitude = 0;
    for (let channel = 0; channel < rendered.numberOfChannels; channel += 1) {
      const samples = rendered.getChannelData(channel);
      for (let index = 0; index < samples.length; index += 7) {
        peakAmplitude = Math.max(peakAmplitude, Math.abs(samples[index]));
      }
    }
    onProgress({
      phase: 'audio',
      stage: 'info',
      message: `mix result: ${scheduledTracks} tracks, peak amplitude ${peakAmplitude.toFixed(3)}${peakAmplitude < 0.001 ? ' (SILENT)' : ''}`,
    });

    return rendered;
  }

  async function resampleBuffer(buffer, channels, sampleRate, durationSeconds) {
    const context = new OfflineAudioContext(
      channels,
      Math.round(durationSeconds * sampleRate),
      sampleRate,
    );
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start(0);
    return context.startRendering();
  }

  async function encodeMixedAudio({
    url,
    tracks = null,
    startMs = 0,
    endMs,
    rate = 1,
    offsetMs = 0,
    inTimeMs = 0,
    sampleRate = DEFAULT_SAMPLE_RATE,
    bitrate = 128000,
    onProgress = () => {},
  }) {
    if (typeof globalThis.AudioEncoder !== 'function'
      || typeof globalThis.AudioData !== 'function') {
      throw new Error('WebCodecs audio (AudioEncoder) is not available in this browser');
    }

    const channelCount = 2;
    const durationSeconds = Math.max(0, (endMs - startMs) / 1000);
    const mixed = await mixAudioTracks({
      url,
      tracks,
      startMs,
      endMs,
      rate,
      offsetMs,
      inTimeMs,
      sampleRate,
      channels: channelCount,
      onProgress,
    });

    const profile = await probeAudioEncoderProfile({ sampleRate, bitrate, channels: channelCount });
    if (!profile || !profile.ok) {
      throw new Error('AudioEncoder rejects AAC and Opus in all combination sample rate / channel.');
    }

    const encoderSampleRate = profile.sampleRate;
    const encoderChannels = profile.channels;
    const encoderBuffer = encoderSampleRate === sampleRate && encoderChannels === channelCount
      ? mixed
      : await resampleBuffer(mixed, encoderChannels, encoderSampleRate, durationSeconds);

    const packets = [];
    let encoderError = null;
    const encoder = new AudioEncoder({
      output: (chunk, metadata) => packets.push({ chunk, metadata }),
      error: (error) => { encoderError = error; },
    });
    encoder.configure(profile.config || {
      codec: 'mp4a.40.2',
      sampleRate: encoderSampleRate,
      numberOfChannels: encoderChannels,
      bitrate: Math.round(bitrate),
      aac: { format: 'aac' },
    });

    const framesPerChunk = Math.max(1024, Math.round(encoderSampleRate / 12));
    const channelData = [];
    for (let channel = 0; channel < encoderChannels; channel += 1) {
      channelData.push(encoderBuffer.getChannelData(channel));
    }

    try {
      for (let frameOffset = 0; frameOffset < encoderBuffer.length; frameOffset += framesPerChunk) {
        if (encoderError) throw encoderError;
        const frameCount = Math.min(framesPerChunk, encoderBuffer.length - frameOffset);
        const planarSamples = new Float32Array(frameCount * encoderChannels);
        for (let channel = 0; channel < encoderChannels; channel += 1) {
          planarSamples.set(
            channelData[channel].subarray(frameOffset, frameOffset + frameCount),
            channel * frameCount,
          );
        }

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: encoderSampleRate,
          numberOfFrames: frameCount,
          numberOfChannels: encoderChannels,
          timestamp: Math.round((frameOffset / encoderSampleRate) * 1000000),
          data: planarSamples,
        });
        encoder.encode(audioData);
        audioData.close();
        while (encoder.encodeQueueSize > 32) {
          await waitMs(2);
          if (encoderError) throw encoderError;
        }

        if ((frameOffset / framesPerChunk) % 25 === 0) {
          onProgress({
            phase: 'audio',
            stage: 'encode',
            frames: frameOffset + frameCount,
            total: encoderBuffer.length,
            packets: packets.length,
          });
        }
      }
      await encoder.flush();
    } finally {
      try {
        encoder.close();
      } catch {}
    }

    if (encoderError) throw encoderError;
    if (!packets.length) throw new Error('Audio encoder produced no audio packets');
    return {
      packets,
      codec: profile.codec || 'aac',
      sampleRate: encoderSampleRate,
      channels: encoderChannels,
      seconds: durationSeconds,
    };
  }

  return {
    mixAudioTracks,
    encodeMixedAudio,
  };
}
