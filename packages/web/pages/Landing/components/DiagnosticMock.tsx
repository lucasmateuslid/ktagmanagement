import { Cpu, Link2Off, PackageSearch, Radio } from "lucide-react";

/** Exemplo ilustrativo do que o diagnóstico devolve. Números de mentirinha, marcados como tal. */
const STATS = [
  { icon: Radio, label: "Chips ativos", value: "1.500", level: 100, tone: "ok" },
  { icon: Link2Off, label: "Chip sem rastreador", value: "212", level: 14, tone: "warn" },
  { icon: Cpu, label: "Rastreador sem chip", value: "87", level: 6, tone: "warn" },
  { icon: PackageSearch, label: "Estoque parado", value: "164", level: 11, tone: "warn" },
] as const;

const LINES = [
  ["8955 •••• 4821", "sem rastreador"],
  ["8955 •••• 0937", "sem comunicar"],
  ["8955 •••• 7164", "estoque parado"],
] as const;

export default function DiagnosticMock() {
  return (
    <figure className="diag-mock" aria-label="Exemplo ilustrativo de relatório de diagnóstico">
      <div className="diag-mock__bar">
        <strong>Relatório de diagnóstico</strong>
        <span>Exemplo ilustrativo</span>
      </div>
      <ul className="diag-mock__stats">
        {STATS.map(({ icon: Icon, label, value, level, tone }, i) => (
          <li key={label} className={`is-${tone}`} style={{ "--i": i } as React.CSSProperties}>
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
            <b>{value}</b>
            <i style={{ "--level": `${level}%` } as React.CSSProperties} />
          </li>
        ))}
      </ul>
      <div className="diag-mock__lines">
        <span>LINHAS MARCADAS PARA REVISÃO</span>
        {LINES.map(([iccid, why], i) => (
          <p key={iccid} style={{ "--i": i + 4 } as React.CSSProperties}>
            <code>{iccid}</code>
            <em>{why}</em>
          </p>
        ))}
      </div>
    </figure>
  );
}
