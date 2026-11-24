import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth, requirePermission, getEnabledTenantModules } from '../middleware/auth.js';
import { IntegrationError } from '../services/integrations/errors.js';
import { integrationService } from '../services/integrations/integrationStore.js';
import { getRegistration, isProviderId, listRegistrations } from '../services/integrations/registry.js';

/**
 * Integrações por tenant. Credenciais ficam no cofre do servidor: o navegador só envia segredos
 * ao salvar e só recebe a forma mascarada. Sem fallback para variáveis globais.
 */
export const integrationsRouter = Router();

integrationsRouter.use(requireAuth, requirePermission('ACTION_INTEGRATIONS_MANAGE', ['admin']));

const writeLimiter = rateLimit({
  windowMs: 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { ok: false, error: 'Muitas alterações de integração. Aguarde um instante.' },
});

function tenantOf(req: Request, res: Response): string | null {
  const tenantId = String(req.tenantId || '');
  if (!tenantId || tenantId === 'admin' || tenantId === '__apex__') {
    res.status(400).json({ ok: false, error: 'Empresa inválida.' });
    return null;
  }
  return tenantId;
}

function providerOf(req: Request, res: Response) {
  const provider = String(req.params.provider || '');
  if (!isProviderId(provider)) {
    res.status(404).json({ ok: false, error: 'Integração desconhecida.' });
    return null;
  }
  return provider;
}

function fail(res: Response, error: unknown, action: string) {
  if (error instanceof IntegrationError) return res.status(error.status).json({ ok: false, error: error.message, code: error.code });
  // Nunca registra o corpo da requisição: pode conter segredos.
  console.error(`integrations ${action} failed`, { message: (error as Error)?.message });
  return res.status(500).json({ ok: false, error: 'Falha ao processar a integração.' });
}

async function assertModule(req: Request, provider: ReturnType<typeof providerOf>) {
  if (!provider) return;
  const required = getRegistration(provider).requiredModule;
  if (!required || req.authUser?.globalAdmin) return;
  const enabled = await getEnabledTenantModules(String(req.tenantId), req.headers.authorization || '');
  if (!enabled.includes(required)) throw new IntegrationError('NOT_CONFIGURED', 'Módulo não contratado/liberado para esta empresa.', 403);
}

integrationsRouter.get('/', async (req, res) => {
  const tenantId = tenantOf(req, res);
  if (!tenantId) return;
  try {
    const registrations = listRegistrations();
    const views = await integrationService.listViews(tenantId, registrations.map(item => item.definition.id));
    res.set('Cache-Control', 'no-store').json({
      ok: true,
      providers: registrations.map((item, index) => ({ definition: item.definition, integration: views[index] })),
    });
  } catch (error) { fail(res, error, 'list'); }
});

integrationsRouter.get('/:provider', async (req, res) => {
  const tenantId = tenantOf(req, res);
  const provider = providerOf(req, res);
  if (!tenantId || !provider) return;
  try {
    res.set('Cache-Control', 'no-store').json({
      ok: true,
      definition: getRegistration(provider).definition,
      integration: await integrationService.getView(tenantId, provider),
    });
  } catch (error) { fail(res, error, 'get'); }
});

integrationsRouter.put('/:provider', writeLimiter, async (req, res) => {
  const tenantId = tenantOf(req, res);
  const provider = providerOf(req, res);
  if (!tenantId || !provider) return;
  try {
    await assertModule(req, provider);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { enabled?: unknown; values?: unknown };
    if (body.values !== undefined && (typeof body.values !== 'object' || body.values === null || Array.isArray(body.values))) {
      throw new IntegrationError('INVALID_INPUT', 'Valores inválidos.');
    }
    const integration = await integrationService.save(tenantId, provider, {
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      values: body.values as Record<string, unknown> | undefined,
    }, req.authUser?.uid || null);
    await getRegistration(provider).onChange?.(tenantId);
    console.info('integration saved', { tenantId, provider, by: req.authUser?.uid });
    res.set('Cache-Control', 'no-store').json({ ok: true, integration });
  } catch (error) { fail(res, error, 'save'); }
});

integrationsRouter.post('/:provider/test', writeLimiter, async (req, res) => {
  const tenantId = tenantOf(req, res);
  const provider = providerOf(req, res);
  if (!tenantId || !provider) return;
  try {
    await assertModule(req, provider);
    const { test } = getRegistration(provider);
    if (!test) throw new IntegrationError('TEST_NOT_AVAILABLE', 'Teste de conexão ainda não disponível para esta integração.');
    const credentials = await integrationService.resolve(tenantId, provider);
    try {
      await test(tenantId, credentials);
    } catch (error) {
      if (error instanceof IntegrationError) {
        await integrationService.recordResult(tenantId, provider, { status: error.code === 'AUTH_INVALID' ? 'auth_invalid' : 'error', error: error.message });
      }
      throw error;
    }
    await integrationService.recordResult(tenantId, provider, { status: 'ok' });
    res.set('Cache-Control', 'no-store').json({ ok: true, integration: await integrationService.getView(tenantId, provider) });
  } catch (error) { fail(res, error, 'test'); }
});

integrationsRouter.delete('/:provider', writeLimiter, async (req, res) => {
  const tenantId = tenantOf(req, res);
  const provider = providerOf(req, res);
  if (!tenantId || !provider) return;
  try {
    await integrationService.remove(tenantId, provider);
    await getRegistration(provider).onChange?.(tenantId);
    console.info('integration removed', { tenantId, provider, by: req.authUser?.uid });
    res.json({ ok: true });
  } catch (error) { fail(res, error, 'remove'); }
});
