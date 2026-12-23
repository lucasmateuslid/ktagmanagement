import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { getChartPalette, getChartTheme, getTooltipItemStyle, getTooltipStyle } from '../../../lib/chartTheme';
import { SETTINGS_SAVED_EVENT } from '../../../services/storage';

export interface ChartColors {
  theme: ReturnType<typeof getChartTheme>;
  palette: string[];
  tooltip: CSSProperties;
  tooltipItem: CSSProperties;
}

/** Quanto esperar após salvar as configurações: o `WhitelabelStyles` relê o tema de forma assíncrona. */
const WHITELABEL_SETTLE_MS = 400;

/**
 * Cores dos gráficos lidas dos tokens do tema na hora de desenhar, e relidas quando o tema muda.
 *
 * O sinal de troca de tema é a classe `dark` (ou `data-theme`) em `<html>`: o `ThemeProvider` a altera num
 * efeito do pai, que roda depois dos efeitos dos filhos, então depender de `useTheme()` leria as cores antigas.
 * Observar o atributo garante a releitura depois da mudança. O whitelabel do tenant muda `--theme-primary`
 * ao salvar as configurações (`SETTINGS_SAVED_EVENT`).
 */
export function useChartColors(): ChartColors {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion(value => value + 1);
    const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(bump);
    observer?.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    observer?.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    let settle: ReturnType<typeof setTimeout> | undefined;
    const onSettingsSaved = () => {
      bump();
      if (settle) clearTimeout(settle);
      settle = setTimeout(bump, WHITELABEL_SETTLE_MS);
    };
    window.addEventListener(SETTINGS_SAVED_EVENT, onSettingsSaved);
    return () => {
      observer?.disconnect();
      if (settle) clearTimeout(settle);
      window.removeEventListener(SETTINGS_SAVED_EVENT, onSettingsSaved);
    };
  }, []);

  // `version` é a dependência de propósito: as leituras abaixo dependem do DOM, não de props.
  return useMemo(() => ({
    theme: getChartTheme(),
    palette: getChartPalette(),
    tooltip: getTooltipStyle(),
    tooltipItem: getTooltipItemStyle(),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [version]);
}
