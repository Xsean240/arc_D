import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const host = process.env.TAURI_DEV_HOST;

const DEV_PROXY_ALLOWLIST = new Set([
  'neodb.social',
  'v3.sg.media-imdb.com',
  'kitsu.io',
  'api.mangadex.org',
  'catalog.gog.com',
  'store.steampowered.com',
  'itunes.apple.com',
  'api.deezer.com',
  'api.tvmaze.com',
  'openlibrary.org',
  'zh.wikipedia.org',
  'api.bgm.tv',
]);

/** 校验公开 HTTPS URL，拦截回环/RFC1918/链路本地/CGNAT/IPv6私网 SSRF */
function isForbiddenPublicUrl(url: URL): boolean {
  if (url.protocol !== 'https:') return true;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  // IPv4 私网/回环/链路本地(169.254)/CGNAT(100.64-127)/0.0.0.0
  if (
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(
      host,
    )
  ) {
    return true;
  }
  // IPv6 回环/未指定/ULA(fc00::/7)/链路本地(fe80::/10)/IPv4 映射
  if (
    host === '::1' ||
    host === '::' ||
    /^(fc|fd|fe[89ab]|::ffff:)/i.test(host)
  ) {
    return true;
  }
  return false;
}

/** 逐跳校验重定向的公开 HTTPS 请求，防止 3xx 跳转至内网/非 HTTPS */
async function safeFetchPublicHttps(
  rawUrl: string,
  headers: Record<string, string>,
  timeoutMs = 8000,
  maxRedirects = 3,
): Promise<{ response: Response; finalUrl: string }> {
  let current = new URL(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (isForbiddenPublicUrl(current)) {
      throw new Error('FORBIDDEN_URL');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let resp: Response;
    try {
      resp = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers,
      });
    } finally {
      clearTimeout(timer);
    }
    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) return { response: resp, finalUrl: current.toString() };
      current = new URL(loc, current);
      continue;
    }
    return { response: resp, finalUrl: current.toString() };
  }
  throw new Error('TOO_MANY_REDIRECTS');
}

/** 仅用于本地浏览器预览绕过 CORS 的受限代理（严格白名单 + 仅 HTTPS + 禁重定向） */
function pluginDevProxy(): Plugin {
  return {
    name: 'arecord-plugin-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/plugin-proxy', async (req, res) => {
        try {
          const parsedReq = new URL(req.url ?? '', 'http://localhost');
          const target = parsedReq.searchParams.get('url');
          const acceptLang = parsedReq.searchParams.get('lang') ?? 'zh-CN,zh;q=0.9';
          const acceptHeader = parsedReq.searchParams.get('accept') ?? 'application/json';
          if (!target) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'missing url' }));
            return;
          }
          const targetUrl = new URL(target);
          if (
            isForbiddenPublicUrl(targetUrl) ||
            !DEV_PROXY_ALLOWLIST.has(targetUrl.hostname.toLowerCase())
          ) {
            res.statusCode = 403;
            res.end(JSON.stringify({ error: `host ${targetUrl.hostname} not in allowlist` }));
            return;
          }

          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 9000);
          const upstream = await fetch(targetUrl.toString(), {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
            headers: {
              'User-Agent': 'ARecord/0.1 (Local-First Personal Media Journal)',
              Accept: acceptHeader,
              'Accept-Language': acceptLang,
            },
          });
          clearTimeout(timer);

          const text = await upstream.text();
          res.statusCode = upstream.status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(text);
        } catch (err) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'upstream fetch failed',
            }),
          );
        }
      });

      // 原页图片提取代理（仅 HTTPS + 逐跳校验 SSRF + 限制读取 200KB HTML）
      server.middlewares.use('/api/page-extract', async (req, res) => {
        try {
          const parsedReq = new URL(req.url ?? '', 'http://localhost');
          const target = parsedReq.searchParams.get('url');
          if (!target) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'missing url' }));
            return;
          }
          const { response: upstream, finalUrl } = await safeFetchPublicHttps(target, {
            'User-Agent': 'ARecord/0.1 (Local-First Personal Media Journal)',
            Accept: 'text/html,application/xhtml+xml',
          });

          const text = (await upstream.text()).slice(0, 200_000);
          res.statusCode = upstream.status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ finalUrl, html: text }));
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'page fetch failed';
          res.statusCode = msg === 'FORBIDDEN_URL' ? 403 : 502;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: msg }));
        }
      });

      // 受限封面图片代理（解决 MangaDex 等图床浏览器热链 403/ORB 拦截；仅 HTTPS + 逐跳 SSRF 校验 + 仅 image/* + <= 5MB）
      server.middlewares.use('/api/image-proxy', async (req, res) => {
        try {
          const parsedReq = new URL(req.url ?? '', 'http://localhost');
          const target = parsedReq.searchParams.get('url');
          if (!target) {
            res.statusCode = 400;
            res.end('missing url');
            return;
          }
          const { response: upstream } = await safeFetchPublicHttps(target, {
            'User-Agent': 'ARecord/0.1 (Local-First Personal Media Journal)',
            Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          });

          if (!upstream.ok) {
            res.statusCode = upstream.status;
            res.end('upstream error');
            return;
          }
          const contentType = upstream.headers.get('content-type') || '';
          if (!contentType.toLowerCase().startsWith('image/')) {
            res.statusCode = 415;
            res.end('non-image response');
            return;
          }
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.byteLength > 5 * 1024 * 1024) {
            res.statusCode = 413;
            res.end('image too large');
            return;
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', contentType);
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.end(buf);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'image fetch failed';
          res.statusCode = msg === 'FORBIDDEN_URL' ? 403 : 502;
          res.end(msg);
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pluginDevProxy()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
});
