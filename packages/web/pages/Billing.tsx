import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import {
  Calendar, Check, CheckCircle2, CircleSlash, Clock, Copy, CreditCard, ExternalLink, FileText, Mail, Plug,
  QrCode, Receipt, RefreshCw,
} from 'lucide-react';
import { functions } from '../services/firebase';
import { useTenant } from '../contexts/TenantContext';
import {
  Alert, Badge, Button, EmptyState, KpiCard, ModuleHeader, PageContainer, SectionHeader, Skeleton, useToast,
} from '../components/ui';
import type { Invoice, BillingCycle, BillingMethod, BillingStatus, TenantPlan } from '../types';
import { fmtBRL, friendlyBillingError, pickPendingInvoice, summarizeInvoices } from '../utils/billing';
import { cn } from '../lib/utils';

interface MyBillingResp {
  tenant: { id: string; name: string; slug: string; plan: TenantPlan; active: boolean };
  billing: {
    status: BillingStatus;
    priceCents?: number;
    cycle?: BillingCycle;
    method?: BillingMethod;
    dueDay?: number;
    nextDueDate?: number;
    lastSyncedAt?: number;
    payerName?: string;
    payerEmail?: string;
  };
}

interface PixData { encodedImage: string | null; payload: string | null; expirationDate: string | null }
type BadgeTone = React.ComponentProps<typeof Badge>['tone'];

const fmtDate = (ms?: number) => (ms ? new Date(ms).toLocaleDateString('pt-BR') : '—');
const fmtDateTime = (ms?: number) => (ms ? new Date(ms).toLocaleString('pt-BR') : '—');

const CYCLE_LABEL: Record<BillingCycle, string> = { MONTHLY: 'Mensal', QUARTERLY: 'Trimestral', YEARLY: 'Anual' };
const METHOD_LABEL: Record<BillingMethod, string> = { PIX: 'Pix', BOLETO: 'Boleto', CREDIT_CARD: 'Cartão', UNDEFINED: 'Cliente escolhe' };

const BILLING_STATUS: Record<BillingStatus, { label: string; tone: BadgeTone }> = {
  active: { label: 'Em dia', tone: 'emerald' },
  overdue: { label: 'Inadimplente', tone: 'red' },
  trialing: { label: 'Período de teste', tone: 'blue' },
  canceled: { label: 'Cancelada', tone: 'neutral' },
  none: { label: 'Sem plano', tone: 'accent' },
};

const INVOICE_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  PENDING: { label: 'Pendente', tone: 'accent' },
  RECEIVED: { label: 'Recebida', tone: 'emerald' },
  CONFIRMED: { label: 'Confirmada', tone: 'emerald' },
  OVERDUE: { label: 'Vencida', tone: 'red' },
  REFUNDED: { label: 'Reembolsada', tone: 'blue' },
  CANCELED: { label: 'Cancelada', tone: 'neutral' },
};
const InvoiceBadge = ({ status }: { status: string }) => {
  const cfg = INVOICE_STATUS[status] || INVOICE_STATUS.PENDING;
  return <Badge tone={cfg.tone} size="xs">{cfg.label}</Badge>;
};

/** Mensalidade: assinatura, fatura em aberto com Pix na tela, envio por e-mail e histórico. */
export const Billing: React.FC = () => {
  const { toast } = useToast();
  const { tenantId } = useTenant();
  const [data, setData] = useState<MyBillingResp | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    if (!functions) return;
    setError('');
    try {
      const [b, i] = await Promise.all([
        httpsCallable<unknown, MyBillingResp>(functions, 'getMyTenantBilling')({ tenantId }),
        httpsCallable<unknown, { invoices: Invoice[] }>(functions, 'listMyTenantInvoices')({ tenantId }),
      ]);
      setData(b.data);
      setInvoices(i.data.invoices || []);
    } catch (e) {
      console.error('billing load failed', e);
      setError(friendlyBillingError(e, 'Não foi possível carregar a mensalidade. Tente novamente em instantes.'));
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  // Ao abrir, tenta sincronizar com o Asaas; se falhar, a leitura segue com o que já está salvo.
  useEffect(() => {
    let active = true;
    (async () => {
      if (!functions) { setLoading(false); return; }
      setSyncing(true);
      try { await httpsCallable(functions, 'syncMyTenantBilling')({ tenantId }); }
      catch (e) { console.warn('billing automatic sync failed', e); }
      finally { if (active) setSyncing(false); }
      if (active) await loadAll();
    })();
    return () => { active = false; };
  }, [tenantId, loadAll]);

  const handleSync = async () => {
    if (!functions || syncing) return;
    setSyncing(true);
    try {
      await httpsCallable(functions, 'syncMyTenantBilling')({ tenantId });
      await loadAll();
      toast.success('Cobrança atualizada com o Asaas.');
    } catch (e) {
      const message = friendlyBillingError(e, 'Não foi possível sincronizar agora.');
      setError(message);
      toast.error(message);
    } finally {
      setSyncing(false);
    }
  };

  const pending = useMemo(() => pickPendingInvoice(invoices), [invoices]);
  const summary = useMemo(() => summarizeInvoices(invoices), [invoices]);

  return (
    <PageContainer size="full" className="space-y-6">
      <ModuleHeader
        eyebrow="Conta"
        title="Mensalidade"
        subtitle="Sua assinatura, faturas e formas de pagamento"
        actions={<Button variant="outline" onClick={handleSync} loading={syncing}><RefreshCw size={16} aria-hidden /> Sincronizar</Button>}
      />

      {error && <Alert tone="danger" title="Não foi possível atualizar a mensalidade">{error}</Alert>}
      {data && !data.tenant.active && (
        <Alert tone="danger" title="Acesso suspenso">
          A sua empresa está com acesso suspenso por inadimplência. Quite a fatura em aberto para reativar.
        </Alert>
      )}

      {loading ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(24rem,1fr)]" aria-busy="true">
          <div className="space-y-6"><Skeleton className="h-52 w-full" /><Skeleton className="h-72 w-full" /></div>
          <Skeleton className="h-96 w-full" />
        </div>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(24rem,1fr)]">
          <div className="min-w-0 space-y-6">
            <SubscriptionCard plan={data?.tenant.plan} billing={data?.billing} />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <KpiCard label="Em aberto" value={fmtBRL(summary.openCents)} hint={`${summary.openCount} ${summary.openCount === 1 ? 'fatura' : 'faturas'}`} />
              <KpiCard label="Vencidas" value={String(summary.overdueCount)} hint={summary.overdueCount ? 'pague para evitar suspensão' : 'nenhuma'} />
              <KpiCard className="col-span-2 sm:col-span-1" label="Pagas" value={String(summary.paidCount)} hint={fmtBRL(summary.paidCents)} />
            </div>
            <InvoicesList invoices={invoices} />
          </div>

          <aside className="min-w-0 xl:sticky xl:top-20">
            <PaymentPanel key={pending?.id ?? 'none'} invoice={pending} status={data?.billing.status || 'none'} payerEmail={data?.billing.payerEmail} />
          </aside>
        </div>
      )}
    </PageContainer>
  );
};

function SubscriptionCard({ plan, billing }: { plan?: TenantPlan; billing?: MyBillingResp['billing'] }) {
  const status = billing?.status || 'none';
  const cfg = BILLING_STATUS[status] || BILLING_STATUS.none;
  return (
    <section className="m-card space-y-5" aria-label="Plano atual">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-label-xs font-black uppercase text-fg-3">Plano atual</span>
        <Badge tone="neutral" size="xs">{plan || 'basic'}</Badge>
        <Badge tone={cfg.tone} size="xs">{cfg.label}</Badge>
      </div>
      <p className="font-display text-3xl font-black text-fg-1 sm:text-4xl">
        {billing?.priceCents ? fmtBRL(billing.priceCents) : 'Sem assinatura'}
        {billing?.cycle && <span className="ml-2 text-base font-bold text-fg-3">/{CYCLE_LABEL[billing.cycle].toLowerCase()}</span>}
      </p>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <InfoField icon={<Calendar size={12} aria-hidden />} label="Próximo vencimento" value={fmtDate(billing?.nextDueDate)} />
        <InfoField icon={<CreditCard size={12} aria-hidden />} label="Método" value={billing?.method ? METHOD_LABEL[billing.method] : '—'} />
        <InfoField icon={<Clock size={12} aria-hidden />} label="Última sincronização" value={billing?.lastSyncedAt ? fmtDateTime(billing.lastSyncedAt) : '—'} />
      </dl>
      {status === 'none' && (
        <p className="flex items-start gap-2 text-caption text-fg-2"><Plug size={14} aria-hidden className="mt-0.5 shrink-0 text-accent" /> Fale com o suporte para configurar a sua mensalidade.</p>
      )}
    </section>
  );
}

function InfoField({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="mb-1 flex items-center gap-1.5 text-2xs font-black uppercase text-fg-3">{icon}{label}</dt>
      <dd className="truncate text-sm font-bold text-fg-1">{value}</dd>
    </div>
  );
}

const callable = <Req, Res>(name: string) => httpsCallable<Req, Res>(functions!, name);

/** Fatura em aberto: Pix (QR e copia-e-cola direto na tela), boleto e envio por e-mail. */
function PaymentPanel({ invoice, status, payerEmail }: { invoice?: Invoice; status: BillingStatus; payerEmail?: string }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState<'pix' | 'boleto' | null>(null);
  const invoiceId = invoice?.id;
  const allowsPix = invoice && (invoice.billingType === 'PIX' || invoice.billingType === 'UNDEFINED');
  const allowsBoleto = invoice && (invoice.billingType === 'BOLETO' || invoice.billingType === 'UNDEFINED');
  const stored: PixData | null = invoice?.pixPayload || invoice?.pixQrCode
    ? { encodedImage: invoice.pixQrCode || null, payload: invoice.pixPayload || null, expirationDate: null } : null;
  // O painel é remontado a cada fatura (key), então o estado inicial já diz se falta buscar o Pix.
  const [pix, setPix] = useState<PixData | null>(stored);
  const [pixState, setPixState] = useState<'idle' | 'loading' | 'error'>(allowsPix && !stored && invoiceId ? 'loading' : 'idle');
  const [pixError, setPixError] = useState('');
  const [emailing, setEmailing] = useState(false);

  const [pixAttempt, setPixAttempt] = useState(0);
  const retryPix = () => { setPixState('loading'); setPixAttempt(count => count + 1); };

  useEffect(() => {
    if (pixState !== 'loading' || !invoiceId || !functions) return undefined;
    let active = true;
    callable<{ paymentId: string }, PixData>('getMyInvoicePix')({ paymentId: invoiceId })
      .then(res => { if (active) { setPix(res.data); setPixError(''); setPixState('idle'); } })
      .catch(e => { if (active) { setPixError(friendlyBillingError(e, 'Não foi possível gerar o Pix agora.')); setPixState('error'); } });
    return () => { active = false; };
    // pixState muda dentro do próprio efeito; só uma nova tentativa (ou outra fatura) deve disparar a busca.
  }, [invoiceId, pixAttempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async (text: string, field: 'pix' | 'boleto') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(field);
      window.setTimeout(() => setCopied(null), 2500);
    } catch {
      toast.error('Não foi possível copiar. Selecione o código e copie manualmente.');
    }
  };

  const sendEmail = async () => {
    if (!invoiceId || !functions) return;
    setEmailing(true);
    try {
      const res = await callable<{ paymentId: string }, { ok: boolean; sentTo: string }>('sendMyInvoiceEmail')({ paymentId: invoiceId });
      toast.success(res.data.sentTo ? `Cobrança enviada para ${res.data.sentTo}.` : 'Cobrança enviada por e-mail.');
    } catch (e) {
      toast.error(friendlyBillingError(e, 'Não foi possível enviar o e-mail agora.'));
    } finally {
      setEmailing(false);
    }
  };

  if (!invoice) {
    return (
      <section className="m-card" aria-label="Pagamento">
        {status === 'active' || status === 'trialing' ? (
          <EmptyState icon={<CheckCircle2 size={22} aria-hidden />} title="Tudo em dia" description="Nenhuma fatura em aberto no momento." />
        ) : status === 'none' ? (
          <EmptyState icon={<Plug size={22} aria-hidden />} title="Sem assinatura" description="Entre em contato com o suporte para configurar sua mensalidade." />
        ) : (
          <EmptyState icon={<CircleSlash size={22} aria-hidden />} title="Assinatura cancelada" description="Não há cobranças em aberto." />
        )}
      </section>
    );
  }

  const overdue = invoice.status === 'OVERDUE';
  return (
    <section className={cn('m-card space-y-5', overdue && 'border-danger')} aria-label="Pagamento em aberto">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-label-xs font-black uppercase text-fg-3">
            {overdue ? 'Fatura vencida' : 'Pagamento em aberto'} <InvoiceBadge status={invoice.status} />
          </p>
          <p className="mt-1 font-display text-3xl font-black text-fg-1">{fmtBRL(invoice.valueCents)}</p>
          <p className="mt-1 text-caption text-fg-2">
            Vencimento <span className={cn('font-bold', overdue ? 'text-danger' : 'text-fg-1')}>{fmtDate(invoice.dueDate)}</span>
            {invoice.description ? <span className="text-fg-3"> · {invoice.description}</span> : null}
          </p>
        </div>
      </div>

      {allowsPix && (
        <div className="space-y-3 rounded-xl border border-line bg-surface-2 p-4">
          <p className="flex items-center gap-2 text-label-sm font-black uppercase text-fg-2"><QrCode size={14} aria-hidden className="text-accent" /> Pagar com Pix</p>
          {pixState === 'loading' && <div aria-busy="true" className="space-y-3"><Skeleton className="mx-auto h-48 w-48" /><Skeleton className="h-10 w-full" /></div>}
          {pixState === 'error' && (
            <Alert tone="warning" title="Pix indisponível">
              {pixError}
              <Button variant="outline" className="mt-3" onClick={retryPix}><RefreshCw size={14} aria-hidden /> Tentar de novo</Button>
            </Alert>
          )}
          {pixState === 'idle' && pix?.encodedImage && (
            <div className="flex justify-center">
              <img src={`data:image/png;base64,${pix.encodedImage}`} alt="QR Code do Pix" className="h-48 w-48 rounded-xl border border-line bg-white p-1.5" />
            </div>
          )}
          {pixState === 'idle' && pix?.payload && (
            <div className="space-y-2">
              <p className="text-2xs font-black uppercase text-fg-3">Pix copia e cola</p>
              <p className="max-h-20 overflow-y-auto break-all rounded-md border border-line bg-surface px-3 py-2 font-mono text-2xs text-fg-2">{pix.payload}</p>
              <Button className="w-full" onClick={() => void copy(pix.payload!, 'pix')}>
                {copied === 'pix' ? <><Check size={16} aria-hidden /> Código copiado</> : <><Copy size={16} aria-hidden /> Copiar código Pix</>}
              </Button>
            </div>
          )}
          {pixState === 'idle' && !pix && <p className="text-caption text-fg-3">Abra a fatura no Asaas para ver todas as formas de pagamento.</p>}
        </div>
      )}

      {allowsBoleto && (invoice.boletoBarcode || invoice.bankSlipUrl) && (
        <div className="space-y-3 rounded-xl border border-line bg-surface-2 p-4">
          <p className="flex items-center gap-2 text-label-sm font-black uppercase text-fg-2"><FileText size={14} aria-hidden className="text-accent" /> Boleto bancário</p>
          {invoice.boletoBarcode && (
            <>
              <p className="break-all rounded-md border border-line bg-surface px-3 py-2 font-mono text-2xs text-fg-2">{invoice.boletoBarcode}</p>
              <Button variant="outline" className="w-full" onClick={() => void copy(invoice.boletoBarcode!, 'boleto')}>
                {copied === 'boleto' ? <><Check size={16} aria-hidden /> Copiado</> : <><Copy size={16} aria-hidden /> Copiar linha digitável</>}
              </Button>
            </>
          )}
          {invoice.bankSlipUrl && (
            <a href={invoice.bankSlipUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-line text-sm font-bold text-fg-1 hover:bg-surface">
              <FileText size={16} aria-hidden /> Baixar boleto em PDF
            </a>
          )}
        </div>
      )}

      <div className="space-y-2 border-t border-line pt-4">
        <Button variant="outline" className="w-full" onClick={() => void sendEmail()} loading={emailing} disabled={!payerEmail}>
          <Mail size={16} aria-hidden /> Enviar cobrança por e-mail
        </Button>
        <p className="text-caption text-fg-3">{payerEmail ? 'O e-mail com a fatura vai para o contato de cobrança cadastrado.' : 'Nenhum e-mail de cobrança cadastrado. Fale com o suporte.'}</p>
        {invoice.invoiceUrl && (
          <a href={invoice.invoiceUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md text-sm font-bold text-accent hover:underline">
            Ver fatura no Asaas <ExternalLink size={14} aria-hidden />
          </a>
        )}
      </div>
    </section>
  );
}

/** Histórico: tabela a partir do tablet e cartões no celular. */
function InvoicesList({ invoices }: { invoices: Invoice[] }) {
  if (!invoices.length) {
    return <EmptyState icon={<Receipt size={22} aria-hidden />} title="Nenhuma fatura emitida ainda" description="Quando uma cobrança for gerada pelo Asaas, ela aparecerá aqui." />;
  }
  return (
    <section aria-label="Histórico de faturas" className="space-y-3">
      <SectionHeader>Histórico de faturas · {invoices.length}</SectionHeader>

      <ul className="space-y-2 md:hidden">
        {invoices.map(inv => (
          <li key={inv.id} className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-base font-bold tabular-nums text-fg-1">{fmtBRL(inv.valueCents)}</p>
                <p className="mt-0.5 text-caption text-fg-2">Vence {fmtDate(inv.dueDate)} · {inv.billingType ? METHOD_LABEL[inv.billingType] : '—'}</p>
              </div>
              <InvoiceBadge status={inv.status} />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 text-caption text-fg-3">
              <span>{inv.paidAt ? `Pago em ${fmtDate(inv.paidAt)}` : 'Não pago'}</span>
              {inv.invoiceUrl && <a href={inv.invoiceUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1 font-bold text-accent">Ver fatura <ExternalLink size={12} aria-hidden /></a>}
            </div>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-hidden rounded-2xl border border-line bg-surface shadow-sm md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-label-xs font-black uppercase text-fg-3">
              <tr>
                <th scope="col" className="px-5 py-3">Vencimento</th>
                <th scope="col" className="px-5 py-3">Valor</th>
                <th scope="col" className="hidden px-5 py-3 2xl:table-cell">Método</th>
                <th scope="col" className="px-5 py-3">Status</th>
                <th scope="col" className="px-5 py-3">Pago em</th>
                <th scope="col" className="px-5 py-3 text-right"><span className="sr-only">Fatura</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {invoices.map(inv => (
                <tr key={inv.id} className="transition-colors duration-quick hover:bg-surface-2">
                  <td className="px-5 py-3 text-fg-1">{fmtDate(inv.dueDate)}</td>
                  <td className="px-5 py-3 font-mono tabular-nums text-fg-1">{fmtBRL(inv.valueCents)}</td>
                  <td className="hidden px-5 py-3 text-caption font-bold uppercase text-fg-2 2xl:table-cell">{inv.billingType ? METHOD_LABEL[inv.billingType] : '—'}</td>
                  <td className="px-5 py-3"><InvoiceBadge status={inv.status} /></td>
                  <td className="px-5 py-3 text-fg-2">{inv.paidAt ? fmtDate(inv.paidAt) : '—'}</td>
                  <td className="px-5 py-3 text-right">
                    {inv.invoiceUrl
                      ? <a href={inv.invoiceUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1 font-bold text-accent hover:underline">Ver <ExternalLink size={12} aria-hidden /></a>
                      : <span className="text-fg-3">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

