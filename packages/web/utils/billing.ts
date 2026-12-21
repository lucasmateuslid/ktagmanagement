import type { Invoice } from '../types';

export const fmtBRL = (cents?: number) =>
  ((cents ?? 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const isOpenInvoice = (invoice: Pick<Invoice, 'status'>) => invoice.status === 'PENDING' || invoice.status === 'OVERDUE';

/**
 * A fatura que o cliente deve pagar primeiro: a vencida mais antiga; sem vencidas, a pendente que vence antes.
 * (Pagar a mais antiga evita suspensão por inadimplência.)
 */
export function pickPendingInvoice(invoices: Invoice[]): Invoice | undefined {
  return invoices.filter(isOpenInvoice).sort((a, b) => {
    const overdue = Number(b.status === 'OVERDUE') - Number(a.status === 'OVERDUE');
    return overdue || a.dueDate - b.dueDate;
  })[0];
}

export function summarizeInvoices(invoices: Invoice[]) {
  const open = invoices.filter(isOpenInvoice);
  const sum = (list: Invoice[]) => list.reduce((total, invoice) => total + invoice.valueCents, 0);
  const paid = invoices.filter(invoice => invoice.status === 'RECEIVED' || invoice.status === 'CONFIRMED');
  return {
    openCount: open.length,
    openCents: sum(open),
    overdueCount: open.filter(invoice => invoice.status === 'OVERDUE').length,
    paidCount: paid.length,
    paidCents: sum(paid),
  };
}

/**
 * Mensagem para o usuário a partir do erro de uma função de cobrança. O Firebase devolve códigos crus
 * ("internal", "functions/unavailable") que não dizem nada a quem só quer ver a fatura.
 */
export function friendlyBillingError(error: unknown, fallback = 'Não foi possível concluir agora. Tente novamente em instantes.'): string {
  const code = String((error as { code?: string } | null)?.code || '').replace('functions/', '');
  const message = String((error as { message?: string } | null)?.message || '').trim();
  const generic = !message || /^(internal|unavailable|unknown|deadline-exceeded|failed to fetch|network ?error)(\s*\[\d+\])?$/i.test(message);
  if (code === 'unavailable' || code === 'deadline-exceeded' || /failed to fetch|network/i.test(message)) {
    return 'Não foi possível falar com o servidor de cobrança. Verifique a conexão e tente de novo.';
  }
  if (code === 'resource-exhausted' && message) return message;
  if (code === 'permission-denied') return 'Apenas administradores da empresa podem ver a mensalidade.';
  if (generic) return fallback;
  return message;
}
