import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Cpu,
  Link2Off,
  Package,
  PackageSearch,
  Plug,
  Radar,
  ShieldCheck,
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
    {
      src: "/brand/clients/lock.png",
      name: "Lock",
      category: "Proteção Veicular",
      alt: "Logo da Lock Proteção Veicular",
    },
    {
      src: "/brand/clients/mercosul.jpg",
      name: "Mercosul",
      category: "Proteção Veicular",
      alt: "Logo da Mercosul Proteção Veicular",
    },
  ];
  const others = [
    { initials: "A", name: "Alô", category: "Rastreamento" },
    { initials: "P", name: "Previna", category: "Associação de Benefícios" },
    { initials: "I", name: "Inovar", category: "Associação de Benefícios" },
  ];
  return (
    <section className="references-section" aria-labelledby="references-title">
      <div className="sales-shell" data-reveal>
        <p className="references-proof">
          Integração já em produção com Lock Proteção Veicular e Mercosul
          Proteção Veicular
        </p>
        <h2 id="references-title">EMPRESAS DE REFERÊNCIA</h2>
        <div className="reference-companies">
          {featured.map((company) => (
            <div
              key={company.name}
              className="reference-company reference-company--logo"
            >
              <img
                src={company.src}
                alt={company.alt}
                width={56}
                height={56}
                loading="lazy"
              />
              <div>
                <strong>{company.name}</strong>
                <small>{company.category}</small>
              </div>
            </div>
          ))}
          {others.map((company) => (
            <div key={company.name} className="reference-company">
              <span aria-hidden="true">{company.initials}</span>
              <div>
                <strong>{company.name}</strong>
                <small>{company.category}</small>
              </div>
            </div>
          ))}
        </div>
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
      title: "Rastreador sem chip.",
      text: "Veículo na rua, equipamento mudo. Sem comunicação não existe proteção.",
    },
    {
      icon: PackageSearch,
      title: "Estoque que ninguém acha.",
      text: "Rastreador parado na prateleira enquanto a compra do próximo já foi feita.",
    },
  ];
  return (
    <section id="problema" className="sales-section problem-section">
      <div className="sales-shell">
        <div className="section-heading" data-reveal>
          <span className="sales-kicker">O PROBLEMA QUE NINGUÉM AUDITA</span>
          <h2>
            Chip parado não aparece no relatório.
            <br />
            <span>Aparece na fatura.</span>
          </h2>
          <p>
            Linha ativa sem uso, equipamento sem vínculo, estoque esquecido.
            Cada um custa todo mês, e quase ninguém enxerga até fechar o caixa.
          </p>
        </div>
        <div className="problem-grid">
          {items.map(({ icon: Icon, title, text }, i) => (
            <article key={title} data-reveal style={stagger(i)}>
              <Icon size={26} />
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
        <div className="section-cta" data-reveal>
          <CtaButton>Quero achar meus chips parados</CtaButton>
        </div>
      </div>
    </section>
  );
}

export function CtaBand() {
  return (
    <section className="cta-band" aria-labelledby="cta-band-title">
      <div className="sales-shell cta-band__inner" data-reveal>
        <div>
          <h2 id="cta-band-title">Seus chips não vão se auditar sozinhos.</h2>
          <p>
            Conte como sua operação funciona. Devolvemos o mapa do que está
            parado e uma proposta feita só para a sua empresa.
          </p>
        </div>
        <CtaButton>Quero o diagnóstico grátis dos meus chips</CtaButton>
      </div>
    </section>
  );
}

export function GrowthSection() {
  const items = [
    {
      icon: WalletCards,
      title: "Ache cada linha ociosa.",
      text: "Cruze chips, rastreadores e veículos e veja o que está sem vínculo antes da próxima fatura.",
    },
    {
      icon: Package,
      title: "Faça o estoque render.",
      text: "Saiba o que está disponível e para onde foi cada equipamento antes de comprar mais.",
    },
    {
      icon: ShieldCheck,
      title: "Trate roubo com contexto.",
      text: "Localização, ocorrência e recuperação no mesmo lugar para a equipe agir rápido.",
    },
    {
      icon: TrendingUp,
      title: "Cresça sem inchar a operação.",
      text: "Menos retrabalho e menos planilha para atender uma base maior com a mesma equipe.",
    },
  ];
  return (
    <section className="sales-section growth-section">
      <div className="sales-shell growth-layout">
        <div data-reveal>
          <span className="sales-kicker">O QUE VOCÊ GANHA</span>
          <h2>
            Corte o desperdício.
            <br />
            <span>Use o fôlego para crescer.</span>
          </h2>
          <p>Proteger mais começa por usar melhor o que sua empresa já paga.</p>
          <CtaButton>Quero meu diagnóstico</CtaButton>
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
          <span className="sales-kicker">DO JEITO QUE SUA OPERAÇÃO É</span>
          <h2>
            Dois caminhos.
            <br />
            <span>Nenhum começa do zero.</span>
          </h2>
          <p>Escolha o ponto de partida. A proposta nasce dele.</p>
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
          <span className="sales-kicker">DIAGNÓSTICO CONSULTIVO</span>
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

const FAQS = [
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
    "O que preciso levar para o diagnóstico?",
    "Só a conversa: qual sistema você usa hoje, o tamanho aproximado da base e como controla chips e equipamentos. O resto a gente levanta junto.",
  ],
  [
    "Como funciona a gestão de roubos e recuperações?",
    "Você organiza as ocorrências, os veículos envolvidos, o histórico e o status de recuperação. A plataforma apoia o acompanhamento da equipe; a execução do atendimento e das ações de recuperação continua sob responsabilidade da operação.",
  ],
];

export function SalesFAQ() {
  return (
    <section id="faq" className="sales-section faq-section">
      <div className="sales-shell faq-layout">
        <div className="section-heading" data-reveal>
          <span className="sales-kicker">SEM ENROLAÇÃO</span>
          <h2>
            Dúvida boa
            <br />
            <span>vira diagnóstico.</span>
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
