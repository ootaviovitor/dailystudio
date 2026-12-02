import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { createHash } from 'node:crypto';
import {Readable} from 'node:stream';
import {defineConfig, loadEnv, type Connect} from 'vite';
import {handleNeonAuthRequest} from './api/neon-auth.ts';
import {handleEditorRequest} from './api/editor.ts';
import {handleUploadSessionsRequest} from './api/upload-sessions.ts';
import {handleUploadStatusRequest} from './api/upload-status.ts';
import {handleUploadRequest} from './api/upload.ts';
import {handleUploadCompleteRequest} from './api/upload-complete.ts';
import {handleUploadFileRequest} from './api/upload-file.ts';

const apiHandlers: Record<string, (request: Request, env?: Record<string, string>) => Promise<Response>> = {
  '/api/editor': handleEditorRequest,
  '/api/upload-sessions': handleUploadSessionsRequest,
  '/api/upload-status': handleUploadStatusRequest,
  '/api/upload': handleUploadRequest,
  '/api/upload-complete': handleUploadCompleteRequest,
  '/api/upload-file': handleUploadFileRequest,
};

function apiMiddleware(env: Record<string, string>, scheme: string): Connect.NextHandleFunction {
  return async (req, res, next) => {
    const route = req.url?.split('?')[0];
    if (route === '/enviar') {
      req.url = '/upload.html' + (req.url?.slice(route.length) ?? '');
      return next();
    }
    const handler = route ? apiHandlers[route] : undefined;
    const authHandler = !handler && route?.startsWith('/api/auth/');
    if (!handler && !authHandler) return next();
    try {
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headersDistinct)) {
        for (const item of value ?? []) headers.append(key, item);
      }
      const init: RequestInit & {duplex?: 'half'} = { method: req.method, headers };
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        init.body = Readable.toWeb(req) as ReadableStream;
        init.duplex = 'half';
      }
      const request = new Request(`${scheme}://${req.headers.host}${req.url}`, init);
      const result = handler ? await handler(request, env) : await handleNeonAuthRequest(request, env);
      res.statusCode = result.status;
      result.headers.forEach((value, key) => {
        if (key !== 'set-cookie') res.setHeader(key, value);
      });
      const cookies = result.headers.getSetCookie();
      if (cookies.length > 0) res.setHeader('Set-Cookie', cookies);
      res.end(Buffer.from(await result.arrayBuffer()));
    } catch {
      res.writeHead(502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ code: 'API_UNAVAILABLE' }));
    }
  };
}

export default defineConfig(({mode}) => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'daily-studio-api',
        configureServer(server) {
          const env = loadEnv(mode, server.config.envDir, ['NEON_AUTH_', 'EDITOR_DATABASE_URL', 'BLOB_READ_WRITE_TOKEN']);
          server.middlewares.use(apiMiddleware(env, server.config.server.https ? 'https' : 'http'));
        },
        configurePreviewServer(server) {
          const env = loadEnv(mode, server.config.envDir, ['NEON_AUTH_', 'EDITOR_DATABASE_URL', 'BLOB_READ_WRITE_TOKEN']);
          server.middlewares.use(apiMiddleware(env, server.config.preview.https ? 'https' : 'http'));
        },
      },
      {
        name: 'daily-studio-offline',
        apply: 'build',
        closeBundle(error?: Error) {
          if (error) return;
          const dist = path.resolve(import.meta.dirname, 'dist');
          const files = fs.readdirSync(path.join(dist, 'assets'), {
            recursive: true,
            withFileTypes: true,
          }).filter((entry) => entry.isFile()).map((entry) => (
            '/' + path.relative(dist, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')
          )).sort();
          const hash = createHash('sha256');
          for (const file of ['/index.html', ...files]) {
            hash.update(file).update(fs.readFileSync(path.join(dist, file)));
          }
          const worker = fs.readFileSync(path.join(import.meta.dirname, 'src/service-worker.js'), 'utf8');
          fs.writeFileSync(path.join(dist, 'service-worker.js'), worker
            .replace('__EDITOR_BUILD__', hash.update(worker).digest('hex').slice(0, 16))
            .replace("'__EDITOR_FILES__'", JSON.stringify(files)));
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': import.meta.dirname,
      },
    },
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
          upload: path.resolve(import.meta.dirname, 'upload.html'),
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
