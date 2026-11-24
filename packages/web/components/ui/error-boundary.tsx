import * as React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './button';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Quando muda (ex.: a rota), o erro é descartado e a tela tenta renderizar de novo. */
  resetKey?: string | number;
  /** Chamado com o erro capturado (telemetria/log). */
  onError?: (error: Error) => void;
}

interface ErrorBoundaryState { error: Error | null }

/**
 * Barreira de erro de renderização: um erro numa tela não pode derrubar o app inteiro
 * (tela em branco). Mostra uma mensagem clara com ação de repetir.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Erro de renderização', error, info.componentStack);
    this.props.onError?.(error);
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/10 text-danger">
          <AlertTriangle size={22} aria-hidden />
        </span>
        <h2 className="mt-4 font-display text-xl font-semibold tracking-tight text-fg-1">Não foi possível abrir esta tela</h2>
        <p className="mt-2 text-sm text-fg-2">Algo deu errado ao carregar. Você pode tentar de novo; se o problema continuar, avise o suporte.</p>
        <div className="mt-6 flex gap-2">
          <Button onClick={() => this.setState({ error: null })}>Tentar novamente</Button>
          <Button variant="outline" onClick={() => window.location.reload()}>Recarregar a página</Button>
        </div>
      </div>
    );
  }
}
