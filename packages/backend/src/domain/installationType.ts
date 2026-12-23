export type InstallationTypeAfterTagRemoval = 'tracker_only' | 'tag_only';

/**
 * Tipo de instalação do veículo depois que a tag sai dele: com rastreador
 * vinculado sobra só o rastreador; sem ele, mantém o valor histórico `tag_only`.
 */
export function installationTypeAfterTagRemoval(trackerId: unknown): InstallationTypeAfterTagRemoval {
  return trackerId ? 'tracker_only' : 'tag_only';
}
