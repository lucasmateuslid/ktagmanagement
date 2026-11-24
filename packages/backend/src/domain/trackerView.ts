import type { ManagedTracker, PublicTracker } from '@ktag/shared';

/** Remove a senha de qualquer resposta de equipamento e expõe só `hasPassword`. */
export function presentTracker<T extends Partial<ManagedTracker>>(tracker: T): Omit<T, 'password'> & { hasPassword: boolean } {
  const { password, ...rest } = tracker;
  return { ...rest, hasPassword: tracker.hasPassword === true || (typeof password === 'string' && password.length > 0) };
}
export type { PublicTracker };

/** Documento de equipamento com a senha legada (campo `password`) que precisa migrar para `tracker_secrets`. */
export const hasLegacyPassword = (tracker: Partial<ManagedTracker>): boolean => typeof tracker.password === 'string' && tracker.password.length > 0;
