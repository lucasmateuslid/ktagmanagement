import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { shouldRegisterServiceWorker } from './serviceWorker';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
const swSource = readFileSync(path.join(publicDir, 'sw.js'), 'utf8');

type Handler = (event: any) => void;

/** Executa o sw.js numa "self" falsa e devolve os handlers e os caches simulados. */
function loadServiceWorker() {
  const handlers: Record<string, Handler> = {};
  const stores = new Map<string, Map<string, Response>>();
  const openCache = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return {
      addAll: async (urls: string[]) => { for (const url of urls) store.set(new URL(url, 'https://app.test').href, new Response(`pre:${url}`)); },
      match: async (request: Request | string) => store.get(typeof request === 'string' ? new URL(request, 'https://app.test').href : request.url)?.clone(),
      put: async (request: Request, response: Response) => { store.set(request.url, response); },
    };
  };
  const cachesMock = {
    open: async (name: string) => openCache(name),
    match: async (request: string) => { for (const store of stores.values()) { const hit = store.get(new URL(request, 'https://app.test').href); if (hit) return hit.clone(); } return undefined; },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const self: any = {
    location: { origin: 'https://app.test' },
    addEventListener: (type: string, handler: Handler) => { handlers[type] = handler; },
    skipWaiting: vi.fn(async () => undefined),
    clients: { claim: vi.fn(async () => undefined) },
  };
  new Function('self', 'caches', 'clients', 'URL', 'Response', swSource)(self, cachesMock, self.clients, URL, Response);
  return { handlers, stores, self };
}

function dispatchFetch(handlers: Record<string, Handler>, url: string, init: { method?: string; mode?: string } = {}) {
  const respondWith = vi.fn();
  handlers.fetch({ request: { method: init.method || 'GET', url, mode: init.mode || 'cors' }, respondWith });
  return respondWith;
}

describe('sw.js: o que passa direto para a rede', () => {
  const { handlers } = loadServiceWorker();
  it.each([
    ['API autenticada', 'https://app.test/api/vehicles', {}],
    ['API de bloqueio', 'https://app.test/api/blocking/vehicles/1/commands', {}],
    ['WebSocket de posições', 'https://app.test/ws/tracking?tenant=x', {}],
    ['mapas de outro domínio', 'https://mt1.google.com/vt/lyrs=m&x=1&y=2&z=3', {}],
    ['fontes de outro domínio', 'https://fonts.googleapis.com/css2?family=Inter', {}],
    ['POST (ex.: comando)', 'https://app.test/assets/index-abc.js', { method: 'POST' }],
  ])('%s não é interceptado', (_label, url, init) => {
    expect(dispatchFetch(handlers, url, init)).not.toHaveBeenCalled();
  });
});

describe('sw.js: casca do app', () => {
  it('pré-guarda a página offline e ícones na instalação', async () => {
    const { handlers, stores } = loadServiceWorker();
    const waitUntil = vi.fn();
    handlers.install({ waitUntil });
    await waitUntil.mock.calls[0][0];
    const urls = [...(stores.get('monitora360-shell-v1')?.keys() || [])];
    expect(urls).toContain('https://app.test/offline.html');
  });

  it('navegação sem internet mostra a página offline, sem guardar o HTML do app', async () => {
    const { handlers, stores } = loadServiceWorker();
    const waitUntil = vi.fn();
    handlers.install({ waitUntil });
    await waitUntil.mock.calls[0][0];
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const respondWith = dispatchFetch(handlers, 'https://app.test/vehicles', { mode: 'navigate' });
    const response: Response = await respondWith.mock.calls[0][0];
    expect(await response.text()).toBe('pre:/offline.html');
    expect([...stores.values()].every(store => ![...store.keys()].includes('https://app.test/vehicles'))).toBe(true);
    vi.unstubAllGlobals();
  });

  it('navegação com internet usa a rede', async () => {
    const { handlers } = loadServiceWorker();
    const network = vi.fn(async () => new Response('<html>app</html>'));
    vi.stubGlobal('fetch', network);
    const respondWith = dispatchFetch(handlers, 'https://app.test/vehicles', { mode: 'navigate' });
    expect(await (await respondWith.mock.calls[0][0]).text()).toBe('<html>app</html>');
    expect(network).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('asset com hash vai para o cache e a segunda leitura não usa a rede', async () => {
    const { handlers } = loadServiceWorker();
    const asset = () => { const r = new Response('console.log(1)', { headers: { 'Content-Type': 'text/javascript' } }); Object.defineProperty(r, 'type', { value: 'basic' }); return r; };
    const network = vi.fn(async () => asset());
    vi.stubGlobal('fetch', network);
    const first = dispatchFetch(handlers, 'https://app.test/assets/index-abc.js');
    await first.mock.calls[0][0];
    const second = dispatchFetch(handlers, 'https://app.test/assets/index-abc.js');
    expect(await (await second.mock.calls[0][0]).text()).toBe('console.log(1)');
    expect(network).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('não guarda como asset o index.html que o servidor devolve para arquivo inexistente', async () => {
    const { handlers } = loadServiceWorker();
    const html = () => { const r = new Response('<html>spa</html>', { headers: { 'Content-Type': 'text/html' } }); Object.defineProperty(r, 'type', { value: 'basic' }); return r; };
    const network = vi.fn(async () => html());
    vi.stubGlobal('fetch', network);
    await dispatchFetch(handlers, 'https://app.test/assets/removido-123.js').mock.calls[0][0];
    await dispatchFetch(handlers, 'https://app.test/assets/removido-123.js').mock.calls[0][0];
    expect(network).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it('a ativação apaga caches antigos do app e preserva os de outras origens de dados', async () => {
    const { handlers, stores } = loadServiceWorker();
    stores.set('monitora360-shell-v0', new Map());
    stores.set('outro-cache', new Map());
    const waitUntil = vi.fn();
    handlers.activate({ waitUntil });
    await waitUntil.mock.calls[0][0];
    expect(stores.has('monitora360-shell-v0')).toBe(false);
    expect(stores.has('outro-cache')).toBe(true);
  });

  it('continua tratando push e clique em notificação', () => {
    const { handlers } = loadServiceWorker();
    expect(typeof handlers.push).toBe('function');
    expect(typeof handlers.notificationclick).toBe('function');
  });
});

describe('manifest e página offline', () => {
  const manifest = JSON.parse(readFileSync(path.join(publicDir, 'site.webmanifest'), 'utf8'));

  it('tem os campos de instalabilidade e os ícones existem', () => {
    expect(manifest).toMatchObject({ id: '/', scope: '/', display: 'standalone', lang: 'pt-BR' });
    expect(manifest.start_url.startsWith('/')).toBe(true);
    expect(manifest.icons.some((i: any) => i.sizes === '192x192')).toBe(true);
    expect(manifest.icons.some((i: any) => i.sizes === '512x512' && i.purpose === 'any')).toBe(true);
    expect(manifest.icons.some((i: any) => i.purpose === 'maskable')).toBe(true);
    for (const icon of [...manifest.icons, ...manifest.shortcuts.flatMap((s: any) => s.icons)]) {
      expect(existsSync(path.join(publicDir, icon.src)), icon.src).toBe(true);
    }
  });

  it('os atalhos ficam dentro do escopo', () => {
    expect(manifest.shortcuts.map((s: any) => s.url.split('?')[0])).toEqual(['/vehicles', '/map']);
  });

  it('a página offline existe e não depende de arquivos externos', () => {
    const html = readFileSync(path.join(publicDir, 'offline.html'), 'utf8');
    expect(html).not.toMatch(/(src|href)=["']https?:/);
    expect(html).toContain('Tentar de novo');
  });
});

describe('registro do service worker', () => {
  const ok = { prod: true, emulators: false, secure: true, supported: true };
  it('só registra em produção, em contexto seguro e fora dos emuladores', () => {
    expect(shouldRegisterServiceWorker(ok)).toBe(true);
    expect(shouldRegisterServiceWorker({ ...ok, prod: false })).toBe(false);
    expect(shouldRegisterServiceWorker({ ...ok, emulators: true })).toBe(false);
    expect(shouldRegisterServiceWorker({ ...ok, secure: false })).toBe(false);
    expect(shouldRegisterServiceWorker({ ...ok, supported: false })).toBe(false);
  });
});
