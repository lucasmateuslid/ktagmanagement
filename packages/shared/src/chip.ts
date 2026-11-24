/** ICCID: somente dígitos, 18 a 22 (SIMs brasileiros costumam ter 19 ou 20). */
export const normalizeIccid = (value: unknown): string => String(value ?? '').replace(/\D/g, '');
export const isValidIccid = (value: unknown): boolean => /^\d{18,22}$/.test(normalizeIccid(value));
