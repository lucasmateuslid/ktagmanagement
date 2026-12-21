/**
 * Opções de título e subtítulo da hero. A opção 1 é a padrão (também no HTML pré-renderizado).
 * Para comparar no navegador: /landing?titulo=2 ou ?titulo=3. Remover o seletor depois da escolha.
 */
export const HEADLINES = [
  {
    title: "Feito para recuperar veículos.",
    accent: "Pensado para fortalecer a sua operação.",
    text: "O Monitora 360 nasceu para ajudar na recuperação de veículos e, junto com ela, ajuda a sua empresa a crescer com tecnologia que faz sentido para a operação.",
  },
  {
    title: "Monitorar para recuperar.",
    accent: "Veículos e a sua empresa.",
    text: "Feito para ajudar na recuperação de veículos. E, com ela, a sua empresa também se recupera e cresce com a tecnologia certa para a sua operação.",
  },
  {
    title: "Feito para monitorar. Pronto para recuperar.",
    accent: "E para ajudar a sua empresa a crescer.",
    text: "O Monitora 360 foi criado para a recuperação de veículos e leva à sua operação só a tecnologia que faz sentido para ela.",
  },
] as const;

export function headlineFromSearch(search: string) {
  const n = Number(new URLSearchParams(search).get("titulo"));
  return HEADLINES[Number.isInteger(n) && n >= 1 && n <= HEADLINES.length ? n - 1 : 0];
}
