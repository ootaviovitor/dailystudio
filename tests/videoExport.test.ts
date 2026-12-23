import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_FORMATS,
  BufferSource,
  BufferTarget,
  Conversion,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedVideoPacketSource,
  Input,
  MATROSKA,
  MP4,
  Mp4OutputFormat,
  Output,
  QTFF,
  WEBM,
} from 'mediabunny';
import { PROJECT_FORMAT_IDS } from '../src/formats.ts';
import {
  buildVideoMimeCandidates,
  createThrottledProgress,
  estimateFallbackProgress,
  getDefaultVideoExportLabel,
  getPreferredVideoMime,
  getVideoTargetBitrate,
  hasWebCodecsSupport,
  resolveTargetVideoFrameRate,
  selectSupportedVideoFormats,
} from '../src/utils/videoExportHelpers.ts';

function findAsciiBoxOffset(bytes: Uint8Array, fourcc: string): number {
  const target = Array.from(fourcc, (ch) => ch.charCodeAt(0));
  for (let i = 0; i <= bytes.length - 4; i++) {
    if (
      bytes[i] === target[0]
      && bytes[i + 1] === target[1]
      && bytes[i + 2] === target[2]
      && bytes[i + 3] === target[3]
    ) {
      return i;
    }
  }
  return -1;
}

test('getPreferredVideoMime and selectSupportedVideoFormats prioritize High/Main L4.2 AVC before Baseline and WebM', () => {
  const candidatesWithAudio = buildVideoMimeCandidates(true).map((c) => c.mimeType);
  assert.ok(
    candidatesWithAudio.indexOf('video/mp4;codecs=avc1.64002A,mp4a.40.2')
      < candidatesWithAudio.indexOf('video/mp4;codecs=avc1.4D402A,mp4a.40.2'),
  );
  assert.ok(
    candidatesWithAudio.indexOf('video/mp4;codecs=avc1.4D402A,mp4a.40.2')
      < candidatesWithAudio.indexOf('video/mp4;codecs=avc1.42E01E,mp4a.40.2'),
  );
  assert.ok(
    candidatesWithAudio.indexOf('video/mp4;codecs=avc1.42E01E,mp4a.40.2')
      < candidatesWithAudio.indexOf('video/webm;codecs=vp9,opus'),
  );

  const selectedAudio = selectSupportedVideoFormats(true, (mime) =>
    mime === 'video/mp4;codecs=avc1.42E01E,mp4a.40.2' || mime === 'video/mp4;codecs=avc1.64002A,mp4a.40.2',
  );
  assert.equal(selectedAudio[0].mimeType, 'video/mp4;codecs=avc1.64002A,mp4a.40.2');
  assert.equal(selectedAudio[0].extension, 'mp4');

  const silentCandidates = buildVideoMimeCandidates(false);
  assert.ok(silentCandidates.every((c) => !c.mimeType.includes('mp4a') && !c.mimeType.includes('opus')));
  assert.equal(silentCandidates[0].mimeType, 'video/mp4;codecs=avc1.64002A');

  const fallbackOnly = selectSupportedVideoFormats(true, () => false);
  assert.deepEqual(fallbackOnly, [{ mimeType: '', extension: 'webm', label: 'WebM' }]);

  const nodePreferred = getPreferredVideoMime();
  assert.equal(nodePreferred.extension, 'webm');
  assert.equal(hasWebCodecsSupport(), false);
  assert.equal(getDefaultVideoExportLabel(), 'WebM');
});

test('getVideoTargetBitrate scales cleanly across all project formats', () => {
  assert.equal(getVideoTargetBitrate('story'), 8_000_000);
  for (const id of PROJECT_FORMAT_IDS) {
    const bitrate = getVideoTargetBitrate(id);
    assert.ok(bitrate >= 4_500_000 && bitrate <= 8_000_000, `Unexpected bitrate ${bitrate} for ${id}`);
  }
});

test('resolveTargetVideoFrameRate preserves <=60fps rates and caps high or single-frame rates safely', () => {
  assert.equal(resolveTargetVideoFrameRate(null), 30);
  assert.equal(resolveTargetVideoFrameRate({
    underlyingFrameRate: null,
    bestGuessFrameRate: 90_000,
    frameRateIsConstant: true,
    probedPacketCount: 1,
  }), 30);
  assert.equal(resolveTargetVideoFrameRate({
    underlyingFrameRate: 24,
    bestGuessFrameRate: 24,
    frameRateIsConstant: true,
    probedPacketCount: 120,
  }), 24);
  assert.equal(resolveTargetVideoFrameRate({
    underlyingFrameRate: 60,
    bestGuessFrameRate: 60,
    frameRateIsConstant: true,
    probedPacketCount: 120,
  }), 60);
  assert.equal(resolveTargetVideoFrameRate({
    underlyingFrameRate: 120,
    bestGuessFrameRate: 120,
    frameRateIsConstant: true,
    probedPacketCount: 120,
  }), 30);
  assert.equal(resolveTargetVideoFrameRate({
    underlyingFrameRate: null,
    bestGuessFrameRate: 29.97,
    frameRateIsConstant: false,
    probedPacketCount: 90,
  }), 29.97);
});

test('estimateFallbackProgress supports both finite durations and Infinity-duration WebMs beyond 10s', () => {
  assert.equal(estimateFallbackProgress(0, 10), 10);
  assert.equal(estimateFallbackProgress(5, 10), 53);
  assert.equal(estimateFallbackProgress(10, 10), 96);

  const at5s = estimateFallbackProgress(5, null);
  const at15s = estimateFallbackProgress(15, null);
  const at45s = estimateFallbackProgress(45, null);
  assert.ok(at5s > 10 && at5s < at15s && at15s < at45s && at45s <= 94);
});

test('createThrottledProgress limits updates to 150ms while passing stage switches and completion immediately', () => {
  let clock = 1000;
  const calls: Array<{ percent: number; statusText: string; format?: string }> = [];
  const report = createThrottledProgress((percent, statusText, format) => {
    calls.push({ percent, statusText, format });
  }, 150, () => clock);

  report(12, 'Frame 1', 'MP4');
  clock = 1040;
  report(15, 'Frame 2');
  clock = 1100;
  report(20, 'Frame 3');
  clock = 1160;
  report(25, 'Frame 4');
  clock = 1180;
  report(26, 'Fallback', 'WebM (VP9)');
  clock = 1200;
  report(98, 'Finalizando');

  assert.deepEqual(calls, [
    { percent: 12, statusText: 'Frame 1', format: 'MP4' },
    { percent: 25, statusText: 'Frame 4', format: undefined },
    { percent: 26, statusText: 'Fallback', format: 'WebM (VP9)' },
    { percent: 98, statusText: 'Finalizando', format: undefined },
  ]);
});

test('Mediabunny ALL_FORMATS supports MP4, MOV, WebM, MKV and Mp4OutputFormat writes fastStart moov before mdat', async () => {
  assert.ok(ALL_FORMATS.includes(MP4));
  assert.ok(ALL_FORMATS.includes(QTFF));
  assert.ok(ALL_FORMATS.includes(WEBM));
  assert.ok(ALL_FORMATS.includes(MATROSKA));

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });
  const videoSource = new EncodedVideoPacketSource('vp9');
  const audioSource = new EncodedAudioPacketSource('aac');
  output.addVideoTrack(videoSource, { rotation: 90 });
  output.addAudioTrack(audioSource);

  await output.start();
  const aacDescription = new Uint8Array([0x11, 0x90]);
  await videoSource.add(
    new EncodedPacket(new Uint8Array([0x82, 0x49, 0x83, 0x42, 0x00, 0x43, 0x70, 0x04, 0x37]), 'key', 0, 1 / 30),
    {
      decoderConfig: {
        codec: 'vp09.00.40.08',
        codedWidth: 1920,
        codedHeight: 1080,
      },
    },
  );
  await audioSource.add(
    new EncodedPacket(new Uint8Array([0x21, 0x10, 0x04, 0x60]), 'key', 0, 1024 / 48000),
    {
      decoderConfig: {
        codec: 'mp4a.40.2',
        numberOfChannels: 2,
        sampleRate: 48000,
        description: aacDescription,
      },
    },
  );
  await output.finalize();

  const buffer = output.target.buffer;
  assert.ok(buffer && buffer.byteLength > 128);

  const bytes = new Uint8Array(buffer);
  const ftypOffset = findAsciiBoxOffset(bytes, 'ftyp');
  const moovOffset = findAsciiBoxOffset(bytes, 'moov');
  const mdatOffset = findAsciiBoxOffset(bytes, 'mdat');
  assert.ok(ftypOffset >= 0 && moovOffset > ftypOffset && mdatOffset > moovOffset, 'moov must precede mdat for fastStart');

  using input = new Input({
    formats: ALL_FORMATS,
    source: new BufferSource(buffer),
  });
  const videoTrack = await input.getPrimaryVideoTrack();
  const audioTrack = await input.getPrimaryAudioTrack();
  assert.ok(videoTrack);
  assert.ok(audioTrack);
  assert.equal(await videoTrack.getRotation(), 90);
  assert.equal(await videoTrack.getDisplayWidth(), 1080);
  assert.equal(await videoTrack.getDisplayHeight(), 1920);
  assert.equal(await audioTrack.getCodec(), 'aac');

  // Verify undecodable video environments cleanly report discardedTracks even when audio is copyable
  const checkOutput = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });
  const conversion = await Conversion.init({
    input,
    output: checkOutput,
    showWarnings: false,
    video: { codec: 'avc', processedWidth: 1080, processedHeight: 1920, process: () => null },
    audio: { codec: 'aac' },
  });
  const videoDiscarded = conversion.discardedTracks.some(
    (entry) => entry.track.isVideoTrack() && entry.reason === 'undecodable_source_codec',
  );
  assert.equal(videoDiscarded, true);

  // Without audio, the conversion itself is marked invalid
  const videoOnlyOutput = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });
  const videoOnlyConversion = await Conversion.init({
    input,
    output: videoOnlyOutput,
    showWarnings: false,
    video: { codec: 'avc', processedWidth: 1080, processedHeight: 1920, process: () => null },
    audio: { discard: true },
  });
  assert.equal(videoOnlyConversion.isValid, false);
});
