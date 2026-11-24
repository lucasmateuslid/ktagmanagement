import * as React from 'react';
import { ShieldAlert } from 'lucide-react';
import { Modal } from '../ui/modal';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';

interface TagReviewDialogProps {
  open: boolean;
  vehicles: Array<{ id: string; plate?: string; model?: string }>;
  /** Depois de 3 adiamentos o "Lembrar depois" some e a revisão passa a ser obrigatória. */
  canPostpone: boolean;
  onResolve: () => void;
  onPostpone: () => void;
}

/** Revisão obrigatória de veículos sem K-TAG. Bloqueante: sem X, sem fechar ao clicar fora. */
export function TagReviewDialog({ open, vehicles, canPostpone, onResolve, onPostpone }: TagReviewDialogProps) {
  const resolveRef = React.useRef<HTMLButtonElement>(null);
  return (
    <Modal
      open={open}
      onOpenChange={() => { /* bloqueante: só fecha pelas ações */ }}
      title={
        <span className="flex items-center gap-2">
          <ShieldAlert size={20} aria-hidden className="text-danger" /> Revisão necessária
        </span>
      }
      description={`Você tem ${vehicles.length} veículo(s) cadastrado(s) sem K-TAG vinculado.`}
      size="md"
      layer="confirm"
      alert
      hideCloseButton
      disableOverlayClose
      initialFocusRef={resolveRef}
    >
      <ul className="custom-scrollbar max-h-[40vh] space-y-2 overflow-y-auto">
        {vehicles.map((v) => (
          <li key={v.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2">
            <div className="min-w-0">
              <p className="font-mono text-sm font-semibold text-fg-1">{v.plate}</p>
              <p className="truncate text-caption text-fg-2">{v.model}</p>
            </div>
            <Badge tone="red">Pendente</Badge>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-col gap-2">
        <Button ref={resolveRef} variant="danger" size="lg" onClick={onResolve}>Resolver agora</Button>
        {canPostpone && <Button variant="ghost" onClick={onPostpone}>Lembrar depois</Button>}
      </div>
    </Modal>
  );
}
