import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth, requireInternalUser } from '../middleware/auth.js';
import { SgaError, lookupSgaVehicle, normalizeLookupKey } from '../services/sga/sgaClient.js';

export const sgaRouter = Router();
sgaRouter.use(requireAuth, requireInternalUser);

const limiter = rateLimit({
  windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { ok: false, error: 'Muitas consultas ao SGA. Aguarde um instante.' },
});

/**
 * Consulta ao vivo por placa ou chassi, com as credenciais do tenant lidas no servidor.
 * Substitui a chamada direta do navegador (hinova.ts): funciona para qualquer perfil interno
 * e nunca expõe token, usuário ou senha do SGA.
 */
sgaRouter.get('/vehicle-lookup', limiter, async (req, res) => {
  const tenantId = String(req.tenantId || '');
  if (!tenantId || tenantId === 'admin' || tenantId === '__apex__') return res.status(400).json({ ok: false, error: 'Empresa inválida.' });
  const query = normalizeLookupKey(req.query.plate ?? req.query.q);
  if (query.length < 7) return res.status(400).json({ ok: false, error: 'Informe ao menos 7 caracteres.', code: 'SGA_INVALID_INPUT' });
  try {
    const info = await lookupSgaVehicle(tenantId, query, { refresh: req.query.refresh === '1' });
    res.set('Cache-Control', 'no-store').json({ ok: true, found: Boolean(info), vehicle: info });
  } catch (error) {
    if (error instanceof SgaError) return res.status(error.status).json({ ok: false, error: error.message, code: error.code });
    console.error('sga lookup failed', { message: (error as Error).message });
    res.status(502).json({ ok: false, error: 'Falha ao consultar o SGA.', code: 'SGA_UNAVAILABLE' });
  }
});
