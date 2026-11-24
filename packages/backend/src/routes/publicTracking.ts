import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { PublicTrackingResponse } from '@ktag/shared';
import { adminDb } from '../services/firebaseAdmin.js';
import { legacyFleet } from '../services/security/legacyFleet.js';
import { refreshSingleTag } from '../services/singleTagRefreshService.js';
import { isValidTokenShape, securityRepository, trackingLinkRepository } from '../repositories/securityRepository.js';

/**
 * Link público de monitoramento (sem login). O token é global e resolve o tenant pelo
 * próprio registro, então não depende do subdomínio. Devolve somente campos whitelisted
 * e nunca cacheia. Expirado/revogado/cancelado/perdido responde 410.
 */
export const publicTrackingRouter = Router();

const limiter = rateLimit({
  windowMs: 60_000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { ok: false, error: 'Muitas requisições. Tente novamente em instantes.' },
});

const REFRESH_COOLDOWN_MS = 30_000;
const lastRefresh = new Map<string, number>();

publicTrackingRouter.get('/:token', limiter, async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const token = req.params.token;
  if (!isValidTokenShape(token)) return res.status(404).json({ ok: false, error: 'Link inválido.' });
  try {
    const link = await trackingLinkRepository.resolve(token);
    if (!link) return res.status(404).json({ ok: false, error: 'Link não encontrado.' });
    if (link.revokedAt || link.expiresAt <= Date.now()) return res.status(410).json({ ok: false, error: 'Este link expirou ou foi desativado.' });

    let plate = link.vehiclePlate || '';
    let vehicleId = link.vehicleId;
    let model = '';
    let incidentType: PublicTrackingResponse['incidentType'] = null;
    let status: PublicTrackingResponse['status'] = null;
    let fallback: PublicTrackingResponse['location'] = null;

    if (link.kind === 'incident' && link.incidentId) {
      const incident = await securityRepository.get(link.tenantId, link.incidentId);
      if (!incident || incident.status === 'cancelled' || incident.status === 'lost') {
        return res.status(410).json({ ok: false, error: 'Este link expirou ou foi desativado.' });
      }
      plate = incident.vehiclePlate; model = incident.vehicleModel; vehicleId = incident.vehicleId;
      incidentType = incident.type; status = incident.status === 'recovered' ? 'recovered' : 'open';
      if (incident.location) fallback = { lat: incident.location.lat, lon: incident.location.lon, address: incident.location.address || null, at: incident.location.at };
    }

    const live = link.kind === 'vehicle' || status === 'open';
    let location = fallback;
    if (live && vehicleId) {
      let vehicle = await legacyFleet.getVehicle(link.tenantId, vehicleId).catch(() => null);
      const key = `${link.tenantId}:${vehicleId}`;
      if (req.query.refresh === '1' && vehicle?.tagId && Date.now() - (lastRefresh.get(key) || 0) >= REFRESH_COOLDOWN_MS) {
        lastRefresh.set(key, Date.now());
        if (lastRefresh.size > 5_000) lastRefresh.delete(lastRefresh.keys().next().value as string);
        await refreshSingleTag(link.tenantId, vehicle.tagId).catch(() => undefined);
        vehicle = await legacyFleet.getVehicle(link.tenantId, vehicleId).catch(() => vehicle);
      }
      if (vehicle) {
        model = model || vehicle.model;
        if (vehicle.lastPosition) location = { lat: vehicle.lastPosition.lat, lon: vehicle.lastPosition.lon, address: vehicle.lastPosition.address, at: vehicle.lastPosition.timestamp || null };
      }
    }
    // Garante que o tenant do token existe e está ativo antes de expor qualquer posição.
    const tenant = await adminDb.doc(`tenants/${link.tenantId}`).get();
    if (!tenant.exists || tenant.get('active') === false) return res.status(410).json({ ok: false, error: 'Este link expirou ou foi desativado.' });

    const body: PublicTrackingResponse = {
      kind: link.kind, plate, model, incidentType, status, location, expiresAt: link.expiresAt, checkedAt: Date.now(), live,
    };
    res.json({ ok: true, ...body });
  } catch (error) {
    console.error('public tracking failed', { message: (error as Error).message });
    res.status(500).json({ ok: false, error: 'Não foi possível carregar o rastreamento.' });
  }
});
