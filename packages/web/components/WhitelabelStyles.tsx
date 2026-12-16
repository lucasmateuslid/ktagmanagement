import React, { useEffect, useState } from 'react';
import { SETTINGS_SAVED_EVENT, storage } from '../services/storage';
import { brandTokens, normalizeHex } from '../utils/whitelabel';
import type { PublicSettings } from '../services/storage';

// Defesa em profundidade contra CSS injection: só passa #RGB, #RRGGBB ou #RRGGBBAA; qualquer outra
// forma vira undefined e cai no padrão. A normalização e as cores derivadas (texto legível,
// hover, cor de texto por tema) ficam em utils/whitelabel.
const safeHex = normalizeHex;

export const WhitelabelStyles: React.FC = () => {
    const [settings, setSettings] = useState<PublicSettings | null>(null);

    useEffect(() => {
        // public_settings é legível sem auth — Login e telas pré-login pintam o tema. Relê quando
        // as configurações são salvas (saveSettings atualiza o espelho e dispara o evento).
        const load = () => { storage.getPublicSettings().then(setSettings).catch(() => {}); };
        load();
        window.addEventListener(SETTINGS_SAVED_EVENT, load);
        return () => window.removeEventListener(SETTINGS_SAVED_EVENT, load);
    }, []);

    if (!settings || !settings.themeColors) return null;

    // Cada valor passa por safeHex — qualquer coisa fora de #hex vira undefined
    // e o template literal aborta a regra correspondente, mantendo o <style>
    // bem-formado.
    const primaryColor    = safeHex(settings.themeColors.primaryColor);
    const buttonTextColor = safeHex(settings.themeColors.buttonTextColor);
    const titleColorLight = safeHex(settings.themeColors.titleColorLight);
    const titleColorDark  = safeHex(settings.themeColors.titleColorDark);
    const cardBgLight     = safeHex(settings.themeColors.cardBgLight);
    const cardBgDark      = safeHex(settings.themeColors.cardBgDark);
    const pageBgLight     = safeHex(settings.themeColors.pageBgLight);
    const pageBgDark      = safeHex(settings.themeColors.pageBgDark);

    const chartColorsSafe = (settings.themeColors.chartColors || '')
      .split(',')
      .map(c => safeHex(c.trim()))
      .filter((c): c is string => !!c);

    const brand = brandTokens({ primary: primaryColor, buttonText: buttonTextColor, cardLight: cardBgLight, cardDark: cardBgDark });
    const primaryHover = primaryColor ? brand.hover : undefined;

    return (
        <style>{`
            :root {
                ${primaryColor ? `--theme-primary: ${primaryColor};` : '--theme-primary: #f59e0b;'}
                ${primaryHover ? `--theme-primary-hover: ${primaryHover};` : ''}
                --theme-button-text: ${brand.onAccent};
                ${titleColorLight ? `--theme-title-light: ${titleColorLight};` : '--theme-title-light: #18181b;'}
                ${titleColorDark ? `--theme-title-dark: ${titleColorDark};` : '--theme-title-dark: #ffffff;'}
                ${cardBgLight ? `--theme-card-light: ${cardBgLight};` : '--theme-card-light: #ffffff;'}
                ${cardBgDark ? `--theme-card-dark: ${cardBgDark};` : '--theme-card-dark: #18181b;'}
                ${chartColorsSafe.map((c, i) => `--theme-chart-${i}: ${c};`).join('\n')}
            }

            /* Tokens semânticos (usados pelos primitivos de components/ui) seguem o whitelabel. */
            :root { --fg-on-accent: ${brand.onAccent}; }
            html:not(.dark) { --accent-text: ${brand.textLight}; }
            html.dark { --accent-text: ${brand.textDark}; }
            ${pageBgLight ? `html:not(.dark) { --bg-app: ${pageBgLight}; }` : ''}
            ${cardBgLight ? `html:not(.dark) { --bg-surface: ${cardBgLight}; --bg-elevated: ${cardBgLight}; }` : ''}
            ${pageBgDark ? `html.dark { --bg-app: ${pageBgDark}; }` : ''}
            ${cardBgDark ? `html.dark { --bg-surface: ${cardBgDark}; --bg-elevated: ${cardBgDark}; }` : ''}

            ${primaryColor ? `
                /* Background utilities */
                .bg-primary-400, .bg-primary-500, .bg-primary-600, .bg-primary-700,
                .bg-indigo-500, .bg-indigo-600,
                .bg-blue-500, .bg-blue-600,
                .bg-amber-500, .bg-amber-600 { background-color: ${primaryColor} !important; }

                /* Hover variants */
                .hover\\:bg-primary-400:hover, .hover\\:bg-primary-500:hover, .hover\\:bg-primary-600:hover,
                .hover\\:bg-indigo-600:hover, .hover\\:bg-blue-600:hover { background-color: ${primaryHover} !important; }

                /* Text utilities */
                .text-primary-400, .text-primary-500, .text-primary-600,
                .text-indigo-500, .text-blue-500 { color: ${primaryColor} !important; }
                .hover\\:text-primary-400:hover, .hover\\:text-primary-500:hover, .hover\\:text-primary-600:hover { color: ${primaryColor} !important; }

                /* Border / ring */
                .border-primary-500, .border-indigo-500, .border-blue-500 { border-color: ${primaryColor} !important; }
                .ring-primary-500, .ring-indigo-500, .ring-blue-500 { --tw-ring-color: ${primaryColor} !important; }
                .focus\\:border-primary-500:focus, .focus\\:border-indigo-500:focus, .focus\\:border-blue-500:focus { border-color: ${primaryColor} !important; }

                /* Translucent backgrounds (with /10, /20 etc) — Tailwind compõe estes em runtime,
                   então pintamos manualmente os mais comuns. */
                .bg-primary-500\\/10, .bg-indigo-500\\/10 { background-color: ${primaryColor}1a !important; }
                .bg-primary-500\\/20, .bg-indigo-500\\/20 { background-color: ${primaryColor}33 !important; }
            ` : ''}

            ${primaryColor ? `
                button.bg-primary-400, button.bg-primary-500, button.bg-primary-600,
                button.bg-indigo-500, button.bg-blue-500 { color: ${brand.onAccent} !important; }
            ` : ''}

            ${titleColorLight ? `
                html:not(.dark) h1, html:not(.dark) h2, html:not(.dark) h3, html:not(.dark) .font-display { color: ${titleColorLight} !important; }
            ` : ''}

            ${titleColorDark ? `
                html.dark h1, html.dark h2, html.dark h3, html.dark .font-display { color: ${titleColorDark} !important; }
            ` : ''}

            ${pageBgLight ? `
                html:not(.dark) body, html:not(.dark) #root, html:not(.dark) .bg-zinc-50, html:not(.dark) .bg-zinc-100, html:not(.dark) .bg-gray-50 { background-color: ${pageBgLight} !important; }
            ` : ''}

            ${pageBgDark ? `
                html.dark body, html.dark #root, html.dark .bg-black, html.dark .bg-zinc-950 { background-color: ${pageBgDark} !important; }
            ` : ''}

            ${cardBgLight ? `
                html:not(.dark) .bg-white { background-color: ${cardBgLight} !important; }
            ` : ''}

            ${cardBgDark ? `
                html.dark .bg-zinc-900 { background-color: ${cardBgDark} !important; }
            ` : ''}
        `}</style>
    );
};
