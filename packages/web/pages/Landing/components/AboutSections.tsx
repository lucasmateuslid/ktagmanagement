import { Eye, Gem, Play, Target } from "lucide-react";
import { CtaButton } from "./SalesSections";

const stagger = (i: number) => ({ "--d": `${i * 90}ms` }) as React.CSSProperties;

/** URL do vídeo institucional. Vazia = mostra o espaço reservado. Pôster opcional em ABOUT_VIDEO_POSTER. */
export const ABOUT_VIDEO_URL = "";
export const ABOUT_VIDEO_POSTER = "";

/** Números informados pelo Lucas. `pending` marca o que ainda precisa ser preenchido (não inventar). */
const STATS = [
  { value: "+12 mil", label: "veículos monitorados pelos nossos clientes", pending: false },
  { value: "+500 mil", label: "reais em veículos recuperados", pending: false },
  { value: "+00", label: "empresas atendidas", pending: true },
] as const;

export function ProofBar() {
  return (
    <section className="proof-bar" aria-label="Números do Monitora 360">
      <div className="sales-shell">
        <ul>
          {STATS.map(({ value, label, pending }, i) => (
            <li key={label} data-reveal style={stagger(i)} className={pending ? "is-pending" : undefined}>
              <strong>{value}</strong>
              <span>{label}</span>
              {pending && <em>PREENCHER NÚMERO REAL</em>}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function AboutSection() {
  const pillars = [
    {
      icon: Target,
      title: "Missão",
      text: "Ajudar empresas de rastreamento e proteção veicular a rastrear mais, recuperar veículos e fortalecer a operação com tecnologia que faz sentido.",
    },
    {
      icon: Eye,
      title: "Visão",
      text: "Ser a plataforma de referência de quem opera rastreamento e proteção veicular no Brasil.",
    },
    {
      icon: Gem,
      title: "Valores",
      text: "Seriedade com a operação do cliente, tecnologia que resolve problema real, clareza nos custos e proximidade no atendimento.",
    },
  ];
  return (
    <section id="quem-somos" className="sales-section about-section" aria-labelledby="about-title">
      <div className="sales-shell">
        <div className="about-grid">
          <div className="about-copy" data-reveal>
            <h2 id="about-title">Quem somos</h2>
            <p>
              O Monitora 360 é da 2A Soluções, de Natal, no Rio Grande do Norte.
              Nasceu de dentro da operação de rastreamento, para resolver o que
              uma empresa do setor enfrenta no dia a dia.
            </p>
            <p>
              Hoje, os nossos clientes juntos monitoram mais de 12 mil veículos,
              e a operação já ajudou a recuperar mais de meio milhão de reais em
              veículos.
            </p>
            <p>
              Seguimos o mesmo caminho: tecnologia que faz sentido para a sua
              operação, feita para rastrear veículos e ajudar a sua empresa a
              crescer.
            </p>
            <CtaButton>Falar com a equipe</CtaButton>
          </div>
          <div className="about-video" data-reveal style={stagger(1)}>
            {ABOUT_VIDEO_URL ? (
              <video controls preload="none" poster={ABOUT_VIDEO_POSTER || undefined} src={ABOUT_VIDEO_URL} />
            ) : (
              <div className="about-video__slot" role="img" aria-label="Espaço reservado para o vídeo institucional">
                <span>
                  <Play size={28} aria-hidden="true" />
                </span>
                <strong>Vídeo institucional</strong>
                <small>EM BREVE</small>
              </div>
            )}
          </div>
        </div>
        <ul className="about-pillars">
          {pillars.map(({ icon: Icon, title, text }, i) => (
            <li key={title} data-reveal style={stagger(i)}>
              <Icon size={26} strokeWidth={1.5} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
