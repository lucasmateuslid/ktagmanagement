'use strict';

/**
 * Escolhe o tenant do usuário a partir de /identities/{uid}/memberships quando a request não o informa.
 * Só resolve se houver EXATAMENTE um vínculo aprovado; com dois ou mais é ambíguo e o cliente
 * precisa mandar o tenantId. `docs` é uma lista de { id, status } (id = tenantId).
 * Devolve { tenantId, ambiguous }: tenantId vazio quando não há como decidir.
 */
function singleApprovedTenant(docs) {
  const approved = (docs || []).filter(d => d && d.status === 'approved' && d.id);
  if (approved.length === 1) return { tenantId: String(approved[0].id).toLowerCase().trim(), ambiguous: false };
  return { tenantId: '', ambiguous: approved.length > 1 };
}

// Espelho de packages/web/utils/tenant.ts (o site também usa o subdomínio como slug do tenant).
const BASE_DOMAINS = ['monitora360.online', 'ktagfinder.app'];
const RESERVED_SLUGS = new Set(['admin', 'api', 'api-vps', 'www', 'mail', 'ftp', 'static', 'cdn', 'auth', 'app', 'system', 'root', 'localhost', 'lock']);
const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;

/**
 * Tenant sugerido pelo endereço de onde veio a chamada (Origin, ou Referer na falta dele):
 * https://previna.monitora360.online → 'previna'. Devolve '' para apex, painel admin, slug reservado,
 * subdomínio de mais de um nível ou domínio fora da lista.
 * ATENÇÃO: o Origin pode ser forjado por quem tem um token. Isto só ESCOLHE o tenant; quem chama
 * continua precisando ser admin dele (requireTenantAdmin), exatamente como se tivesse mandado o tenantId.
 */
function tenantFromOrigin(origin) {
  if (!origin || typeof origin !== 'string') return '';
  let host = '';
  try { host = new URL(origin).hostname.toLowerCase(); } catch { return ''; }
  let slug = '';
  if (host.endsWith('.localhost')) {
    slug = host.slice(0, -'.localhost'.length);
  } else {
    const base = BASE_DOMAINS.find(d => host.endsWith(`.${d}`));
    if (!base) return '';
    slug = host.slice(0, -(base.length + 1));
  }
  if (slug.includes('.')) return '';
  if (RESERVED_SLUGS.has(slug) || !SLUG_REGEX.test(slug)) return '';
  return slug;
}

module.exports = { singleApprovedTenant, tenantFromOrigin };
