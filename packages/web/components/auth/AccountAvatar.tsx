import * as React from 'react';
import { cn } from '../../lib/utils';

interface AccountAvatarProps {
  initial: string;
  avatarUrl?: string;
  size?: 'md' | 'lg';
  className?: string;
}

/** Avatar do usuário; se a imagem faltar ou falhar, mostra a inicial. */
export function AccountAvatar({ initial, avatarUrl, size = 'md', className }: AccountAvatarProps) {
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);
  const showImage = Boolean(avatarUrl) && failedUrl !== avatarUrl;
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-accent-soft font-semibold text-fg-1',
        size === 'lg' ? 'h-11 w-11 text-base' : 'h-9 w-9 text-sm',
        className,
      )}
    >
      {showImage ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" onError={() => setFailedUrl(avatarUrl ?? null)} /> : initial}
    </span>
  );
}
