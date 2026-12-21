import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Boxes,
  Cpu,
  Link2Off,
  Wrench,
  ShieldAlert,
  QrCode,
  Palette,
  KanbanSquare,
  Flame,
  FileBarChart,
  MapPinned,
  Package,
  PackageSearch,
  Plug,
  Radar,
  Receipt,
  ShieldCheck,
  Tag,
  TrendingUp,
  WalletCards,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import type { OperationMode } from "../modes";

const stagger = (i: number) => ({ "--d": `${i * 90}ms` }) as React.CSSProperties;

export function CtaButton({ children }: { children: React.ReactNode }) {
  return (
    <Button asChild className="sales-button" size="lg">
      <a href="#demonstracao">
        {children} <ArrowUpRight size={18} />
      </a>
    </Button>
  );
}

export function ReferenceCompanies() {
  const featured = [
    { src: "/brand/clients/lock.png", name: "Lock", alt: "Logo da Lock Proteção Veicular", w: 160, h: 94, tone: "color" },
    { src: "/brand/clients/mercosul.png", name: "Mercosul", alt: "Logo da Mercosul Proteção Veicular", w: 420, h: 201, tone: "color" },
    { src: "/brand/clients/previna.png", name: "Previna", alt: "Logo da Previna Proteção Veicular", w: 116, h: 59, tone: "color" },
    { src: "/brand/clients/alo.png", name: "Alô Rastreamento", alt: "Logo da Alô Rastreamento", w: 420, h: 295, tone: "color" },
    { src: "/brand/clients/inovar.png", name: "Inovar", alt: "Logo da Inovar Associação de Proteção Patrimonial Mutualista", w: 384, h: 222, tone: "color" },
  ];
  return (
    <section className="references-section" aria-labelledby="references-title">
      <div className="sales-shell references-inner" data-reveal>
        <h2 id="references-title" className="references-proof">
          Associações de proteção que já rodam o Monitora 360
        </h2>
      </div>
      <div className="sales-shell">
        <div className="refs-band" data-reveal>
          <ul className="refs-track" aria-label="Associações que usam o Monitora 360">
            {[0, 1].map((half) =>
              [...featured, ...featured].map((company, i) => {
                const hidden = half === 1 || i >= featured.length;
                return (
                  <li key={`${half}-${i}`} className="refs-item" aria-hidden={hidden ? true : undefined}>
                    <img
                      className={`refs-logo refs-logo--${company.tone}`}
                      src={company.src}
                      alt={hidden ? "" : company.alt}
                      width={company.w}
                      height={company.h}
                      loading="lazy"
                      decoding="async"
                    />
                  </li>
                );
              }),
            )}
          </ul>
        </div>
      </div>
      <div className="sales-shell references-inner">
        <ol className="proof-flow" aria-label="Como a integração funciona">
          <li>
            <strong>SGA da associação</strong>
            <span>base de associados e veículos</span>
          </li>
          <li>
            <strong>Monitora 360</strong>
            <span>cruza chips, rastreadores e estoque</span>
          </li>
          <li>
            <strong>Relatório de diagnóstico</strong>
            <span>o que está parado, linha por linha</span>
          </li>
        </ol>
      </div>
    </section>
  );
}

export function ProblemSection() {
  const items = [
    {
      icon: Link2Off,
      title: "Chip sem rastreador.",
      text: "Você paga a linha todo mês. O equipamento nunca foi instalado ou já saiu de campo.",
    },
    {
      icon: Cpu,
      title: "Rastreador sem funcionar.",
      text: "Veículo na rua, equipamento mudo. Sem comunicação não existe proteção.",
    },
    {
      icon: PackageSearch,
      title: "Rastreador ocioso na gaveta.",
      text: "Equipamento parado no estoque enquanto a compra do próximo já foi feita.",
    },
  ];
  return (
    <section id="problema" className="sales-section problem-section">
      <div className="sales-shell">
        <div className="section-heading" data-reveal>
          <h2>
            O prejuízo não aparece no relatório.
            <br />
            <span>Aparece na fatura.</span>
          </h2>
          <p>
            Chip pago sem uso, rastreador que não funciona, veículo que ninguém recupera.
            Cada um custa todo mês, e quase ninguém enxerga até fechar o caixa.
          </p>
        </div>
        <div className="problem-grid">
          {items.map(({ icon: Icon, title, text }, i) => (
            <article key={title} data-reveal style={stagger(i)}>
              <Icon size={26} />
              <h3>{title}</h3>
              <p>{text}</p>
              {i === 0 && (
                <p className="problem-flag" aria-hidden="true">
                  <code>8955 •••• 4821</code>
                  <em>sem rastreador</em>
                </p>
              )}
            </article>
          ))}
        </div>
        <div className="section-cta" data-reveal>
          <CtaButton>Quero achar o desperdício da minha operação</CtaButton>
        </div>
      </div>
    </section>
  );
}

export function TagsSection() {
  const items = [
    {
      icon: Tag,
      title: "Ainda não usa tags? Comece sem complicar.",
      text: "A tag entra na mesma tela dos chips, rastreadores e veículos. Onde ela atende, você troca uma linha paga por uma tag.",
    },
    {
      icon: Receipt,
      title: "Paga caro para mantê-las? Veja onde cortar.",
      text: "O diagnóstico lista cada tag e cada linha ativa e mostra o que custa mais do que deveria, antes da próxima fatura.",
    },
    {
      icon: MapPinned,
      title: "Veículo levado, caminho de volta.",
      text: "Marcou como roubado, o sistema mapeia pontos de interesse e cria pontos de calor onde ele fica parado.",
    },
  ];
  return (
    <section id="tags" className="sales-section tags-section" aria-labelledby="tags-title">
      <div className="sales-shell">
        <div className="section-heading" data-reveal>
          <h2 id="tags-title">
            Sua empresa ainda não usa tags?
            <br />
            Ou paga caro demais para mantê-las?
            <br />
            <span>Nós temos a solução.</span>
          </h2>
          <p>
            A tag rastreia o veículo sem depender de uma linha de chip com
            mensalidade. Com o Monitora 360 você coloca tags na operação, controla
            cada uma no mesmo sistema e para de pagar por cobertura que não usa.
          </p>
        </div>
        <div className="tags-layout">
          <div className="tags-proof" data-reveal>
            <strong>Mais de meio milhão de reais</strong>
            <span>em veículos recuperados com tags e Monitora 360.</span>
            <small>A cobertura depende do modelo e do local. Confirmamos no diagnóstico.</small>
          </div>
          <ul className="tags-list">
            {items.map(({ icon: Icon, title, text }, i) => (
              <li key={title} data-reveal style={stagger(i)}>
                <Icon size={24} aria-hidden="true" />
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="section-cta" data-reveal>
          <CtaButton>Quero o diagnóstico grátis das minhas tags</CtaButton>
        </div>
      </div>
    </section>
  );
}

export function DifferentialsSection() {
  const items = [
    {
      icon: ShieldAlert,
      title: "Centro de Segurança",
      text: "Sinistros, consulta de veículos e inteligência de recuperação reunidos em uma única tela.",
    },
    {
      icon: Flame,
      title: "Pontos de calor",
      text: "Com o veículo marcado como roubado, o sistema mapeia pontos de interesse e mostra onde ele fica parado.",
    },
    {
      icon: KanbanSquare,
      title: "Central de agendamentos",
      text: "Instalações, manutenções e retiradas em quadro Kanban, com status e responsável de cada serviço.",
    },
    {
      icon: Wrench,
      title: "Gestão de técnicos",
      text: "Escalas, regiões, valores e financeiro da equipe externa, sem procurar técnico no WhatsApp.",
    },
    {
      icon: Palette,
      title: "A sua marca",
      text: "White-label por subdomínio: cada empresa com a sua logo, o seu nome e as suas cores.",
    },
    {
      icon: Boxes,
      title: "Estoque conectado",
      text: "Cada rastreador, chip e tag com status e vínculo, do estoque até o veículo.",
    },
    {
      icon: QrCode,
      title: "Mensalidade com Pix",
      text: "Cobrança da mensalidade por Pix, boleto ou cartão, direto pela plataforma.",
    },
    {
      icon: FileBarChart,
      title: "Relatórios e auditoria",
      text: "Relatórios da operação e trilha de auditoria de quem fez o quê.",
    },
  ];
  return (
    <section id="diferenciais" className="sales-section diff-section" aria-labelledby="diff-title">
      <div className="sales-shell">
        <div className="diff-heading" data-reveal>
          <span className="diff-heading__ghost" aria-hidden="true">Nossos diferenciais</span>
          <h2 id="diff-title">Nossos diferenciais</h2>
        </div>
        <ul className="diff-grid">
          {items.map(({ icon: Icon, title, text }, i) => (
            <li key={title} data-reveal style={stagger(i % 4)}>
              <Icon size={30} strokeWidth={1.5} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
        <div className="section-cta" data-reveal>
          <CtaButton>Quero conhecer na prática</CtaButton>
        </div>
      </div>
    </section>
  );
}

export function GrowthSection() {
  const items = [
    {
      icon: WalletCards,
      title: "Linha paga, sem rastreador.",
      text: "Cruzamos chip, equipamento e veículo e listamos o que está sem vínculo antes da próxima fatura.",
    },
    {
      icon: Package,
      title: "Estoque que já foi comprado.",
      text: "Mostramos o que está disponível e onde foi parar cada equipamento, antes de você comprar outro.",
    },
    {
      icon: ShieldCheck,
      title: "Recuperação com pontos de calor.",
      text: "Marcou o veículo como roubado, o sistema mapeia pontos de interesse, vê onde ele fica parado e cria pontos de calor. Uma recuperação já pode pagar o sistema.",
    },
    {
      icon: TrendingUp,
      title: "Tag no lugar da linha.",
      text: "Onde uma só tag já rastreia o veículo, você deixa de pagar a mensalidade de uma linha e economiza todo mês.",
    },
  ];
  return (
    <section className="sales-section growth-section">
      <div className="sales-shell growth-layout">
        <div data-reveal>
          <h2>
            O desperdício tem nome,
            <br />
            <span>número de série e dono.</span>
          </h2>
          <p>O diagnóstico põe cada chip, rastreador, tag e veículo no mesmo relatório. O que está parado deixa de ser mistério e o que foi levado ganha um caminho de volta.</p>
        </div>
        <div className="growth-items">
          {items.map(({ icon: Icon, title, text }, i) => (
            <article key={title} data-reveal style={stagger(i)}>
              <span className="growth-index">0{i + 1}</span>
              <Icon size={23} />
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function OperationModes({
  mode,
  onModeChange,
}: {
  mode: OperationMode;
  onModeChange: (mode: OperationMode) => void;
}) {
  const cards = [
    {
      id: "integrated" as const,
      icon: Plug,
      tag: "MODO 01",
      title: "Já tem sistema? Conecte.",
      text: "Integre sua plataforma ao Monitora 360 e controle chips, rastreadores, estoque e ocorrências de roubo sem trocar nada do que funciona.",
      from: "Seu sistema",
      cta: "Quero integrar minha operação",
    },
    {
      id: "standalone" as const,
      icon: Radar,
      tag: "MODO 02",
      title: "Não tem? Comece completo.",
      text: "Use o Monitora 360 como sua central de rastreamento, com localização, histórico e gestão dos ativos no mesmo ambiente.",
      from: "Seus rastreadores",
      cta: "Quero minha central completa",
    },
  ];
  return (
    <section id="modos" className="sales-section modes-section">
      <div className="sales-shell">
        <div className="section-heading" data-reveal>
          <h2>
            Por onde a gente começa? Escolha o seu ponto de partida.
          </h2>
          <p>A proposta exclusiva nasce dele. Sua escolha já vai na mensagem do formulário.</p>
        </div>
        <div className="mode-grid">
          {cards.map(({ id, icon: Icon, tag, title, text, from, cta }, i) => (
            <button
              key={id}
              type="button"
              data-reveal
              style={stagger(i)}
              className={`mode-card ${mode === id ? "is-selected" : ""}`}
              aria-pressed={mode === id}
              onClick={() => onModeChange(id)}
            >
              <div className="mode-card__top">
                <Icon size={25} />
                <span>
                  {mode === id ? (
                    <>
                      <Check size={13} /> SELECIONADO
                    </>
                  ) : (
                    tag
                  )}
                </span>
              </div>
              <h3>{title}</h3>
              <p>{text}</p>
              <div className="mode-flow">
                <span>{from}</span>
                <ArrowRight size={16} />
                <strong>Monitora 360</strong>
              </div>
              <span className="mode-card__footer">
                {cta} <ArrowUpRight size={18} />
              </span>
            </button>
          ))}
        </div>
        <div className="integration-strip" data-reveal>
          <span>CONEXÕES PARA SUA OPERAÇÃO</span>
          <strong>SGA</strong>
          <strong>Ileva</strong>
          <strong>Rastrosystem</strong>
          <strong>RedeVeiculos</strong>
          <strong>Siprov</strong>
          <small>Compatibilidade e escopo validados na implantação.</small>
        </div>
      </div>
    </section>
  );
}

export function DiagnosticSteps() {
  const steps = [
    {
      title: "Você conta como opera.",
      text: "Sistema atual, tamanho da base, chips e equipamentos. Uma conversa objetiva, sem formulário interminável.",
    },
    {
      title: "Nós mapeamos o que está parado.",
      text: "Cruzamos chips, rastreadores e estoque para mostrar onde a operação perde dinheiro.",
    },
    {
      title: "Você recebe a proposta exclusiva.",
      text: "Integrações, implantação e escopo desenhados para a sua empresa, não para uma tabela.",
    },
  ];
  return (
    <section id="diagnostico" className="sales-section diagnostic-section">
      <div className="sales-shell">
        <div className="section-heading" data-reveal>
          <h2>
            Um diagnóstico.
            <br />
            <span>Uma proposta só sua.</span>
          </h2>
          <p>
            Não existe tabela genérica. Cada operação tem base, sistemas e
            equipamentos diferentes, então a proposta nasce da sua.
          </p>
        </div>
        <ol className="diagnostic-steps">
          {steps.map(({ title, text }, i) => (
            <li key={title} data-reveal style={stagger(i)}>
              <span>0{i + 1}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <div className="section-cta" data-reveal>
          <CtaButton>Quero começar pelo diagnóstico</CtaButton>
        </div>
      </div>
    </section>
  );
}

export const FAQS = [
  [
    "Quanto custa?",
    "Não trabalhamos com tabela. Depois do diagnóstico você recebe uma proposta montada para a sua base, os seus sistemas e os seus equipamentos. O diagnóstico é grátis e não gera cobrança nem contratação automática.",
  ],
  [
    "Preciso abandonar meu sistema de rastreamento?",
    "Não. O Monitora 360 pode funcionar como uma camada de gestão integrada à sua plataforma atual. Há integrações com SGA, Ileva, Rastrosystem, RedeVeiculos e Siprov; compatibilidade e escopo de cada conexão são avaliados com nossa equipe.",
  ],
  [
    "Também posso usar o Monitora 360 para rastrear?",
    "Sim. Você pode usá-lo como sua central de rastreamento, com mapa, localização e histórico, além da gestão operacional. A conexão depende dos modelos, protocolos e serviços compatíveis com seus equipamentos.",
  ],
  [
    "Como o sistema ajuda a reduzir custos?",
    "Ele dá visibilidade sobre chips sem vínculo, equipamentos disponíveis e processos dispersos. Assim sua equipe revisa linhas ociosas, aproveita o estoque e reduz retrabalho. A economia efetiva depende do cenário da sua operação.",
  ],
  [
    "Como a tag economiza e ajuda a recuperar veículos?",
    "A tag rastreia o veículo sem depender de uma linha com mensalidade de chip, então onde ela atende você troca linha paga por tag. Com o veículo marcado como roubado, o sistema mapeia pontos de interesse e cria pontos de calor onde ele fica parado, o que ajuda a equipe a chegar até ele. A cobertura depende do modelo e do local, e a gente confirma isso no diagnóstico.",
  ],
  [
    "O que preciso levar para o diagnóstico?",
    "Só a conversa: qual sistema você usa hoje, o tamanho aproximado da base e como controla chips e equipamentos. O resto a gente levanta junto.",
  ],
  [
    "Como funciona a gestão de roubos e recuperações?",
    "Você marca o veículo como roubado ou a recuperar. O sistema passa a mapear pontos de interesse, verifica onde o veículo fica parado e cria pontos de calor, além de organizar as ocorrências, o histórico e o status de recuperação. A plataforma apoia o acompanhamento da equipe; a execução do atendimento e das ações de recuperação continua sob responsabilidade da operação.",
  ],
];

export function SalesFAQ() {
  return (
    <section id="faq" className="sales-section faq-section">
      <div className="sales-shell faq-layout">
        <div className="section-heading" data-reveal>
          <h2>
            Dúvida boa vira diagnóstico.
          </h2>
          <a className="sales-text-link" href="#demonstracao">
            Falar com um especialista <ArrowUpRight size={17} />
          </a>
        </div>
        <div className="sales-faq-list" data-reveal>
          {FAQS.map(([question, answer]) => (
            <details key={question}>
              <summary>
                {question}
                <ChevronDown size={18} />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
