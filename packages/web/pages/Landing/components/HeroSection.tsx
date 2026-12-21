import { useEffect, useState } from "react";
import { ArrowDown, ArrowUpRight, Check } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { HEADLINES, headlineFromSearch } from "../headline";

const SPOTS = [
  { x: 150, y: 190, r: 78, label: "Local recorrente", sub: "ponto de interesse" },
  { x: 330, y: 84, r: 66, label: "Parou 3 h", sub: "ponto de calor" },
  { x: 470, y: 176, r: 104, label: "Fica parado aqui", sub: "ponto de calor" },
] as const;

/** Mapa de exemplo: o que o sistema faz de verdade (pontos de interesse, onde para, pontos de calor). */
function HeroMap() {
  return (
    <figure className="hero-map">
      <svg viewBox="0 0 620 300" role="img" aria-label="Exemplo de mapa com pontos de interesse e pontos de calor onde o veículo roubado fica parado">
        <defs>
          <pattern id="hm-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0H0V40" fill="none" stroke="#27272a" strokeWidth="1" />
          </pattern>
          <radialGradient id="hm-heat">
            <stop offset="0" stopColor="#f59e0b" stopOpacity=".95" />
            <stop offset=".45" stopColor="#f59e0b" stopOpacity=".4" />
            <stop offset="1" stopColor="#f59e0b" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="620" height="300" rx="22" fill="#111113" />
        <rect width="620" height="300" rx="22" fill="url(#hm-grid)" />
        <path d="M0 210 C140 180 260 240 620 90" fill="none" stroke="#1f1f23" strokeWidth="14" />
        <path d="M200 0 C220 110 250 200 220 300" fill="none" stroke="#1f1f23" strokeWidth="10" />
        <path d="M150 190 C210 150 270 100 330 84 S 450 130 470 176" fill="none" stroke="#f59e0b" strokeOpacity=".8" strokeWidth="3" strokeLinecap="round" className="hero-map__link" />
        {SPOTS.map((s) => (
          <circle key={`h${s.label}`} cx={s.x} cy={s.y} r={s.r} fill="url(#hm-heat)" className="hero-map__heat" />
        ))}
        {SPOTS.map((s) => (
          <g key={s.label}>
            <circle cx={s.x} cy={s.y} r="5" fill="#fde68a" />
            <g transform={`translate(${s.x > 400 ? s.x - 148 : s.x + 14} ${s.y - 50})`}>
              <rect width="134" height="38" rx="10" fill="#18181b" stroke="#3f3f46" />
              <text x="12" y="16" fill="#fafafa" fontSize="12" fontWeight="700">{s.label}</text>
              <text x="12" y="30" fill="#a1a1aa" fontSize="10.5">{s.sub}</text>
            </g>
          </g>
        ))}
        <circle cx="470" cy="176" r="9" fill="#fff" stroke="#f59e0b" strokeWidth="4" className="hero-map__car" />
      </svg>
      <figcaption>VEÍCULO A RECUPERAR · EXEMPLO ILUSTRATIVO</figcaption>
    </figure>
  );
}

export default function HeroSection() {
  // Lê ?titulo=N só no navegador, para o HTML pré-renderizado ficar sempre na opção 1.
  const [headline, setHeadline] = useState<(typeof HEADLINES)[number]>(HEADLINES[0]);
  useEffect(() => setHeadline(headlineFromSearch(window.location.search)), []);
  return (
    <section id="topo" className="orbit-hero">
      <div className="sales-shell">
        <div className="orbit-hero__copy">
          <h1>
            {headline.title} <span>{headline.accent}</span>
          </h1>
          <p>{headline.text}</p>
          <div className="hero-actions">
            <Button asChild className="sales-button" size="lg">
              <a href="#demonstracao">
                Quero o diagnóstico grátis da minha operação{" "}
                <ArrowUpRight size={18} />
              </a>
            </Button>
            <a className="sales-text-link" href="#como-funciona">
              Ver como o diagnóstico funciona <ArrowDown size={16} />
            </a>
          </div>
          <div className="hero-checks">
            <span>
              <Check size={14} /> Sem trocar o sistema que você já usa
            </span>
            <span>
              <Check size={14} /> Proposta exclusiva, não tabela de preço
            </span>
          </div>
        </div>
      </div>
      <HeroMap />
    </section>
  );
}
