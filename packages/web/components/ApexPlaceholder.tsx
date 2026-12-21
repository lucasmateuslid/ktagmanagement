import * as React from 'react';
import { MonitoraLogo } from './ui/monitora-logo';

export const ApexPlaceholder: React.FC = () => {
  return (
    <div className="flex h-screen w-screen items-center justify-center bg-app p-6 text-fg-1">
      <div className="max-w-md space-y-8 text-center">
        <div className="flex justify-center">
          <MonitoraLogo variant="vertical" width={200} protect />
        </div>
        <div className="space-y-3">
          <h1 className="sr-only">Monitora 360</h1>
          <p className="text-sm text-fg-2">
            Plataforma de gestão e rastreamento de ativos veiculares.
          </p>
          <p className="pt-2 text-label-xs font-black uppercase text-fg-3">
            Em construção
          </p>
        </div>
        <div className="pt-4">
          <a
            href="mailto:contato@ktagfinder.app"
            className="inline-flex min-h-10 items-center border-b border-primary-500/30 text-sm text-accent transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30"
          >
            contato@ktagfinder.app
          </a>
        </div>
      </div>
    </div>
  );
};
