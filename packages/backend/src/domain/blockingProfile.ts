export interface ProfileCommand { type: string; attributes?: Record<string, unknown> }

/** Ordena as chaves para comparar atributos sem depender da ordem em que foram salvos. */
const canonical = (command?: ProfileCommand | null) => JSON.stringify({ type: command?.type ?? '', attributes: Object.fromEntries(Object.entries(command?.attributes ?? {}).sort(([a], [b]) => a.localeCompare(b))) });

/** Dois pares bloqueia/desbloqueia são o mesmo comando? Usado para só homologar o que já foi salvo como rascunho. */
export const sameBlockingCommands = (a: { block?: ProfileCommand | null; unblock?: ProfileCommand | null } | null | undefined, b: { block?: ProfileCommand | null; unblock?: ProfileCommand | null } | null | undefined) =>
  Boolean(a && b) && canonical(a!.block) === canonical(b!.block) && canonical(a!.unblock) === canonical(b!.unblock);

/** Tipos de comando que um perfil de bloqueio pode usar quando o Traccar não informa a lista do protocolo. */
export const FALLBACK_BLOCKING_TYPES = ['engineStop', 'engineResume', 'custom'];
