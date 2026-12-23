/**
 * Prepara um patch para `updateDoc`: `undefined` vira o sentinela de exclusão (`deleteField()`), porque o
 * Firestore está configurado com `ignoreUndefinedProperties` e simplesmente ignoraria o campo limpo.
 * `null` é mantido como valor.
 */
export function toFirestorePatch(patch: Record<string, unknown>, deleteSentinel: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    out[key] = value === undefined ? deleteSentinel : value;
  }
  return out;
}
