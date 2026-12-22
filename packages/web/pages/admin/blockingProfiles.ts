export interface ProfileCommand { type: string; attributes?: Record<string, unknown> }
export interface ModelProfile { approved: boolean; block: ProfileCommand; unblock: ProfileCommand; verifiedAt?: number | null; verifiedBy?: string | null; updatedAt?: number | null }
export interface ModelRow { modelId: string; manufacturer?: string; name?: string; protocol?: string; trackers: number; profile: ModelProfile | null }
export type ProfileStatus = 'approved' | 'draft' | 'none';
export type ProfileFilter = 'all' | ProfileStatus;

export const profileStatus = (row: Pick<ModelRow, 'profile'>): ProfileStatus => (!row.profile ? 'none' : row.profile.approved ? 'approved' : 'draft');
export const STATUS_LABEL: Record<ProfileStatus, string> = { approved: 'Homologado', draft: 'Rascunho', none: 'Sem perfil' };

export interface ProfileForm { blockType: string; unblockType: string; blockAttributes: string; unblockAttributes: string }
export const DEFAULT_FORM: ProfileForm = { blockType: 'engineStop', unblockType: 'engineResume', blockAttributes: '{}', unblockAttributes: '{}' };

export const formFromProfile = (profile: ModelProfile | null): ProfileForm => profile
  ? { blockType: profile.block.type, unblockType: profile.unblock.type, blockAttributes: JSON.stringify(profile.block.attributes || {}), unblockAttributes: JSON.stringify(profile.unblock.attributes || {}) }
  : { ...DEFAULT_FORM };

/** Converte o formulário no corpo da API; lança erro com texto legível se os atributos não forem um objeto JSON. */
export function formToBody(form: ProfileForm, approved: boolean) {
  const parse = (label: string, raw: string) => {
    let value: unknown;
    try { value = JSON.parse(raw || '{}'); } catch { throw new Error(`Atributos do ${label} não são um JSON válido.`); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Atributos do ${label} precisam ser um objeto JSON.`);
    return value as Record<string, unknown>;
  };
  return { approved, block: { type: form.blockType, attributes: parse('bloqueio', form.blockAttributes) }, unblock: { type: form.unblockType, attributes: parse('desbloqueio', form.unblockAttributes) } };
}

const sortKeys = (value: Record<string, unknown> = {}) => JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))));
/** O formulário ainda é exatamente o que está salvo? Só então "Homologar" é permitido. */
export function isSavedDraft(form: ProfileForm, profile: ModelProfile | null): boolean {
  if (!profile) return false;
  try {
    const body = formToBody(form, false);
    return body.block.type === profile.block.type && body.unblock.type === profile.unblock.type
      && sortKeys(body.block.attributes) === sortKeys(profile.block.attributes) && sortKeys(body.unblock.attributes) === sortKeys(profile.unblock.attributes);
  } catch { return false; }
}

export function filterModels(rows: ModelRow[], query: string, filter: ProfileFilter): ModelRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter(row => (filter === 'all' || profileStatus(row) === filter)
    && (!needle || `${row.manufacturer || ''} ${row.name || ''} ${row.protocol || ''} ${row.modelId}`.toLowerCase().includes(needle)));
}

export const trackersText = (count: number) => (count === 0 ? 'Nenhum rastreador' : count === 1 ? '1 rastreador' : `${count} rastreadores`);
