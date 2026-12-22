import * as React from 'react';
import { PlusSquare, Share } from 'lucide-react';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';

/** Convite para instalar o Monitora 360 na tela inicial (cliente no celular). */
export function InstallAppBanner() {
  const { offer, install, dismiss } = useInstallPrompt();
  if (!offer) return null;

  return (
    <div className="shrink-0 px-3 pt-3">
      {offer.kind === 'prompt' ? (
        <Alert
          tone="info"
          title="Instale o app Monitora 360"
          onDismiss={dismiss}
          action={<Button size="sm" onClick={() => void install()}>Instalar</Button>}
        >
          Abra direto da tela inicial, em tela cheia, como um aplicativo.
        </Alert>
      ) : (
        <Alert tone="info" title="Instale o app Monitora 360" onDismiss={dismiss}>
          No Safari, toque em <Share size={14} className="inline align-text-bottom" aria-label="Compartilhar" /> Compartilhar e depois em{' '}
          <PlusSquare size={14} className="inline align-text-bottom" aria-hidden /> <strong>Adicionar à Tela de Início</strong>.
        </Alert>
      )}
    </div>
  );
}
