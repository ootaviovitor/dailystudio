import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {Readable} from 'node:stream';
import {defineConfig, loadEnv} from 'vite';
import {handleNeonAuthRequest} from './api/neon-auth.ts';

export default defineConfig(({mode}) => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'daily-studio-auth',
        apply: 'serve',
        configureServer(server) {
          const env = loadEnv(mode, server.config.envDir, 'NEON_AUTH_');
          server.middlewares.use(async (req, res, next) => {
            if (!req.url?.startsWith('/api/auth/')) return next();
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
              const scheme = server.config.server.https ? 'https' : 'http';
              const request = new Request(`${scheme}://${req.headers.host}${req.url}`, init);
              const result = await handleNeonAuthRequest(request, env);
              res.statusCode = result.status;
              result.headers.forEach((value, key) => {
                if (key !== 'set-cookie') res.setHeader(key, value);
              });
              const cookies = result.headers.getSetCookie();
              if (cookies.length > 0) res.setHeader('Set-Cookie', cookies);
              res.end(Buffer.from(await result.arrayBuffer()));
            } catch {
              res.writeHead(502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
              res.end(JSON.stringify({ code: 'AUTH_UNAVAILABLE' }));
            }
          });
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
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
