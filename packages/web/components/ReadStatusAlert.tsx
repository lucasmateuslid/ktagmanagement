import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button } from './ui';
import { useReadHealth, type ReadSource } from '../lib/readHealth';

const SOURCE_LABELS: Record<string, string> = {
  tags: 'tags',
  vehicles: 'veículos',
  clients: 'clientes',
  users: 'usuários',
  audit_logs: 'registros de auditoria',
  companies: 'empresas',
  categories: 'categorias',
  technicians: 'técnicos',
  schedules: 'agendamentos',
  trackers: 'rastreadores',
  sim_cards: 'chips',
  equipment_suppliers: 'fornecedores',
  equipment_purchases: 'compras de equipamentos',
  inventory_movements: 'movimentações de estoque',
  stolen_records: 'ocorrências de roubo',
  shipments: 'envios',
};

export function readSourceLabel(source: ReadSource): string {
  return SOURCE_LABELS[source] ?? source;
}

export interface ReadStatusAlertProps {
  sources: readonly ReadSource[];
  onRetry: () => unknown | Promise<unknown>;
  className?: string;
}

/** Aviso de leitura: nada quando tudo está ok; erro se alguma coleção falhou; atenção se só há cópia local. */
export function ReadStatusAlert({ sources, onRetry, className }: ReadStatusAlertProps) {
  const health = useReadHealth(sources);
  const [retrying, setRetrying] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const retry = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setRetrying(true);
    try {
      await onRetry();
    } catch {
      // A releitura registra a própria falha; o aviso continua na tela.
    } finally {
      running.current = false;
      if (mounted.current) setRetrying(false);
    }
  }, [onRetry]);

  if (health.ok) return null;
  const failed = health.failed.length > 0;
  const names = (failed ? health.failed : health.stale).map(readSourceLabel).join(', ');

  return (
    <Alert
      tone={failed ? 'danger' : 'warning'}
      title={failed ? 'Não foi possível carregar os dados' : 'Dados podem estar desatualizados'}
      className={className}
      action={(
        <Button size="sm" variant="outline" loading={retrying} onClick={retry}>
          Tentar novamente
        </Button>
      )}
    >
      {failed
        ? `Sem resposta para: ${names}. O que aparece aqui pode estar incompleto.`
        : `Mostrando a última cópia de: ${names}.`}
    </Alert>
  );
}
