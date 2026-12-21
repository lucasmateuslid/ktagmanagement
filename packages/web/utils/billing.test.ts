import { describe, expect, it } from 'vitest';
import type { Invoice } from '../types';
import { friendlyBillingError, pickPendingInvoice, summarizeInvoices } from './billing';

const inv = (id: string, status: Invoice['status'], dueDate: number, valueCents = 10_000): Invoice => ({
  id, status, dueDate, valueCents, tenantId: 't', billingType: 'PIX', createdAt: 0, updatedAt: 0,
});

describe('fatura a pagar primeiro', () => {
  it('vencida mais antiga vence a pendente, mesmo que a pendente seja mais antiga em data', () => {
    const list = [inv('later', 'PENDING', 300), inv('early-pending', 'PENDING', 100), inv('late-overdue', 'OVERDUE', 200), inv('old-overdue', 'OVERDUE', 50), inv('paid', 'RECEIVED', 10)];
    expect(pickPendingInvoice(list)?.id).toBe('old-overdue');
  });
  it('sem vencidas, a pendente que vence antes', () => {
    expect(pickPendingInvoice([inv('b', 'PENDING', 300), inv('a', 'PENDING', 100)])?.id).toBe('a');
  });
  it('nada em aberto devolve undefined e não muda a lista original', () => {
    const list = [inv('x', 'RECEIVED', 1), inv('y', 'CANCELED', 2)];
    expect(pickPendingInvoice(list)).toBeUndefined();
    const open = [inv('b', 'PENDING', 300), inv('a', 'PENDING', 100)];
    pickPendingInvoice(open);
    expect(open.map(item => item.id)).toEqual(['b', 'a']);
  });
});

describe('resumo das faturas', () => {
  it('soma em aberto, vencidas e pagas', () => {
    const summary = summarizeInvoices([inv('1', 'PENDING', 1, 25_000), inv('2', 'OVERDUE', 1, 25_000), inv('3', 'RECEIVED', 1, 25_000), inv('4', 'CONFIRMED', 1, 5_000), inv('5', 'CANCELED', 1, 99_000)]);
    expect(summary).toEqual({ openCount: 2, openCents: 50_000, overdueCount: 1, paidCount: 2, paidCents: 30_000 });
  });
});

describe('mensagem de erro de cobrança', () => {
  it('"internal [0]" e códigos crus viram texto compreensível', () => {
    expect(friendlyBillingError({ code: 'functions/internal', message: 'internal [0]' })).toMatch(/Tente novamente/);
    expect(friendlyBillingError({ code: 'functions/internal', message: 'internal' })).toMatch(/Tente novamente/);
    expect(friendlyBillingError(new Error('Failed to fetch'))).toMatch(/servidor de cobrança/);
    expect(friendlyBillingError({ code: 'functions/unavailable', message: 'unavailable' })).toMatch(/servidor de cobrança/);
  });
  it('mantém a mensagem útil vinda do servidor e o aviso de espera', () => {
    expect(friendlyBillingError({ code: 'functions/failed-precondition', message: 'Nenhum e-mail de cobrança cadastrado. Fale com o suporte.' })).toBe('Nenhum e-mail de cobrança cadastrado. Fale com o suporte.');
    expect(friendlyBillingError({ code: 'functions/resource-exhausted', message: 'Aguarde 1 minuto entre sincronizações.' })).toBe('Aguarde 1 minuto entre sincronizações.');
  });
  it('sem mensagem usa o texto padrão informado', () => {
    expect(friendlyBillingError(null, 'Falha ao carregar.')).toBe('Falha ao carregar.');
  });
});
