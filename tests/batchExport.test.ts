import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildZipBlob, crc32, deduplicateZipFilenames } from '../src/utils/zipArchive.ts';
import {
  computeBatchWeightedProgress,
  exportFileBase,
  formatBatchZipBase,
  normalizeVideoTrimEndInput,
  normalizeVideoTrimStartInput,
  resolveVideoExportWindow,
} from '../src/utils/videoExportHelpers.ts';
import { projectFromDocument, projectSchema } from '../src/store/workspaceModel.ts';
import { createInitialDocument } from '../src/data/presets.ts';

interface ParsedZipEntry {
  filename: string;
  compressionMethod: number;
  flags: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  data: Uint8Array;
}

function parseStoreZip(bytes: Uint8Array): ParsedZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();

  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.notEqual(eocdOffset, -1, 'ZIP archive should contain End of Central Directory');

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const results: ParsedZipEntry[] = [];

  for (let i = 0; i < totalEntries; i++) {
    assert.equal(view.getUint32(cdOffset, true), 0x02014b50, 'Central directory signature');
    const flags = view.getUint16(cdOffset + 8, true);
    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const entryCrc = view.getUint32(cdOffset + 16, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const uncompressedSize = view.getUint32(cdOffset + 24, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);

    const cdName = decoder.decode(bytes.slice(cdOffset + 46, cdOffset + 46 + nameLen));
    assert.equal(view.getUint32(localOffset, true), 0x04034b50, 'Local header signature');
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const data = bytes.slice(dataStart, dataStart + uncompressedSize);

    results.push({
      filename: cdName,
      compressionMethod,
      flags,
      crc32: entryCrc,
      compressedSize,
      uncompressedSize,
      data,
    });
    cdOffset += 46 + nameLen + extraLen + commentLen;
  }
  return results;
}

test('buildZipBlob packs Store-only PKZIP entries with UTF-8 filenames and valid CRC-32 checksums', async () => {
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const videoBytes = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);

  const zipBlob = await buildZipBlob([
    { filename: '01-capa-ação.png', blob: new Blob([pngBytes], { type: 'image/png' }) },
    { filename: '02-clipe-vídeo.mp4', blob: new Blob([videoBytes], { type: 'video/mp4' }) },
    { filename: '01-capa-ação.png', blob: new Blob([new Uint8Array([9, 8, 7])], { type: 'image/png' }) },
  ]);

  assert.equal(zipBlob.type, 'application/zip');
  const parsed = parseStoreZip(new Uint8Array(await zipBlob.arrayBuffer()));
  assert.equal(parsed.length, 3);

  assert.equal(parsed[0]!.filename, '01-capa-ação.png');
  assert.equal(parsed[0]!.compressionMethod, 0);
  assert.equal(parsed[0]!.flags & 0x0800, 0x0800);
  assert.equal(parsed[0]!.crc32, crc32(pngBytes));
  assert.deepEqual(parsed[0]!.data, pngBytes);

  assert.equal(parsed[1]!.filename, '02-clipe-vídeo.mp4');
  assert.equal(parsed[1]!.crc32, crc32(videoBytes));
  assert.deepEqual(parsed[1]!.data, videoBytes);

  assert.equal(parsed[2]!.filename, '01-capa-ação-2.png');
  assert.deepEqual(parsed[2]!.data, new Uint8Array([9, 8, 7]));
});

test('deduplicateZipFilenames strips unsafe path traversal and buildZipBlob honors AbortSignal', async () => {
  assert.deepEqual(
    deduplicateZipFilenames(['../a/b.png', 'a-b.png', '..']),
    ['a-b.png', 'a-b-2.png', 'arquivo-03'],
  );

  const controller = new AbortController();
  controller.abort(new DOMException('Cancelado', 'AbortError'));
  await assert.rejects(
    () => buildZipBlob([{ filename: '01-capa.png', blob: new Blob([new Uint8Array([1])]) }], controller.signal),
    (err: unknown) => err instanceof DOMException && err.name === 'AbortError',
  );
});

test('resolveVideoExportWindow clamps bounds, handles Infinity duration and maps videoMuted', () => {
  assert.deepEqual(
    resolveVideoExportWindow({}, 12.5),
    { trimStart: 0, trimEnd: null, clipDuration: 12.5, hasTrim: false, discardAudio: false },
  );

  const trimmed = resolveVideoExportWindow(
    { videoTrimStart: 1.5, videoTrimEnd: 4.2, videoMuted: true },
    10,
  );
  assert.equal(trimmed.trimStart, 1.5);
  assert.equal(trimmed.trimEnd, 4.2);
  assert.ok(Math.abs((trimmed.clipDuration ?? 0) - 2.7) < 1e-6);
  assert.equal(trimmed.hasTrim, true);
  assert.equal(trimmed.discardAudio, true);

  const overflowed = resolveVideoExportWindow(
    { videoTrimStart: 18, videoTrimEnd: 25 },
    5,
  );
  assert.equal(overflowed.trimStart, 4.8);
  assert.equal(overflowed.trimEnd, null);
  assert.ok(Math.abs((overflowed.clipDuration ?? 0) - 0.2) < 1e-6);
  assert.equal(overflowed.hasTrim, true);

  const infinite = resolveVideoExportWindow({ videoTrimStart: 0.8, videoTrimEnd: 2.0 }, null);
  assert.deepEqual(infinite, {
    trimStart: 0.8,
    trimEnd: 2.0,
    clipDuration: 1.2,
    hasTrim: true,
    discardAudio: false,
  });
});

test('batch naming and weighted progress helpers stay monotonic and safe', () => {
  assert.equal(formatBatchZipBase('Carrossel Café & Foco!'), 'carrossel-cafe-foco-telas');
  assert.equal(exportFileBase('Projeto', 'Tela Inicial', 0), 'projeto-01-tela-inicial');
  assert.equal(computeBatchWeightedProgress(0, 3, 0), 2);
  assert.equal(computeBatchWeightedProgress(1, 3, 50), 49);
  assert.equal(computeBatchWeightedProgress(2, 3, 100), 95);
});

test('projectSchema persists videoMuted and videoTrim bounds while rejecting inverted trim windows', () => {
  const baseProject = projectFromDocument(createInitialDocument());
  baseProject.screens[0]!.background = {
    ...baseProject.screens[0]!.background,
    type: 'video',
    videoMuted: true,
    videoTrimStart: 0.6,
    videoTrimEnd: 3.4,
  };

  const parsed = projectSchema.parse(baseProject);
  assert.equal(parsed.screens[0]!.background.videoMuted, true);
  assert.equal(parsed.screens[0]!.background.videoTrimStart, 0.6);
  assert.equal(parsed.screens[0]!.background.videoTrimEnd, 3.4);

  baseProject.screens[0]!.background.videoTrimStart = 4.0;
  baseProject.screens[0]!.background.videoTrimEnd = 2.0;
  assert.throws(() => projectSchema.parse(baseProject), /Invalid video trim bounds/);
});

test('normalizeVideoTrimStartInput and normalizeVideoTrimEndInput keep bounds positive when duration is unknown', () => {
  assert.equal(normalizeVideoTrimEndInput(0, 1.0, null), 1.2);
  assert.equal(normalizeVideoTrimEndInput(0.5, 0.8, null), 1.0);
  assert.equal(normalizeVideoTrimEndInput(2.5, 0.8, 3.0), 2.5);
  assert.equal(normalizeVideoTrimEndInput(2.98, 0.8, 3.0), undefined);
  assert.equal(normalizeVideoTrimEndInput(null, 0, 3.0), null);

  assert.equal(normalizeVideoTrimStartInput(0.01, 2.0, 3.0), undefined);
  assert.equal(normalizeVideoTrimStartInput(2.5, 2.0, 3.0), 1.8);
  assert.equal(normalizeVideoTrimStartInput(1.5, null, null), 1.5);
  assert.equal(normalizeVideoTrimStartInput(-1, 2.0, 3.0), null);
});

test('App dynamically lazy-loads exporter and zipArchive rather than eagerly importing exporter on startup', async () => {
  const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.equal(/from '\.\/utils\/exporter'/.test(appSource), false);
  assert.equal(appSource.includes("import('./utils/exporter')"), true);
  assert.equal(appSource.includes("import('./utils/zipArchive')"), true);
});
