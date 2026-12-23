export interface ZipArchiveEntry {
  filename: string;
  blob: Blob;
  modifiedAt?: Date;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let crc = i;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 1) !== 0 ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
    }
    table[i] = crc >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function sanitizeZipFilename(raw: string, fallbackIndex: number): string {
  const normalized = raw
    .replace(/\\/g, '/')
    .split('/')
    .filter((segment) => segment && segment !== '.' && segment !== '..')
    .join('-');
  return normalized || `arquivo-${String(fallbackIndex + 1).padStart(2, '0')}`;
}

export function deduplicateZipFilenames(filenames: readonly string[]): string[] {
  const used = new Set<string>();
  return filenames.map((raw, index) => {
    const clean = sanitizeZipFilename(raw, index);
    if (!used.has(clean)) {
      used.add(clean);
      return clean;
    }
    const dot = clean.lastIndexOf('.');
    const base = dot > 0 ? clean.slice(0, dot) : clean;
    const ext = dot > 0 ? clean.slice(dot) : '';
    let counter = 2;
    while (used.has(`${base}-${counter}${ext}`)) {
      counter++;
    }
    const unique = `${base}-${counter}${ext}`;
    used.add(unique);
    return unique;
  });
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  return {
    dosTime: (hours << 11) | (minutes << 5) | seconds,
    dosDate: ((year - 1980) << 9) | (month << 5) | day,
  };
}

/**
 * Builds a standard PKZIP (Store / method 0) archive with UTF-8 filenames.
 * Store mode avoids CPU and memory bloat when bundling already-compressed PNG and MP4 files.
 */
export async function buildZipBlob(
  entries: readonly ZipArchiveEntry[],
  signal?: AbortSignal,
): Promise<Blob> {
  if (entries.length > 0xffff) {
    throw new Error('Limite máximo de arquivos por pacote ZIP excedido.');
  }

  const encoder = new TextEncoder();
  const uniqueNames = deduplicateZipFilenames(entries.map((entry) => entry.filename));
  const localParts: BlobPart[] = [];
  const centralParts: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  let centralSize = 0;

  for (let i = 0; i < entries.length; i++) {
    signal?.throwIfAborted();
    const entry = entries[i]!;
    const nameBytes = encoder.encode(uniqueNames[i]!);
    const buffer = await entry.blob.arrayBuffer();
    signal?.throwIfAborted();

    const dataBytes = new Uint8Array(buffer);
    const dataSize = dataBytes.byteLength;
    if (offset + 30 + nameBytes.length + dataSize > 0xffffffff) {
      throw new Error('O pacote ZIP excedeu o limite de 4 GB do formato padrão.');
    }

    const checksum = crc32(dataBytes);
    const { dosTime, dosDate } = toDosTimeDate(entry.modifiedAt ?? new Date());

    const localHeader = new Uint8Array(new ArrayBuffer(30 + nameBytes.length));
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true); // version needed to extract (2.0)
    localView.setUint16(6, 0x0800, true); // UTF-8 filename flag
    localView.setUint16(8, 0, true); // compression method: store
    localView.setUint16(10, dosTime, true);
    localView.setUint16(12, dosDate, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, dataSize, true);
    localView.setUint32(22, dataSize, true);
    localView.setUint16(26, nameBytes.length, true);
    localView.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(new ArrayBuffer(46 + nameBytes.length));
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true); // version made by
    centralView.setUint16(6, 20, true); // version needed
    centralView.setUint16(8, 0x0800, true); // UTF-8 filename flag
    centralView.setUint16(10, 0, true); // compression method: store
    centralView.setUint16(12, dosTime, true);
    centralView.setUint16(14, dosDate, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, dataSize, true);
    centralView.setUint32(24, dataSize, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, entry.blob);
    centralParts.push(centralHeader);
    offset += localHeader.byteLength + dataSize;
    centralSize += centralHeader.byteLength;
  }

  const eocd = new Uint8Array(new ArrayBuffer(22));
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, offset, true);
  eocdView.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
}
