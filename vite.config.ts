import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const NO_WS_VITE_CLIENT_SHIM = `
const sheetsMap = new Map();
if ('document' in globalThis) {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
const cspNonce = 'document' in globalThis
  ? document.querySelector('meta[property=csp-nonce]')?.getAttribute('nonce') ?? undefined
  : undefined;
let lastInsertedStyle;

function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (cspNonce) {
      style.setAttribute('nonce', cspNonce);
    }
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => {
        lastInsertedStyle = undefined;
      }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}

const noop = () => {};
function createHotContext() {
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}

function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') {
    return url;
  }
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}

class ErrorOverlay {}

export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`;

type MiddlewareFn = (
  req: { url?: string },
  res: { setHeader(name: string, value: string): void; end(body: string): void },
  next: () => void,
) => void;

/**
 * Replaces Vite's default /@vite/client in dev mode with a zero-WebSocket shim
 * so mobile browsers never open HMR sockets or trigger location.reload() on tab switch.
 */
function disableHmrAutoReloadPlugin(): Plugin {
  return {
    name: 'craftlab-disable-hmr-auto-reload',
    configureServer(server) {
      const register = server.middlewares.use as unknown as (fn: MiddlewareFn) => void;
      register.call(server.middlewares, (req, res, next) => {
        if (req.url === '/@vite/client' || req.url?.startsWith('/@vite/client?')) {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(NO_WS_VITE_CLIENT_SHIM);
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [disableHmrAutoReloadPlugin(), react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 3333,
    strictPort: true,
    hmr: false,
    ws: false,
    watch: {
      ignored: ['**/test-results/**', '**/playwright-report/**', '**/e2e/**', '**/dist/**', '**/graphify-out/**', '**/.git/**'],
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 3333,
    strictPort: true,
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('/node_modules/three/') ||
            id.includes('/node_modules/@react-three/')
          ) {
            return 'three';
          }
          if (id.includes('/node_modules/recharts/')) {
            return 'charts';
          }
          if (id.includes('/node_modules/mathjs/')) {
            return 'math';
          }
        },
      },
    },
  },
});
