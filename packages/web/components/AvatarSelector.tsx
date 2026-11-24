import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { Modal } from './ui/modal';
import { Button } from './ui/button';
import { cn } from '../lib/utils';

// Estilo "notionists" para todos os avatares
const AVATARS = Array.from({ length: 48 }).map((_, i) =>
  `https://api.dicebear.com/7.x/notionists/svg?seed=Avatar${i}&backgroundColor=transparent`);

interface AvatarSelectorProps {
  currentAvatar?: string;
  onSelect: (url: string) => void;
  onClose: () => void;
}

export const AvatarSelector = ({ currentAvatar, onSelect, onClose }: AvatarSelectorProps) => {
  const [selectedAvatar, setSelectedAvatar] = useState<string | undefined>(currentAvatar);

  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Escolha seu avatar"
      description="Personalize sua foto de perfil"
      size="xl"
    >
      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="flex shrink-0 flex-row items-center gap-4 sm:w-1/3 sm:flex-col sm:justify-center">
          <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border border-line bg-surface-2 sm:h-40 sm:w-40">
            {selectedAvatar ? (
              <img src={selectedAvatar} alt="Prévia do avatar" className="h-full w-full object-cover p-2" />
            ) : (
              <span className="px-2 text-center text-caption text-fg-2">Nenhum selecionado</span>
            )}
          </div>
          <p className="text-sm font-medium text-fg-2">Assim você será visto</p>
        </div>

        <div className="custom-scrollbar max-h-[50vh] flex-1 overflow-y-auto p-1">
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5 sm:gap-3">
            {AVATARS.map((url, idx) => {
              const isSelected = selectedAvatar === url;
              return (
                <li key={url}>
                  <button
                    type="button"
                    onClick={() => setSelectedAvatar(url)}
                    aria-label={`Avatar ${idx + 1}`}
                    aria-pressed={isSelected}
                    className={cn(
                      'relative aspect-square w-full overflow-hidden rounded-xl border bg-surface-2 transition-colors duration-quick',
                      isSelected ? 'border-accent ring-2 ring-primary-500/30' : 'border-line hover:border-line-strong',
                    )}
                  >
                    <img src={url} alt="" className="h-full w-full object-cover p-1.5" />
                    {isSelected && (
                      <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-fg-on-accent">
                        <Check size={12} aria-hidden />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <Modal.Footer>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button
          disabled={!selectedAvatar || selectedAvatar === currentAvatar}
          onClick={() => selectedAvatar && onSelect(selectedAvatar)}
        >
          Salvar avatar
        </Button>
      </Modal.Footer>
    </Modal>
  );
};
