import * as React from 'react';
import { cn } from '../../lib/utils';

export type TableColumn<T> = {
  key: string;
  header: React.ReactNode;
  /** Função para renderizar o valor. Se ausente, usa row[key]. */
  render?: (row: T, index: number) => React.ReactNode;
  /** Esconde a coluna abaixo de um breakpoint na visualização desktop. */
  hideBelow?: 'sm' | 'md' | 'lg' | 'xl';
  /** Largura aproximada (ex.: "180px"). */
  width?: string;
  /** Label curto exibido na visualização card (mobile). Default usa `header`. */
  mobileLabel?: React.ReactNode;
  /** Se true, na visualização card ocupa linha inteira (não fica lado a lado). */
  mobileFullRow?: boolean;
  /** Alinhamento do cell. */
  align?: 'left' | 'center' | 'right';
};

interface ResponsiveTableProps<T> {
  data: T[];
  columns: TableColumn<T>[];
  /** Estratégia mobile: 'cards' (default), 'scroll' (horizontal scroll), 'hide' (esconde colunas hideBelow). */
  mobileVariant?: 'cards' | 'scroll' | 'hide';
  /** Identificador único para chave. Default index. */
  rowKey?: (row: T, index: number) => string | number;
  /** Click handler de linha. */
  onRowClick?: (row: T, index: number) => void;
  /** Renderiza ações específicas na visualização card. */
  mobileCardActions?: (row: T, index: number) => React.ReactNode;
  /** Renderiza um título destacado no card (geralmente a primeira coluna). */
  mobileCardTitle?: (row: T, index: number) => React.ReactNode;
  /** Mensagem quando vazio. */
  emptyMessage?: React.ReactNode;
  className?: string;
  compact?: boolean;
}

const hideClass = (b?: TableColumn<any>['hideBelow']) => {
  switch (b) {
    case 'sm': return 'hidden sm:table-cell';
    case 'md': return 'hidden md:table-cell';
    case 'lg': return 'hidden lg:table-cell';
    case 'xl': return 'hidden xl:table-cell';
    default: return '';
  }
};

const alignClass = (a?: TableColumn<any>['align']) => {
  switch (a) {
    case 'center': return 'text-center';
    case 'right': return 'text-right';
    default: return 'text-left';
  }
};

/**
 * Tabela responsiva.
 * - Desktop (md+): tabela tradicional com `<table>`.
 * - Mobile (<md): vira lista de cards por linha (variant=cards) ou faz scroll horizontal (variant=scroll).
 *
 * Tokens semânticos: bg-surface, border-line; cabeçalhos em caption fg-2 (sentence case).
 */
export function ResponsiveTable<T>({
  data,
  columns,
  mobileVariant = 'cards',
  rowKey,
  onRowClick,
  mobileCardActions,
  mobileCardTitle,
  emptyMessage = 'Nenhum registro encontrado',
  className,
  compact,
}: ResponsiveTableProps<T>) {
  const getKey = (row: T, i: number) => (rowKey ? rowKey(row, i) : i);
  const cellPad = compact ? 'px-3 py-2.5 md:px-4 md:py-3' : 'px-3 py-3.5 md:px-6 md:py-4';

  const desktop = (
    <div className={cn(
      'rounded-2xl border border-line bg-surface overflow-hidden',
      mobileVariant === 'cards' ? 'hidden md:block' : 'block',
    )}>
      <div className={cn(mobileVariant === 'scroll' && 'overflow-x-auto')}>
        <table className="w-full min-w-full">
          <thead className="bg-surface-2 border-b border-line">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={col.width ? { width: col.width } : undefined}
                  className={cn(
                    'text-left text-caption font-medium text-fg-2',
                    cellPad,
                    alignClass(col.align),
                    hideClass(col.hideBelow),
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-6 py-12 text-center text-sm text-fg-2">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              data.map((row, i) => (
                <tr
                  key={getKey(row, i)}
                  onClick={() => onRowClick?.(row, i)}
                  tabIndex={onRowClick ? 0 : undefined}
                  onKeyDown={onRowClick ? (e) => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onRowClick(row, i); }
                  } : undefined}
                  className={cn(
                    'transition-colors duration-quick',
                    onRowClick && 'cursor-pointer hover:bg-surface-2',
                  )}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={cn(
                        'text-sm text-fg-1',
                        cellPad,
                        alignClass(col.align),
                        hideClass(col.hideBelow),
                      )}
                    >
                      {col.render ? col.render(row, i) : String((row as any)[col.key] ?? '')}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  if (mobileVariant !== 'cards') {
    return <div className={className}>{desktop}</div>;
  }

  return (
    <div className={className}>
      {desktop}
      <div className="md:hidden space-y-3">
        {data.length === 0 ? (
          <div className="rounded-2xl border border-line bg-surface px-5 py-10 text-center text-sm text-fg-2">
            {emptyMessage}
          </div>
        ) : (
          data.map((row, i) => (
            <div
              key={getKey(row, i)}
              onClick={() => onRowClick?.(row, i)}
              // Com ações no card, elas são o ponto de interação (o card inteiro não vira botão aninhado).
              role={onRowClick && !mobileCardActions ? 'button' : undefined}
              tabIndex={onRowClick && !mobileCardActions ? 0 : undefined}
              onKeyDown={onRowClick && !mobileCardActions ? (e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onRowClick(row, i); }
              } : undefined}
              className={cn(
                'rounded-2xl border border-line bg-surface p-4 shadow-sm',
                onRowClick && 'cursor-pointer active:scale-[0.99] transition-transform duration-quick',
              )}
            >
              {mobileCardTitle && (
                <div className="mb-3 pb-3 border-b border-line font-semibold text-sm text-fg-1">
                  {mobileCardTitle(row, i)}
                </div>
              )}
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-sm">
                {columns.map((col) => {
                  const value = col.render ? col.render(row, i) : String((row as any)[col.key] ?? '');
                  return (
                    <div
                      key={col.key}
                      className={cn('min-w-0', col.mobileFullRow && 'col-span-2')}
                    >
                      <dt className="text-caption text-fg-2 mb-0.5 truncate">
                        {col.mobileLabel ?? col.header}
                      </dt>
                      <dd className="text-sm font-medium text-fg-1 break-words">
                        {value}
                      </dd>
                    </div>
                  );
                })}
              </dl>
              {mobileCardActions && (
                <div className="mt-3 pt-3 border-t border-line flex flex-wrap gap-2">
                  {mobileCardActions(row, i)}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
