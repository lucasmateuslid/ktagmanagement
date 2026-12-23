import * as React from 'react';
import { Check, Copy, KeyRound, Share2 } from 'lucide-react';
import { Button, IconButton, Modal } from '../../../components/ui';
import { securityService } from '../../../services/security';

export interface CredentialsDialogProps {
  /** Credenciais recém-geradas. `null` fecha o diálogo. Ficam só na memória de quem abre. */
  credentials: { email: string; password: string } | null;
  onClose: () => void;
}

type CopyTarget = 'email' | 'password';

/**
 * Mostra login e senha temporária uma única vez. Não grava nada em log, armazenamento ou URL da aplicação.
 * O envio por WhatsApp só acontece por clique e abre o wa.me numa nova aba.
 */
export function CredentialsDialog({ credentials, onClose }: CredentialsDialogProps) {
  const [copied, setCopied] = React.useState<CopyTarget | null>(null);
  const [copyFailed, setCopyFailed] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout>>();

  React.useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async (target: CopyTarget, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyFailed(false);
      setCopied(target);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
      setCopyFailed(true);
    }
  };

  const shareOnWhatsApp = () => {
    if (!credentials) return;
    window.open(securityService.generateShareLink('Colaborador', credentials.email, credentials.password), '_blank', 'noopener,noreferrer');
  };

  const row = (target: CopyTarget, label: string, value: string, mono: boolean) => (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-label-xs font-black uppercase text-fg-2">{label}</p>
        <p className={`mt-1 break-all text-fg-1 ${mono ? 'select-all font-mono text-xl font-bold tracking-wider' : 'text-sm font-medium'}`}>{value}</p>
      </div>
      <IconButton
        variant="outline"
        aria-label={copied === target ? `${label} copiado` : `Copiar ${label.toLowerCase()}`}
        icon={copied === target ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        onClick={() => void copy(target, value)}
      />
    </div>
  );

  return (
    <Modal
      open={credentials !== null}
      onOpenChange={next => { if (!next) onClose(); }}
      size="md"
      disableOverlayClose
      title={<span className="flex items-center gap-2"><KeyRound size={18} aria-hidden className="text-accent" /> Credenciais geradas</span>}
      description="Copie ou envie os dados abaixo agora. Por segurança, a senha não será exibida de novo."
    >
      {credentials && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface-2 p-4">
            {row('email', 'Login (e-mail)', credentials.email, false)}
            <div className="h-px bg-line" aria-hidden />
            {row('password', 'Senha temporária', credentials.password, true)}
          </div>
          {copyFailed && <p role="alert" className="text-caption text-danger">Não foi possível copiar. Selecione o texto e copie manualmente.</p>}
          <p className="text-caption text-fg-2">A pessoa deve trocar a senha no primeiro acesso.</p>
        </div>
      )}
      <Modal.Footer>
        <Button variant="outline" onClick={shareOnWhatsApp}>
          <Share2 size={16} aria-hidden /> Enviar por WhatsApp
        </Button>
        <Button onClick={onClose}>Já copiei, fechar</Button>
      </Modal.Footer>
    </Modal>
  );
}
