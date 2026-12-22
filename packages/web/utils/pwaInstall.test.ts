import { describe, expect, it } from 'vitest';
import { INSTALL_DISMISS_DAYS, detectPlatform, isIosSafari, resolveInstallOffer, wasRecentlyDismissed } from './pwaInstall';

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1';
const IPHONE_INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0 Safari/604.1';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

describe('plataforma', () => {
  it('reconhece iOS, iPad que se apresenta como Mac, Android e desktop', () => {
    expect(detectPlatform(IPHONE_SAFARI)).toBe('ios');
    expect(detectPlatform(IPAD_AS_MAC, 5)).toBe('ios');
    expect(detectPlatform(IPAD_AS_MAC, 0)).toBe('other');
    expect(detectPlatform(ANDROID_CHROME)).toBe('android');
  });
  it('só o Safari do iOS instala; Chrome e navegador do Instagram não', () => {
    expect(isIosSafari(IPHONE_SAFARI)).toBe(true);
    expect(isIosSafari(IPHONE_CHROME)).toBe(false);
    expect(isIosSafari(IPHONE_INSTAGRAM)).toBe(false);
  });
});

describe('convite de instalação', () => {
  const base = { standalone: false, dismissed: false, platform: 'android' as const, iosSafari: false, hasPrompt: false };
  it('Android oferece o botão só quando o navegador liberou o prompt', () => {
    expect(resolveInstallOffer(base)).toBeNull();
    expect(resolveInstallOffer({ ...base, hasPrompt: true })).toEqual({ kind: 'prompt' });
  });
  it('iOS no Safari recebe a instrução; em outro navegador não', () => {
    expect(resolveInstallOffer({ ...base, platform: 'ios', iosSafari: true })).toEqual({ kind: 'ios' });
    expect(resolveInstallOffer({ ...base, platform: 'ios', iosSafari: false })).toBeNull();
  });
  it('não aparece dentro do app instalado nem depois de dispensado', () => {
    expect(resolveInstallOffer({ ...base, hasPrompt: true, standalone: true })).toBeNull();
    expect(resolveInstallOffer({ ...base, hasPrompt: true, dismissed: true })).toBeNull();
  });
  it('dispensar vale por 14 dias', () => {
    const now = Date.UTC(2026, 11, 22);
    expect(wasRecentlyDismissed(String(now - 86_400_000), now)).toBe(true);
    expect(wasRecentlyDismissed(String(now - (INSTALL_DISMISS_DAYS + 1) * 86_400_000), now)).toBe(false);
    expect(wasRecentlyDismissed(null, now)).toBe(false);
    expect(wasRecentlyDismissed('lixo', now)).toBe(false);
  });
});
