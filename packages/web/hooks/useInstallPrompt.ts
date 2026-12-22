import { useCallback, useEffect, useState } from 'react';
import {
  INSTALL_DISMISS_KEY, detectPlatform, isIosSafari, resolveInstallOffer, wasRecentlyDismissed, type InstallOffer,
} from '../utils/pwaInstall';

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const readDismissed = () => {
  try { return wasRecentlyDismissed(localStorage.getItem(INSTALL_DISMISS_KEY)); } catch { return false; }
};

/** Convite de instalação: botão nativo no Android/Chrome e instrução no Safari do iOS. */
export function useInstallPrompt() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(readDismissed);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => { event.preventDefault(); setPromptEvent(event as BeforeInstallPromptEvent); };
    const onInstalled = () => { setInstalled(true); setPromptEvent(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);

  const dismiss = useCallback(() => {
    try { localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now())); } catch { /* sem armazenamento: só some nesta sessão */ }
    setDismissed(true);
  }, []);

  const install = useCallback(async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice.catch(() => null);
    setPromptEvent(null);
    if (choice?.outcome === 'dismissed') dismiss();
  }, [promptEvent, dismiss]);

  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const offer: InstallOffer = typeof window === 'undefined' || installed ? null : resolveInstallOffer({
    standalone: isStandalone(),
    dismissed,
    platform: detectPlatform(ua, navigator.maxTouchPoints),
    iosSafari: isIosSafari(ua),
    hasPrompt: promptEvent !== null,
  });

  return { offer, install, dismiss };
}
