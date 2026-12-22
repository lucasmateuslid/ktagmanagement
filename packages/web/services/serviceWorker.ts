/**
 * Registra o service worker do app (casca offline + push) assim que a página carrega.
 * Só em produção e em contexto seguro: em desenvolvimento um SW com cache atrapalha o HMR,
 * e nos emuladores locais não há nada a instalar.
 */
export function shouldRegisterServiceWorker(env: { prod: boolean; emulators: boolean; secure: boolean; supported: boolean }): boolean {
  return env.prod && !env.emulators && env.secure && env.supported;
}

export function registerAppServiceWorker(): void {
  if (typeof window === 'undefined') return;
  const allowed = shouldRegisterServiceWorker({
    prod: import.meta.env.PROD,
    emulators: import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true',
    secure: window.isSecureContext,
    supported: 'serviceWorker' in navigator,
  });
  if (!allowed) return;
  // Depois do load, para o registro não competir com o primeiro carregamento.
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(error => {
      console.warn('Service worker não registrado:', error);
    });
  });
}
