import * as React from 'react';
import { cn } from '../../lib/utils';
import { brandInitials } from '../../utils/loginIdentifier';

interface BrandMarkProps {
  name: string;
  logoUrl?: string;
  size?: 'md' | 'lg';
  className?: string;
}

/** Logo da empresa; sem imagem (ou se ela falhar) mostra as iniciais num bloco neutro. */
export function BrandMark({ name, logoUrl, size = 'lg', className }: BrandMarkProps) {
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);
  const showImage = Boolean(logoUrl) && failedUrl !== logoUrl;
  const box = size === 'lg' ? 'h-14 w-14 rounded-2xl' : 'h-10 w-10 rounded-xl';

  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center overflow-hidden border border-line bg-surface-2', box, className)}>
      {showImage ? (
        <img src={logoUrl} alt={`Logo de ${name}`} className="h-full w-full object-contain p-1.5" onError={() => setFailedUrl(logoUrl ?? null)} />
      ) : (
        <span aria-hidden className="font-display text-lg font-semibold text-fg-2">{brandInitials(name)}</span>
      )}
    </span>
  );
}
