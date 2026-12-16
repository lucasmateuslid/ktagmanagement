import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { Cpu, Flame, Link2Off, MapPin, PackageSearch, Radio, ShieldCheck, Tag, type LucideIcon } from "lucide-react";

/**
 * Anel de cards de vidro curvo em volta de um chip. Cada card é fatiado em tiras
 * verticais dispostas num cilindro (raio R), então ele entorta de verdade. Tudo é
 * renderizado como JSX (entra no HTML pré-renderizado) e a rotação é só CSS:
 * sem JS por frame. Os números são um exemplo ilustrativo, e a página diz isso.
 */
const R = 340;
const MAX_STEP = 6;
const RAD = Math.PI / 180;

type Tone = "ok" | "warn" | "dark" | "glass";
interface Panel {
  phi: number;
  arc: number;
  y: number;
  h: number;
  tone: Tone;
  icon?: LucideIcon;
  label?: string;
  value?: string;
  sub?: string;
}

const PANELS: Panel[] = [
  { phi: 0, arc: 44, y: 30, h: 92, tone: "ok", icon: Radio, label: "CHIPS ATIVOS", value: "1.500", sub: "linhas na base" },
  { phi: 45, arc: 44, y: 30, h: 92, tone: "warn", icon: Link2Off, label: "CHIP SEM VÍNCULO", value: "212", sub: "pagando sem veículo" },
  { phi: 90, arc: 44, y: 30, h: 92, tone: "ok", icon: MapPin, label: "PONTOS DE INTERESSE", value: "Mapeados", sub: "com o veículo a recuperar" },
  { phi: 135, arc: 44, y: 30, h: 92, tone: "warn", icon: Cpu, label: "SEM FUNCIONAR", value: "87", sub: "rastreadores parados" },
  { phi: 180, arc: 44, y: 30, h: 92, tone: "warn", icon: PackageSearch, label: "ESTOQUE PARADO", value: "164", sub: "chips na gaveta" },
  { phi: 225, arc: 44, y: 30, h: 92, tone: "ok", icon: Tag, label: "1 TAG RASTREIA", value: "Sem linha", sub: "sem mensalidade de chip" },
  { phi: 270, arc: 44, y: 30, h: 92, tone: "ok", icon: Flame, label: "PONTO DE CALOR", value: "Parou 3 h", sub: "onde o veículo fica" },
  { phi: 315, arc: 44, y: 30, h: 92, tone: "dark", icon: ShieldCheck, label: "RECUPERADO", value: "R$ 60 mil", sub: "veículo de volta" },
];

function PanelBody({ p, w }: { p: Panel; w: number }) {
  const Icon = p.icon;
  return (
    <div className={`op-pn op-pn--${p.tone}`} style={{ width: w, height: p.h }}>
      {Icon && (
        <>
          <i className="op-ico">
            <Icon size={17} strokeWidth={2.2} />
          </i>
          <span className="op-txt">
            <small>{p.label}</small>
            <b>{p.value}</b>
            <em>{p.sub}</em>
          </span>
        </>
      )}
    </div>
  );
}

function Strips({ p }: { p: Panel }) {
  const n = Math.ceil(p.arc / MAX_STEP);
  const d = p.arc / n;
  const w = R * p.arc * RAD;
  const slice = w / n;
  const chord = 2 * R * Math.sin((d * RAD) / 2) + 1.2;
  return (
    <div className="op-pnl">
      {Array.from({ length: n }, (_, i) => {
        const a = p.phi - p.arc / 2 + d * (i + 0.5);
        return (
          <div
            key={i}
            className="op-st"
            style={{
              width: chord,
              height: p.h,
              left: -chord / 2,
              top: p.y - p.h / 2,
              transform: `rotateY(${a.toFixed(3)}deg) translateZ(${(R * Math.cos((d * RAD) / 2)).toFixed(2)}px)`,
            }}
          >
            <div style={{ position: "absolute", top: 0, left: -(i * slice) - (chord - slice) / 2 }}>
              <PanelBody p={p} w={w} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// useLayoutEffect avisa no servidor (pré-render); no navegador mede antes de pintar.
const useIso = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export default function OrbitScene() {
  const box = useRef<HTMLDivElement>(null);

  // O palco tem 900px de desenho; a escala segue a largura (mínimo 0,62 para o texto não sumir no celular).
  useIso(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => {
      const s = Math.min(0.86, Math.max(0.62, e.contentRect.width / 900));
      el.style.setProperty("--op-s", s.toFixed(3));
    });
    ro.observe(el);
    // Fora da tela, a órbita pausa: nada de GPU gasta à toa.
    const io = new IntersectionObserver(([en]) => el.classList.toggle("is-paused", !en?.isIntersecting));
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return (
    <div className="op-scene" ref={box} aria-hidden="true" data-recovery>
      <div className="op-stage">
        <div className="op-core">
          <span className="op-halo" />
          <svg viewBox="0 0 200 244" className="op-chip">
            <defs>
              <radialGradient id="op-heat">
                <stop offset="0" stopColor="#f59e0b" stopOpacity=".95" />
                <stop offset=".45" stopColor="#f59e0b" stopOpacity=".38" />
                <stop offset="1" stopColor="#f59e0b" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect x="1" y="1" width="198" height="242" rx="26" fill="#09090b" stroke="#f59e0b" strokeOpacity=".5" />
            <circle cx="62" cy="168" r="40" fill="url(#op-heat)" />
            <circle cx="132" cy="84" r="52" fill="url(#op-heat)" className="op-heat" />
            <circle cx="140" cy="176" r="30" fill="url(#op-heat)" />
            <circle cx="62" cy="168" r="4" fill="#fde68a" />
            <circle cx="140" cy="176" r="4" fill="#fde68a" />
            <circle cx="132" cy="84" r="9" fill="#fff" stroke="#f59e0b" strokeWidth="4" className="op-led" />
          </svg>
        </div>
        <div className="op-ringwrap">
          <div className="op-path" />
          <div className="op-orb">
            <div className="op-spin">
              {PANELS.map((p) => (
                <Strips key={p.phi} p={p} />
              ))}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
