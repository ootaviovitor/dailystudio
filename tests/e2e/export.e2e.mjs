import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WORKSPACE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function findBrowserExecutable() {
  const candidates = [
    process.env.DAILY_STUDIO_E2E_BROWSER,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHttp(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry until timeout
    }
    await sleep(150);
  }
  throw new Error(`Timeout waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        console.error('[e2e browser exception]', JSON.stringify(msg.params.exceptionDetails));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        console.error('[e2e browser console.error]', msg.params.args.map((a) => a.value ?? a.description).join(' '));
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const detail = res.exceptionDetails;
      throw new Error(detail.exception?.description || detail.text || 'Runtime evaluation error');
    }
    return res.result?.value;
  }

  close() {
    this.ws.close();
  }
}

async function run() {
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    throw new Error('No headless Chromium/Chrome/Edge executable found. Set DAILY_STUDIO_E2E_BROWSER.');
  }

  const vitePort = await getFreePort();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'daily-studio-e2e-'));
  const viteMod = await import(pathToFileURL(path.join(WORKSPACE, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href);

  const harnessCode = `
    import React from 'react';
    import ReactDOM from 'react-dom/client';
    import * as mb from 'mediabunny';
    import '@fontsource/inter/latin-600.css';
    import '@fontsource/inter/latin-700.css';
    import '@fontsource/playfair-display/latin-600.css';
    import App from '/src/App.tsx';
    import { loadWorkspace, writeMedia, updateWorkspace } from '/src/store/workspaceData.ts';
    import { ExportStageHost } from '/src/components/ExportStageHost.tsx';
    import { Topbar } from '/src/components/Topbar.tsx';
    import { Inspector } from '/src/components/Inspector.tsx';
    import {
      exportStageAsPng,
      exportStageAsVideo,
      renderStageAsPngBlob,
      renderStageAsVideoBlob,
    } from '/src/utils/exporter.ts';
    import { buildZipBlob } from '/src/utils/zipArchive.ts';
    import { exportFileBase } from '/src/utils/videoExportHelpers.ts';
    import { createTextLayer, createWidgetLayer } from '/src/data/presets.ts';
    window.__DS_E2E__ = {
      React,
      ReactDOM,
      mb,
      App,
      loadWorkspace,
      writeMedia,
      updateWorkspace,
      ExportStageHost,
      Topbar,
      Inspector,
      exportStageAsPng,
      exportStageAsVideo,
      renderStageAsPngBlob,
      renderStageAsVideoBlob,
      buildZipBlob,
      exportFileBase,
      createTextLayer,
      createWidgetLayer,
    };
  `;

  const virtualPlugin = {
    name: 'daily-studio-e2e-harness',
    configureServer(srv) {
      srv.middlewares.use(async (req, res, next) => {
        if (req.url === '/__e2e.html') {
          const html = await srv.transformIndexHtml(
            '/__e2e.html',
            '<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module" src="/__e2e_virtual.ts"></script></body></html>',
          );
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html');
          res.end(html);
          return;
        }
        next();
      });
    },
    resolveId(id) {
      if (id === '/__e2e_virtual.ts') return '\0daily-studio-e2e.ts';
      return null;
    },
    load(id) {
      if (id === '\0daily-studio-e2e.ts') return harnessCode;
      return null;
    },
  };

  const server = await viteMod.createServer({
    root: WORKSPACE,
    server: { port: vitePort, host: '127.0.0.1', strictPort: true, hmr: false },
    optimizeDeps: {
      include: ['mediabunny', 'modern-screenshot', 'react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    plugins: [virtualPlugin],
  });

  await server.listen();
  await server.warmupRequest('/__e2e_virtual.ts').catch(() => {});

  let chromeProc = null;
  let cdp = null;

  try {
    chromeProc = spawn(
      browserPath,
      [
        '--headless=new',
        `--remote-debugging-port=${cdpPort}`,
        `--user-data-dir=${userDataDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--autoplay-policy=no-user-gesture-required',
        '--disable-background-timer-throttling',
        '--disable-gpu-sandbox',
        `http://127.0.0.1:${vitePort}/__e2e.html`,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );

    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/list`);
    const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === 'page') ?? targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('CDP page target unavailable');
    }

    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');

    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      try {
        if (await cdp.evaluate('Boolean(window.__DS_E2E__)')) break;
      } catch (err) {
        if (!String(err?.message || err).includes('Execution context was destroyed')) throw err;
      }
      await sleep(150);
    }
    assert.equal(await cdp.evaluate('Boolean(window.__DS_E2E__)'), true, 'E2E harness initialized');

    const report = await cdp.evaluate(`(async () => {
      const {
        React,
        ReactDOM,
        mb,
        App,
        loadWorkspace,
        writeMedia,
        updateWorkspace,
        ExportStageHost,
        Topbar,
        Inspector,
        exportStageAsPng,
        exportStageAsVideo,
        renderStageAsPngBlob,
        renderStageAsVideoBlob,
        buildZipBlob,
        exportFileBase,
        createTextLayer,
        createWidgetLayer,
      } = window.__DS_E2E__;
      await document.fonts.ready;

      const downloads = [];
      const origCreateObjectUrl = URL.createObjectURL.bind(URL);
      const blobRegistry = new Map();
      URL.createObjectURL = (obj) => {
        const url = origCreateObjectUrl(obj);
        if (obj instanceof Blob) blobRegistry.set(url, obj);
        return url;
      };
      const origAnchorClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download && this.href) {
          downloads.push({
            download: this.download,
            href: this.href,
            blob: blobRegistry.get(this.href) || null,
          });
          return;
        }
        return origAnchorClick.call(this);
      };

      function findBoxOffset(bytes, fourcc) {
        const codes = Array.from(fourcc, (c) => c.charCodeAt(0));
        for (let i = 0; i <= bytes.length - 4; i++) {
          if (bytes[i] === codes[0] && bytes[i+1] === codes[1] && bytes[i+2] === codes[2] && bytes[i+3] === codes[3]) {
            return i;
          }
        }
        return -1;
      }

      async function makeSyntheticImage(width, height) {
        const c = new OffscreenCanvas(width, height);
        const ctx = c.getContext('2d');
        const grad = ctx.createLinearGradient(0, 0, width, height);
        grad.addColorStop(0, '#FF4D6D');
        grad.addColorStop(1, '#3A86FF');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#FFE066';
        ctx.fillRect(Math.round(width * 0.2), Math.round(height * 0.4), Math.round(width * 0.6), Math.round(height * 0.2));
        return c.convertToBlob({ type: 'image/png' });
      }

      async function makeSyntheticVideo({ width, height, durationSec, fps, format, rotation = 0, withAudio = true }) {
        const outFormat = format === 'mov'
          ? new mb.MovOutputFormat({ fastStart: 'in-memory' })
          : new mb.Mp4OutputFormat({ fastStart: 'in-memory' });
        const output = new mb.Output({ format: outFormat, target: new mb.BufferTarget() });

        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext('2d');
        const videoCodec = await mb.getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width, height });
        const videoSource = new mb.CanvasSource(canvas, {
          codec: videoCodec || 'avc',
          quality: new mb.Quality({ bitrate: 2_500_000 }),
        });
        output.addVideoTrack(videoSource, { rotation });

        let audioSource = null;
        if (withAudio) {
          const audioCodec = (await mb.canEncodeAudio('aac')) ? 'aac' : 'opus';
          audioSource = new mb.AudioBufferSource({
            codec: audioCodec,
            quality: new mb.Quality('high'),
          });
          output.addAudioTrack(audioSource);
        }

        await output.start();
        const totalFrames = Math.round(durationSec * fps);
        for (let i = 0; i < totalFrames; i++) {
          const t = i / totalFrames;
          ctx.fillStyle = '#090910';
          ctx.fillRect(0, 0, width, height);
          ctx.fillStyle = i < totalFrames / 2 ? '#FF3366' : '#22EE88';
          ctx.fillRect(0, Math.round(t * (height - 260)), width, 260);
          await videoSource.add(i / fps, 1 / fps);
        }
        videoSource.close();

        if (audioSource) {
          const sr = 48000;
          const samples = Math.round(sr * durationSec);
          const audioBuf = new AudioBuffer({ length: samples, numberOfChannels: 2, sampleRate: sr });
          for (let ch = 0; ch < 2; ch++) {
            const data = audioBuf.getChannelData(ch);
            for (let s = 0; s < samples; s++) {
              data[s] = 0.25 * Math.sin(2 * Math.PI * 440 * (s / sr));
            }
          }
          await audioSource.add(audioBuf);
          audioSource.close();
        }

        await output.finalize();
        return new Blob([output.target.buffer], { type: format === 'mov' ? 'video/quicktime' : 'video/mp4' });
      }

      async function makeInfinityWebm(durationMs = 1000) {
        const c = document.createElement('canvas');
        c.width = 360;
        c.height = 640;
        const ctx = c.getContext('2d');
        let frame = 0;
        const draw = () => {
          ctx.fillStyle = frame % 2 === 0 ? '#112244' : '#331144';
          ctx.fillRect(0, 0, 360, 640);
          ctx.fillStyle = '#FFCC00';
          ctx.fillRect(0, (frame * 20) % 500, 360, 140);
          frame++;
        };
        draw();
        const stream = c.captureStream(25);
        const audioCtx = new AudioContext();
        const osc = audioCtx.createOscillator();
        osc.frequency.value = 520;
        const gain = audioCtx.createGain();
        gain.gain.value = 0.2;
        const dest = audioCtx.createMediaStreamDestination();
        osc.connect(gain);
        gain.connect(dest);
        osc.start();
        const combined = new MediaStream([...stream.getTracks(), ...dest.stream.getTracks()]);
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm';
        const rec = new MediaRecorder(combined, { mimeType: mime });
        const chunks = [];
        rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        const timer = setInterval(draw, 40);
        const done = new Promise((res) => { rec.onstop = res; });
        rec.start(100);
        await new Promise((r) => setTimeout(r, durationMs));
        clearInterval(timer);
        rec.stop();
        await done;
        osc.stop();
        await audioCtx.close();
        for (const t of combined.getTracks()) t.stop();
        return new Blob(chunks, { type: mime });
      }

      async function inspectMedia(blob, sampleY = 960) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const isMp4 = findBoxOffset(bytes, 'ftyp') >= 0;
        let fastStart = null;
        if (isMp4) {
          const moov = findBoxOffset(bytes, 'moov');
          const mdat = findBoxOffset(bytes, 'mdat');
          fastStart = moov >= 0 && mdat > moov;
        }
        const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(blob) });
        try {
          const vTrack = await input.getPrimaryVideoTrack();
          const aTrack = await input.getPrimaryAudioTrack();
          const vCodec = vTrack ? await vTrack.getCodec() : null;
          const aCodec = aTrack ? await aTrack.getCodec() : null;
          const width = vTrack ? await vTrack.getDisplayWidth() : 0;
          const height = vTrack ? await vTrack.getDisplayHeight() : 0;
          const rotation = vTrack ? await vTrack.getRotation() : null;
          const duration = await input.computeDuration().catch(() => 0);

          const frameStats = [];
          if (vTrack && (await vTrack.canDecode())) {
            const sink = new mb.VideoSampleSink(vTrack);
            const c = new OffscreenCanvas(width, height);
            const ctx = c.getContext('2d');
            for await (const sample of sink.samples()) {
              sample.draw(ctx, 0, 0, width, height);
              const px = ctx.getImageData(Math.round(width / 2) - 4, sampleY - 4, 8, 8).data;
              let sumR = 0, sumG = 0, sumB = 0;
              for (let i = 0; i < px.length; i += 4) {
                sumR += px[i]; sumG += px[i+1]; sumB += px[i+2];
              }
              const n = px.length / 4;
              frameStats.push({
                ts: Math.round(sample.timestamp * 1000) / 1000,
                r: Math.round(sumR / n),
                g: Math.round(sumG / n),
                b: Math.round(sumB / n),
              });
              sample.close();
            }
          }

          let audioRms = 0;
          if (aTrack && (await aTrack.canDecode())) {
            const aSink = new mb.AudioSampleSink(aTrack);
            let sq = 0, cnt = 0;
            for await (const asample of aSink.samples()) {
              const buf = new Float32Array(asample.numberOfFrames);
              asample.copyTo(buf, { planeIndex: 0, format: 'f32-planar' });
              for (let i = 0; i < buf.length; i++) sq += buf[i] * buf[i];
              cnt += buf.length;
              asample.close();
              if (cnt >= 12000) break;
            }
            audioRms = cnt > 0 ? Math.sqrt(sq / cnt) : 0;
          }

          return {
            size: blob.size,
            fastStart,
            vCodec,
            aCodec,
            width,
            height,
            rotation,
            duration,
            frameCount: frameStats.length,
            uniqueFrostedColors: new Set(frameStats.map((f) => f.r + ',' + f.g + ',' + f.b)).size,
            audioRms: Math.round(audioRms * 10000) / 10000,
          };
        } finally {
          input.dispose();
        }
      }

      async function decodePngDimensions(blob) {
        const bmp = await createImageBitmap(blob);
        try {
          return { width: bmp.width, height: bmp.height };
        } finally {
          bmp.close();
        }
      }

      function readZipFilenamesAndPayloads(bytes) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const decoder = new TextDecoder();
        let eocd = -1;
        for (let i = bytes.length - 22; i >= 0; i--) {
          if (view.getUint32(i, true) === 0x06054b50) {
            eocd = i;
            break;
          }
        }
        const total = view.getUint16(eocd + 10, true);
        let cd = view.getUint32(eocd + 16, true);
        const items = [];
        for (let i = 0; i < total; i++) {
          const uncompressedSize = view.getUint32(cd + 24, true);
          const nameLen = view.getUint16(cd + 28, true);
          const extraLen = view.getUint16(cd + 30, true);
          const commentLen = view.getUint16(cd + 32, true);
          const localOffset = view.getUint32(cd + 42, true);
          const filename = decoder.decode(bytes.slice(cd + 46, cd + 46 + nameLen));
          const lName = view.getUint16(localOffset + 26, true);
          const lExtra = view.getUint16(localOffset + 28, true);
          const start = localOffset + 30 + lName + lExtra;
          items.push({ filename, bytes: bytes.slice(start, start + uncompressedSize) });
          cd += 46 + nameLen + extraLen + commentLen;
        }
        return items;
      }

      const hostRoot = document.createElement('div');
      document.body.appendChild(hostRoot);
      const artboardRef = { current: null };
      const root = ReactDOM.createRoot(hostRoot);

      const renderDoc = async (doc, formatId) => {
        root.render(React.createElement(ExportStageHost, { doc, formatId, artboardRef }));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      };

      const baseBg = {
        type: 'video',
        color: '#09090B',
        gradient: 'linear-gradient(160deg, #09090B 0%, #1C1C21 100%)',
        mediaUrl: null,
        mediaName: 'teste.mp4',
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        overlayOpacity: 0.15,
        overlayColor: '#000000',
      };

      const layers = [
        { ...createTextLayer('lineHighlight', 0, 'story'), x: 540, y: 420, fontSize: 42.4, text: 'Linha um\\nLinha dois destaque' },
        { ...createTextLayer('glass', 1, 'story'), x: 540, y: 960, fontSize: 44.6, scale: 1.15, rotation: -6, text: 'Vidro dinâmico' },
        { ...createWidgetLayer('mention', 'story'), x: 540, y: 1380, theme: 'frosted' },
      ];

      // 1. Spec 3 PNG fidelity + Playfair/Inter + frosted photo blur
      const photoBlob = await makeSyntheticImage(1600, 1200);
      const photoUrl = origCreateObjectUrl(photoBlob);
      const photoBg = { ...baseBg, type: 'image', mediaUrl: photoUrl, mediaName: 'foto.png' };
      await renderDoc({ background: photoBg, layers }, 'story');
      await exportStageAsPng({ artboardEl: artboardRef.current, background: photoBg, filename: 'spec3-png', formatId: 'story' });
      const pngDims = await decodePngDimensions(downloads.pop().blob);

      // 2. Spec 4 MP4 in hidden tab + progress tracking
      const mp4Source = await makeSyntheticVideo({ width: 720, height: 1280, durationSec: 1.6, fps: 24, format: 'mp4', withAudio: true });
      const mp4Url = origCreateObjectUrl(mp4Source);
      const videoBg = { ...baseBg, mediaUrl: mp4Url };
      await renderDoc({ background: videoBg, layers }, 'story');

      const stageVideo = document.createElement('video');
      stageVideo.muted = true;
      stageVideo.src = mp4Url;
      document.body.appendChild(stageVideo);
      await new Promise((r) => stageVideo.addEventListener('loadeddata', r, { once: true }));

      const origVisDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      let hiddenTabMp4 = null;
      let progressCount = 0;
      try {
        await exportStageAsVideo({
          artboardEl: artboardRef.current,
          videoEl: stageVideo,
          videoBlob: mp4Source,
          background: videoBg,
          filename: 'spec4-hidden',
          formatId: 'story',
          signal: new AbortController().signal,
          onProgress: () => { progressCount++; },
        });
        hiddenTabMp4 = await inspectMedia(downloads.pop().blob, 1380);
      } finally {
        if (origVisDesc) Object.defineProperty(document, 'visibilityState', origVisDesc);
        else delete document.visibilityState;
      }

      // 3. Spec 4 rotated MOV
      const movInput = await makeSyntheticVideo({ width: 1280, height: 720, durationSec: 0.6, fps: 30, format: 'mov', rotation: 90, withAudio: false });
      await exportStageAsVideo({
        artboardEl: artboardRef.current,
        videoEl: stageVideo,
        videoBlob: movInput,
        background: { ...baseBg, mediaUrl: origCreateObjectUrl(movInput) },
        filename: 'spec4-mov',
        formatId: 'story',
        signal: new AbortController().signal,
        onProgress: () => {},
      });
      const movReport = await inspectMedia(downloads.pop().blob, 1380);

      // 4. Spec 5 Trim (0.4s -> 1.2s) & Muted audio (videoMuted: true) in WebCodecs/Mediabunny
      const trimmedArtifact = await renderStageAsVideoBlob({
        artboardEl: artboardRef.current,
        videoEl: stageVideo,
        videoBlob: mp4Source,
        background: { ...videoBg, videoTrimStart: 0.4, videoTrimEnd: 1.2, videoMuted: false },
        formatId: 'story',
        signal: new AbortController().signal,
        onProgress: () => {},
      });
      const trimmedReport = await inspectMedia(trimmedArtifact.blob, 1380);

      const mutedArtifact = await renderStageAsVideoBlob({
        artboardEl: artboardRef.current,
        videoEl: stageVideo,
        videoBlob: mp4Source,
        background: { ...videoBg, videoMuted: true },
        formatId: 'story',
        signal: new AbortController().signal,
        onProgress: () => {},
      });
      const mutedReport = await inspectMedia(mutedArtifact.blob, 1380);

      // 5. Spec 4 & 5 Fallback MediaRecorder (Infinity WebM + MP4 Trim + Muted)
      const webmInput = await makeInfinityWebm(1000);
      const OrigVideoEncoder = window.VideoEncoder;
      window.VideoEncoder = undefined;
      let fallbackAudioReport = null;
      let fallbackTrimMp4Report = null;
      let fallbackMutedReport = null;
      const fallbackTrimProgress = [];
      try {
        const fallbackAudio = await renderStageAsVideoBlob({
          artboardEl: artboardRef.current,
          videoEl: stageVideo,
          videoBlob: webmInput,
          background: { ...baseBg, mediaUrl: origCreateObjectUrl(webmInput), videoMuted: false },
          formatId: 'story',
          signal: new AbortController().signal,
          onProgress: () => {},
        });
        fallbackAudioReport = await inspectMedia(fallbackAudio.blob, 1380);

        const fallbackTrimMp4 = await renderStageAsVideoBlob({
          artboardEl: artboardRef.current,
          videoEl: stageVideo,
          videoBlob: mp4Source,
          background: { ...videoBg, videoMuted: true, videoTrimStart: 0.4, videoTrimEnd: 1.0 },
          formatId: 'story',
          signal: new AbortController().signal,
          onProgress: (p, t) => fallbackTrimProgress.push({ p, t }),
        });
        fallbackTrimMp4Report = await inspectMedia(fallbackTrimMp4.blob, 1380);

        const fallbackMuted = await renderStageAsVideoBlob({
          artboardEl: artboardRef.current,
          videoEl: stageVideo,
          videoBlob: webmInput,
          background: { ...baseBg, mediaUrl: origCreateObjectUrl(webmInput), videoMuted: true },
          formatId: 'story',
          signal: new AbortController().signal,
          onProgress: () => {},
        });
        fallbackMutedReport = await inspectMedia(fallbackMuted.blob, 1380);
      } finally {
        window.VideoEncoder = OrigVideoEncoder;
      }

      // 6. Spec 5 Multi-screen Batch Export -> ZIP (mixed PNG + offscreen PNG video capture + trimmed MP4) on feed-3-4 (1080x1440)
      const feed34Layers = [
        { ...createTextLayer('solid', 0, 'feed-3-4'), x: 540, y: 360, text: 'Slide Carrossel' },
        { ...createWidgetLayer('mention', 'feed-3-4'), x: 540, y: 720, theme: 'frosted' },
      ];
      const slideScreens = [
        {
          id: 's1',
          name: 'Capa',
          background: { ...baseBg, type: 'gradient', mediaUrl: null, mediaName: null },
          layers: feed34Layers,
        },
        {
          id: 's2',
          name: 'Foto',
          background: photoBg,
          layers: feed34Layers,
        },
        {
          id: 's3',
          name: 'Clipe',
          background: { ...videoBg, videoTrimStart: 0.5, videoTrimEnd: 1.1, videoMuted: true },
          layers: feed34Layers,
        },
      ];

      const zipEntries = [];
      for (let i = 0; i < slideScreens.length; i++) {
        const sc = slideScreens[i];
        await renderDoc({ background: sc.background, layers: sc.layers }, 'feed-3-4');
        const baseName = exportFileBase('Carrossel Teste', sc.name, i);
        if (sc.background.type === 'video') {
          const vArt = await renderStageAsVideoBlob({
            artboardEl: artboardRef.current,
            videoEl: null,
            videoBlob: mp4Source,
            background: sc.background,
            formatId: 'feed-3-4',
            signal: new AbortController().signal,
            onProgress: () => {},
          });
          zipEntries.push({ filename: baseName + '.' + vArt.extension, blob: vArt.blob });
        } else {
          const pArt = await renderStageAsPngBlob({
            artboardEl: artboardRef.current,
            background: sc.background,
            formatId: 'feed-3-4',
          });
          zipEntries.push({ filename: baseName + '.' + pArt.extension, blob: pArt.blob });
        }
      }

      // Also test offscreen video -> PNG snapshot without passing videoEl
      await renderDoc({ background: videoBg, layers: feed34Layers }, 'feed-3-4');
      const videoSnapshotPng = await renderStageAsPngBlob({
        artboardEl: artboardRef.current,
        background: { ...videoBg, videoTrimStart: 0.4 },
        formatId: 'feed-3-4',
        videoEl: null,
        videoBlob: mp4Source,
      });
      const videoSnapshotDims = await decodePngDimensions(videoSnapshotPng.blob);

      const batchZip = await buildZipBlob(zipEntries);
      const parsedZip = readZipFilenamesAndPayloads(new Uint8Array(await batchZip.arrayBuffer()));
      const zipMp4Report = await inspectMedia(new Blob([parsedZip[2].bytes], { type: 'video/mp4' }), 720);
      const zipPng0Dims = await decodePngDimensions(new Blob([parsedZip[0].bytes], { type: 'image/png' }));
      const zipPng1Dims = await decodePngDimensions(new Blob([parsedZip[1].bytes], { type: 'image/png' }));

      // 6b. UI integration smoke check: Topbar batch menu & Inspector video trim/mute controls
      const uiRootEl = document.createElement('div');
      document.body.appendChild(uiRootEl);
      const uiRoot = ReactDOM.createRoot(uiRootEl);
      let topbarBatchClicked = false;
      const noopAsync = async () => {};
      uiRoot.render(React.createElement(Topbar, {
        projectName: 'Carrossel Teste',
        formatId: 'feed-3-4',
        onChangeProjectName: () => {},
        onOpenProjects: () => {},
        syncLabel: 'Salvo localmente',
        syncTone: 'ok',
        canUndo: false,
        canRedo: false,
        onUndo: () => {},
        onRedo: () => {},
        zoomMode: 'fit',
        effectiveScale: 0.5,
        onChangeZoom: () => {},
        showSafeArea: false,
        onToggleSafeArea: () => {},
        hasVideoBackground: true,
        screenCount: 3,
        hasAnyVideoScreen: true,
        isExporting: false,
        onExportPng: () => {},
        onExportVideo: () => {},
        onExportBatchAuto: () => { topbarBatchClicked = true; },
        onExportBatchPng: () => {},
        profile: { email: 'user@example.com' },
        onSignOut: noopAsync,
        signingOut: false,
      }));
      await new Promise((r) => setTimeout(r, 40));
      const exportButtons = Array.from(uiRootEl.querySelectorAll('button'));
      const exportTrigger = exportButtons.find((btn) => btn.textContent?.includes('Exportar'));
      exportTrigger?.click();
      await new Promise((r) => setTimeout(r, 40));
      const zipMenuItem = Array.from(uiRootEl.querySelectorAll('button')).find((b) => b.textContent?.includes('Exportar Projeto (.zip)'));
      const hasPngBatchItem = Array.from(uiRootEl.querySelectorAll('button')).some((b) => b.textContent?.includes('Exportar Todas em PNG (.zip)'));
      zipMenuItem?.click();

      const recordedBackgroundPatches = [];
      uiRoot.render(React.createElement(Inspector, {
        doc: { background: videoBg, layers: [] },
        formatId: 'story',
        videoTrimContext: { duration: 4.5, getCurrentTime: () => 1.2, seekTo: () => {} },
        selectedLayer: null,
        selectedLayerIds: [],
        onAlignLayers: () => {},
        onSaveFavorite: async () => true,
        onSelectLayer: () => {},
        onUpdateBackground: (patch) => recordedBackgroundPatches.push(patch),
        onUpdateLayer: () => {},
        onRecordSnapshot: () => {},
        onMoveLayerOrder: () => {},
        onDuplicateLayer: () => {},
        onDeleteLayer: () => {},
        onToggleVisibility: () => {},
        onToggleLock: () => {},
      }));
      await new Promise((r) => setTimeout(r, 40));
      const muteSegBtn = Array.from(uiRootEl.querySelectorAll('[aria-label="Áudio do arquivo final"] button')).find((b) => b.textContent?.includes('Silenciar'));
      muteSegBtn?.click();
      const useCurrentStartBtn = uiRootEl.querySelector('button[title="Usar tempo atual do vídeo como início"]');
      useCurrentStartBtn?.click();
      uiRoot.unmount();
      uiRootEl.remove();

      // 6c. Full real <App> (WorkspaceEditor) Batch Export, CanvasStage stability, preflight missing-media guard & mid-batch cancel
      const appAccount = 'e2e-app-user';
      await writeMedia(appAccount, 'e2e-img-1', { file: photoBlob, name: 'foto-real.png' });
      await writeMedia(appAccount, 'e2e-vid-1', { file: mp4Source, name: 'clipe-real.mp4' });

      const buildRealProject = (withMissingScreen) => {
        const screens = [
          {
            id: 'app-s1',
            name: 'Capa',
            background: { ...baseBg, type: 'gradient', mediaUrl: null, mediaName: null },
            layers: feed34Layers,
          },
          {
            id: 'app-s2',
            name: 'Foto Local',
            background: { ...baseBg, type: 'image', localMediaId: 'e2e-img-1', mediaUrl: null, mediaName: null },
            layers: feed34Layers,
          },
          {
            id: 'app-s3',
            name: 'Video Local',
            background: {
              ...baseBg,
              type: 'video',
              localMediaId: 'e2e-vid-1',
              mediaUrl: null,
              mediaName: null,
              videoTrimStart: 0.5,
              videoTrimEnd: 1.1,
              videoMuted: true,
            },
            layers: feed34Layers,
          },
        ];
        if (withMissingScreen) {
          screens.push({
            id: 'app-s4',
            name: 'Tela Quebrada',
            background: { ...baseBg, type: 'image', localMediaId: 'missing-media-e2e', mediaUrl: null, mediaName: null },
            layers: feed34Layers,
          });
        }
        return {
          version: 3,
          id: 'proj-e2e-batch',
          name: 'Lote Real App',
          projectName: 'Lote Real App',
          formatId: 'feed-3-4',
          screens,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          archivedAt: null,
        };
      };

      const seedAppWorkspace = async (withMissingScreen) => {
        await loadWorkspace(appAccount);
        const proj = buildRealProject(withMissingScreen);
        await updateWorkspace(appAccount, (prev) => ({
          ...prev,
          activeProjectId: proj.id,
          projects: { [proj.id]: { document: proj, revision: 1 } },
        }));
      };

      const mountRealApp = async () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const r = ReactDOM.createRoot(container);
        r.render(React.createElement(App, {
          userId: appAccount,
          profile: { email: 'e2e@example.com' },
          offline: true,
          canSync: false,
          onSignOut: async () => {},
          signingOut: false,
        }));
        const deadline = Date.now() + 8000;
        while (Date.now() < deadline) {
          if (container.querySelector('main') && Array.from(container.querySelectorAll('button')).some((b) => b.textContent?.includes('Exportar'))) {
            break;
          }
          await new Promise((res) => setTimeout(res, 40));
        }
        await new Promise((res) => setTimeout(res, 80));
        return { container, unmount: () => { r.unmount(); container.remove(); } };
      };

      const waitForModalFinish = async (container, timeoutMs = 20000) => {
        const endAt = Date.now() + timeoutMs;
        let sawBatchScreenLabel = false;
        while (Date.now() < endAt) {
          const dialog = container.querySelector('[role="dialog"]');
          const text = dialog?.textContent ?? '';
          if (/Tela \\d+ de \\d+/.test(text)) sawBatchScreenLabel = true;
          const alertText = dialog?.querySelector('.bg-\\\\[\\\\#1F1215\\\\]')?.textContent
            ?? (text.includes('Reconecte a mídia') ? text : null);
          const doneBtn = Array.from(dialog?.querySelectorAll('button') ?? []).find((b) => b.textContent?.trim() === 'Concluir');
          if (doneBtn) {
            return { sawBatchScreenLabel, errorText: text.includes('Reconecte') ? text : alertText, dialogText: text };
          }
          await new Promise((res) => setTimeout(res, 40));
        }
        throw new Error('Timed out waiting for ExportModal completion');
      };

      // 6c-1: Valid 3-screen batch export inside real <App>
      await seedAppWorkspace(false);
      let mounted = await mountRealApp();
      const stageBeforeBatch = mounted.container.querySelector('main');
      const activeScreenBefore = mounted.container.querySelector('[aria-current="true"]')?.textContent;
      Array.from(mounted.container.querySelectorAll('button')).find((b) => b.textContent?.includes('Exportar'))?.click();
      await new Promise((res) => setTimeout(res, 40));
      Array.from(mounted.container.querySelectorAll('button')).find((b) => b.textContent?.includes('Exportar Projeto (.zip)'))?.click();
      const batchUiOutcome = await waitForModalFinish(mounted.container);
      const stageStayedSameNode = mounted.container.querySelector('main') === stageBeforeBatch;
      const activeScreenAfter = mounted.container.querySelector('[aria-current="true"]')?.textContent;
      const realAppZipDl = downloads.pop();
      const realAppZipEntries = readZipFilenamesAndPayloads(new Uint8Array(await realAppZipDl.blob.arrayBuffer()));
      const realAppZipMp4 = await inspectMedia(new Blob([realAppZipEntries[2].bytes], { type: 'video/mp4' }), 720);

      // 6c-2: Mid-batch cancel inside real <App>
      Array.from(mounted.container.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Concluir')?.click();
      await new Promise((res) => setTimeout(res, 40));
      Array.from(mounted.container.querySelectorAll('button')).find((b) => b.textContent?.includes('Exportar'))?.click();
      await new Promise((res) => setTimeout(res, 40));
      Array.from(mounted.container.querySelectorAll('button')).find((b) => b.textContent?.includes('Exportar Projeto (.zip)'))?.click();
      await new Promise((res) => setTimeout(res, 120));
      Array.from(mounted.container.querySelectorAll('[role="dialog"] button')).find((b) => b.textContent?.includes('Cancelar exportação'))?.click();
      await new Promise((res) => setTimeout(res, 300));
      const cancelClosedModal = !mounted.container.querySelector('[role="dialog"]');
      mounted.unmount();

      // 6c-3: Preflight missing localMediaId error inside real <App>
      await seedAppWorkspace(true);
      mounted = await mountRealApp();
      Array.from(mounted.container.querySelectorAll('button')).find((b) => b.textContent?.includes('Exportar'))?.click();
      await new Promise((res) => setTimeout(res, 40));
      Array.from(mounted.container.querySelectorAll('button')).find((b) => b.textContent?.includes('Exportar Projeto (.zip)'))?.click();
      const preflightOutcome = await waitForModalFinish(mounted.container, 8000);
      mounted.unmount();

      // 7. Abort cancellation check
      const abortCtrl = new AbortController();
      setTimeout(() => abortCtrl.abort(new DOMException('Cancel', 'AbortError')), 120);
      await exportStageAsVideo({
        artboardEl: artboardRef.current,
        videoEl: stageVideo,
        videoBlob: mp4Source,
        background: videoBg,
        filename: 'should-not-download',
        formatId: 'story',
        signal: abortCtrl.signal,
        onProgress: () => {},
      });

      return {
        pngDims,
        hiddenTabMp4,
        progressCount,
        movReport,
        trimmedReport,
        mutedReport,
        fallbackAudioReport,
        fallbackTrimMp4Report,
        fallbackTrimProgress,
        fallbackMutedReport,
        zipFilenames: parsedZip.map((entry) => entry.filename),
        zipPng0Dims,
        zipPng1Dims,
        zipMp4Report,
        videoSnapshotDims,
        topbarBatchClicked,
        hasPngBatchItem,
        recordedBackgroundPatches,
        realAppBatch: {
          downloadName: realAppZipDl.download,
          filenames: realAppZipEntries.map((e) => e.filename),
          mp4Duration: realAppZipMp4.duration,
          mp4Width: realAppZipMp4.width,
          mp4Height: realAppZipMp4.height,
          mp4AudioCodec: realAppZipMp4.aCodec,
          stageStayedSameNode,
          activeScreenBefore,
          activeScreenAfter,
          sawBatchScreenLabel: batchUiOutcome.sawBatchScreenLabel,
          cancelClosedModal,
          preflightText: preflightOutcome.dialogText,
        },
        remainingDownloads: downloads.length,
      };
    })()`);

    console.log('E2E Export Suite Report:', JSON.stringify(report, null, 2));

    assert.deepEqual(report.pngDims, { width: 1080, height: 1920 });
    assert.equal(report.hiddenTabMp4.fastStart, true);
    assert.equal(report.hiddenTabMp4.vCodec, 'avc');
    assert.equal(report.hiddenTabMp4.aCodec, 'aac');
    assert.ok(report.hiddenTabMp4.audioRms > 0.05);
    assert.ok(report.hiddenTabMp4.uniqueFrostedColors >= 3);
    assert.ok(report.progressCount >= 2 && report.progressCount <= 40);

    assert.equal(report.movReport.width, 1080);
    assert.equal(report.movReport.height, 1920);
    assert.equal(report.movReport.rotation, 0);
    assert.equal(report.movReport.aCodec, null);

    // Spec 5: Trim & Muted
    assert.ok(report.trimmedReport.duration >= 0.65 && report.trimmedReport.duration <= 1.0, `unexpected trimmed duration ${report.trimmedReport.duration}`);
    assert.equal(report.trimmedReport.aCodec, 'aac');
    assert.ok(report.trimmedReport.audioRms > 0.05);

    assert.equal(report.mutedReport.aCodec, null);
    assert.equal(report.mutedReport.audioRms, 0);

    // Fallback checks (note MediaRecorder includes ~0.25-0.35s wall-clock startup latency relative to 1.6s MP4 source)
    assert.equal(report.fallbackAudioReport.aCodec, 'aac');
    assert.ok(report.fallbackAudioReport.audioRms > 0.05);
    assert.equal(report.fallbackTrimMp4Report.aCodec, null);
    assert.equal(report.fallbackTrimMp4Report.audioRms, 0);
    assert.ok(
      report.fallbackTrimMp4Report.duration >= 0.45 && report.fallbackTrimMp4Report.duration <= 1.15,
      `unexpected trimmed fallback duration ${report.fallbackTrimMp4Report.duration}`,
    );
    assert.equal(report.fallbackMutedReport.aCodec, null);
    assert.equal(report.fallbackMutedReport.audioRms, 0);

    // Spec 5: Multi-screen ZIP batch & offscreen video->PNG
    assert.deepEqual(report.zipFilenames, [
      'carrossel-teste-01-capa.png',
      'carrossel-teste-02-foto.png',
      'carrossel-teste-03-clipe.mp4',
    ]);
    assert.deepEqual(report.zipPng0Dims, { width: 1080, height: 1440 });
    assert.deepEqual(report.zipPng1Dims, { width: 1080, height: 1440 });
    assert.deepEqual(report.videoSnapshotDims, { width: 1080, height: 1440 });
    assert.equal(report.zipMp4Report.width, 1080);
    assert.equal(report.zipMp4Report.height, 1440);
    assert.equal(report.zipMp4Report.fastStart, true);
    assert.equal(report.zipMp4Report.aCodec, null);
    assert.ok(report.zipMp4Report.uniqueFrostedColors >= 2, `expected frosted blur updates inside zip MP4, got ${report.zipMp4Report.uniqueFrostedColors}`);
    assert.ok(report.zipMp4Report.duration >= 0.45 && report.zipMp4Report.duration <= 0.85, `unexpected zip batch clip duration ${report.zipMp4Report.duration}`);
    assert.equal(report.topbarBatchClicked, true);
    assert.equal(report.hasPngBatchItem, true);
    assert.deepEqual(report.recordedBackgroundPatches, [
      { videoMuted: true },
      { videoTrimStart: 1.2 },
    ]);
    assert.equal(report.realAppBatch.downloadName, 'lote-real-app-telas.zip');
    assert.deepEqual(report.realAppBatch.filenames, [
      'lote-real-app-01-capa.png',
      'lote-real-app-02-foto-local.png',
      'lote-real-app-03-video-local.mp4',
    ]);
    assert.equal(report.realAppBatch.mp4Width, 1080);
    assert.equal(report.realAppBatch.mp4Height, 1440);
    assert.equal(report.realAppBatch.mp4AudioCodec, null);
    assert.ok(report.realAppBatch.mp4Duration >= 0.45 && report.realAppBatch.mp4Duration <= 0.85, `unexpected real app mp4 duration ${report.realAppBatch.mp4Duration}`);
    assert.equal(report.realAppBatch.stageStayedSameNode, true);
    assert.equal(report.realAppBatch.activeScreenBefore, 'Capa');
    assert.equal(report.realAppBatch.activeScreenAfter, 'Capa');
    assert.equal(report.realAppBatch.sawBatchScreenLabel, true);
    assert.equal(report.realAppBatch.cancelClosedModal, true);
    assert.ok(report.realAppBatch.preflightText.includes('Tela Quebrada'), `expected missing screen name in preflight error: ${report.realAppBatch.preflightText}`);
    assert.equal(report.remainingDownloads, 0);
  } finally {
    await cdp?.send('Browser.close').catch(() => {});
    cdp?.close();
    if (chromeProc && chromeProc.exitCode === null) {
      await Promise.race([
        new Promise((resolve) => chromeProc.once('exit', resolve)),
        sleep(1000).then(() => {
          try {
            chromeProc.kill('SIGKILL');
          } catch {
            // ignore already terminated
          }
        }),
      ]);
    }
    await server.close().catch(() => {});
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {
      // Ignore Windows temp handle lingering cleanly after process exit
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
