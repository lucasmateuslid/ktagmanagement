/** Ajudantes puros do convite para instalar o app (testáveis sem navegador). */

export const INSTALL_DISMISS_KEY = 'ktag_pwa_install_dismissed_at';
/** Depois de dispensar, só volta a oferecer em 14 dias. */
export const INSTALL_DISMISS_DAYS = 14;

export type InstallPlatform = 'ios' | 'android' | 'other';

export function detectPlatform(userAgent: string, maxTouchPoints = 0): InstallPlatform {
  // iPadOS 13+ se apresenta como Mac; o toque múltiplo o denuncia.
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(userAgent)) return 'android';
  return 'other';
}

/** No iOS só o Safari instala; navegadores embutidos e outros apps de iOS não mostram "Adicionar à Tela de Início". */
export function isIosSafari(userAgent: string): boolean {
  return /Safari/i.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA|FBAN|FBAV|Instagram|Line\//i.test(userAgent);
}

export function wasRecentlyDismissed(rawValue: string | null, now = Date.now()): boolean {
  const at = Number(rawValue);
  return Number.isFinite(at) && at > 0 && now - at < INSTALL_DISMISS_DAYS * 86_400_000;
}

export type InstallOffer = { kind: 'prompt' } | { kind: 'ios' } | null;

export function resolveInstallOffer(input: {
  standalone: boolean;
  dismissed: boolean;
  platform: InstallPlatform;
  iosSafari: boolean;
  hasPrompt: boolean;
}): InstallOffer {
  if (input.standalone || input.dismissed) return null;
  if (input.hasPrompt) return { kind: 'prompt' };
  if (input.platform === 'ios' && input.iosSafari) return { kind: 'ios' };
  return null;
}
