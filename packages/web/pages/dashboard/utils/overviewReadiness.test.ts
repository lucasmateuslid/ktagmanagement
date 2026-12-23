import { describe, expect, it } from 'vitest';
import {
  attentionReadiness, blockReadiness, collectionStatus, kpiHint, kpiValueText, subscriptionStatus,
  type OverviewSource, type SourceStatus, type SourceStatuses,
} from './overviewReadiness';

const statuses = (base: SourceStatus, overrides: Partial<Record<OverviewSource, SourceStatus>> = {}): SourceStatuses => ({
  tags: base, vehicles: base, companies: base, categories: base, technicians: base, clients: base,
  schedules: base, guardian: base, thefts: base, ...overrides,
});

describe('status de cada fonte', () => {
  it('enquanto a carga não termina, a leitura antiga do registro é ignorada', () => {
    expect(collectionStatus('failed', true)).toBe('loading');
    expect(collectionStatus(undefined, true)).toBe('loading');
  });

  it('depois da carga, vale o que o registro de saúde diz', () => {
    expect(collectionStatus('ok', false)).toBe('ok');
    expect(collectionStatus('stale', false)).toBe('stale');
    expect(collectionStatus('failed', false)).toBe('failed');
    expect(collectionStatus('denied', false)).toBe('denied');
    expect(collectionStatus(undefined, false)).toBe('ok');
  });

  it('assinatura: erro vence, sem primeira resposta é carregando', () => {
    expect(subscriptionStatus({ loaded: false, error: false })).toBe('loading');
    expect(subscriptionStatus({ loaded: false, error: true })).toBe('failed');
    expect(subscriptionStatus({ loaded: true, error: true })).toBe('failed');
    expect(subscriptionStatus({ loaded: true, error: false })).toBe('ok');
  });

  it('assinatura negada pelo servidor é denied (segue o comportamento de hoje), não falha', () => {
    expect(subscriptionStatus({ loaded: false, error: false, denied: true })).toBe('denied');
    expect(blockReadiness('servicesOpen', statuses('ok', { schedules: 'denied' }))).toBe('ready');
  });
});

describe('KPI', () => {
  it('com fonte failed mostra "—" e diz que não carregou, nunca 0', () => {
    const state = blockReadiness('vehicles', statuses('ok', { vehicles: 'failed' }));
    expect(state).toBe('failed');
    expect(kpiValueText(state, 0)).toBe('—');
    expect(kpiHint(state, 'veículos cadastrados')).toBe('Não foi possível carregar');
  });

  it('um KPI só olha as fontes de que depende', () => {
    expect(blockReadiness('clients', statuses('ok', { vehicles: 'failed' }))).toBe('ready');
    expect(blockReadiness('servicesOpen', statuses('ok', { schedules: 'failed' }))).toBe('failed');
    expect(blockReadiness('stock', statuses('ok', { tags: 'failed' }))).toBe('failed');
    expect(blockReadiness('stock', statuses('ok', { vehicles: 'failed' }))).toBe('failed');
  });

  it('carregando devolve null para a tela desenhar Skeleton, não 0', () => {
    const state = blockReadiness('clients', statuses('ok', { clients: 'loading' }));
    expect(state).toBe('loading');
    expect(kpiValueText(state, 0)).toBeNull();
    expect(kpiHint(state, 'clientes cadastrados')).toBe('clientes cadastrados');
  });

  it('falha vence carregando quando duas fontes divergem', () => {
    expect(blockReadiness('stock', statuses('ok', { tags: 'loading', vehicles: 'failed' }))).toBe('failed');
  });

  it('denied segue o comportamento de hoje: mostra o valor (0 inclusive), sem aviso de falha', () => {
    const state = blockReadiness('clients', statuses('ok', { clients: 'denied' }));
    expect(state).toBe('ready');
    expect(kpiValueText(state, 0)).toBe('0');
  });

  it('valor confiável sai formatado em pt-BR; stale também é confiável (o aviso de cópia local é do ReadStatusAlert)', () => {
    const state = blockReadiness('vehicles', statuses('ok', { vehicles: 'stale' }));
    expect(state).toBe('ready');
    expect(kpiValueText(state, 1234)).toBe((1234).toLocaleString('pt-BR'));
  });
});

describe('painel de atenção', () => {
  it('tudo confiável: pode dizer que está em dia', () => {
    expect(attentionReadiness(statuses('ok'))).toMatchObject({ state: 'ready', useGuardian: true, useIncidents: true, useSchedules: true, useVehicles: true });
  });

  it('módulo desligado (sem permissão) não conta como falha', () => {
    const result = attentionReadiness(statuses('ok', { guardian: 'off', thefts: 'off' }));
    expect(result.state).toBe('ready');
  });

  it('falha de ocorrências mantém os demais itens e marca o painel como falho', () => {
    const result = attentionReadiness(statuses('ok', { thefts: 'failed' }));
    expect(result).toMatchObject({ state: 'failed', useIncidents: false, useGuardian: true, useSchedules: true, useVehicles: true });
  });

  it('sem as fichas do Guardião não há contagem de tratativa confiável', () => {
    const result = attentionReadiness(statuses('ok', { guardian: 'failed' }));
    expect(result).toMatchObject({ state: 'failed', useGuardian: false, useVehicles: true });
  });

  it('falha de veículos derruba também o Guardião e os veículos sem tag', () => {
    const result = attentionReadiness(statuses('ok', { vehicles: 'failed' }));
    expect(result).toMatchObject({ state: 'failed', useGuardian: false, useVehicles: false, useSchedules: true });
  });

  it('falha de agenda tira só os serviços do dia', () => {
    const result = attentionReadiness(statuses('ok', { schedules: 'failed' }));
    expect(result).toMatchObject({ state: 'failed', useSchedules: false, useGuardian: true });
  });

  it('enquanto alguma fonte carrega e nenhuma falhou, o painel está carregando', () => {
    expect(attentionReadiness(statuses('ok', { schedules: 'loading' })).state).toBe('loading');
    expect(attentionReadiness(statuses('ok', { schedules: 'loading', thefts: 'failed' })).state).toBe('failed');
  });

  it('fonte que ainda carrega não entra nos itens (nada de contar 0)', () => {
    const result = attentionReadiness(statuses('ok', { guardian: 'loading' }));
    expect(result.useGuardian).toBe(false);
  });
});
