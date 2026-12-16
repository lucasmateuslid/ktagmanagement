import { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";

/**
 * Cena presa ao scroll: o veículo é marcado como roubado, o sistema mapeia pontos de
 * interesse, vê onde ele fica parado e cria pontos de calor; cada veículo recuperado
 * entra na soma. Valores ilustrativos.
 */
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const gentle = (t: number) => t * t * (3 - 2 * t);
const win = (p: number, a: number, b: number) => gentle(clamp((p - a) / (b - a)));

const VEHICLE = { x: 430, y: 292 };
const LINK = "M150 318 C215 230 270 150 350 120 S 425 215 430 292";
const SPOTS = [
  { x: 150, y: 318, r: 70, label: "Local recorrente", sub: "ponto mapeado", at: 0.2, heat: 0.5 },
  { x: 350, y: 120, r: 60, label: "Parou 3 h", sub: "ponto de calor", at: 0.3, heat: 0.58 },
  { x: VEHICLE.x, y: VEHICLE.y, r: 96, label: "Fica parado aqui", sub: "ponto de calor", at: 0.4, heat: 0.66 },
] as const;
const CARS = [
  { name: "Hatch", value: 20 },
  { name: "Sedan", value: 30 },
  { name: "SUV", value: 60 },
] as const;
const BEATS = [
  { id: "r1", a: [-1, -0.5], b: [0.17, 0.24] },
  { id: "r2", a: [0.19, 0.25], b: [0.43, 0.49] },
  { id: "r3", a: [0.45, 0.51], b: [0.7, 0.76] },
  { id: "r4", a: [0.74, 0.8], b: [2, 3] },
] as const;

export default function RecoveryStory() {
  const seg = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const beats = useRef<Record<string, HTMLElement | null>>({});
  const vehicle = useRef<SVGGElement>(null);
  const link = useRef<SVGPathElement>(null);
  const spots = useRef<(SVGGElement | null)[]>([]);
  const heats = useRef<(SVGCircleElement | null)[]>([]);
  const cards = useRef<(HTMLElement | null)[]>([]);
  const sum = useRef<HTMLElement | null>(null);
  const stamp = useRef<HTMLElement | null>(null);
  const flag = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = seg.current;
    const box = frame.current;
    if (!el || !box || typeof IntersectionObserver === "undefined") return;
    const reduce = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const lp = link.current;
    const llen = lp && typeof lp.getTotalLength === "function" ? lp.getTotalLength() : 0;
    if (lp && llen) lp.style.strokeDasharray = `${llen} ${llen}`;
    let p = reduce ? 1 : 0;
    let shown = -1;
    let raf = 0;
    let running = false;

    const render = (t: number) => {
      if (vehicle.current) vehicle.current.style.opacity = win(t, 0.02, 0.1).toFixed(3);
      if (flag.current) flag.current.style.opacity = (win(t, 0.04, 0.12) * (1 - win(t, 0.72, 0.78))).toFixed(3);
      SPOTS.forEach((s, i) => {
        const g = spots.current[i];
        if (g) g.style.opacity = win(t, s.at, s.at + 0.06).toFixed(3);
        const h = heats.current[i];
        if (h) {
          const k = win(t, s.at + 0.04, s.heat + 0.1);
          h.style.opacity = k.toFixed(3);
          h.style.transform = `scale(${(0.35 + 0.65 * k).toFixed(3)})`;
        }
      });
      if (lp && llen) lp.style.strokeDashoffset = `${llen * (1 - win(t, 0.34, 0.66))}`;
      let acc = 0;
      CARS.forEach((c, i) => {
        const on = win(t, 0.76 + i * 0.06, 0.82 + i * 0.06);
        const n = cards.current[i];
        if (n) {
          n.style.opacity = on.toFixed(3);
          n.style.transform = `translate3d(${((1 - on) * 24).toFixed(1)}px,0,0)`;
        }
        acc += c.value * on;
      });
      if (sum.current) sum.current.textContent = `R$ ${Math.round(acc)} mil`;
      if (stamp.current) stamp.current.style.opacity = win(t, 0.72, 0.8).toFixed(3);
      for (const b of BEATS) {
        const node = beats.current[b.id];
        if (!node) continue;
        const e = win(t, b.a[0], b.a[1]);
        const x = b.b[0] >= 1 ? 0 : win(t, b.b[0], b.b[1]);
        const o = e * (1 - x);
        node.style.opacity = o.toFixed(3);
        node.style.transform = `translate3d(0, ${((1 - e) * 22 - x * 14).toFixed(1)}px, 0)`;
        node.style.visibility = o < 0.02 ? "hidden" : "visible";
      }
    };
    const measure = () => {
      const r = el.getBoundingClientRect();
      return clamp(-r.top / Math.max(1, r.height - box.clientHeight));
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const goal = reduce ? 1 : measure();
      p += (goal - p) * 0.18;
      if (Math.abs(goal - p) < 0.0004) p = goal;
      if (p !== shown) {
        shown = p;
        render(p);
      }
    };
    p = reduce ? 1 : measure();
    render(p);
    const io = new IntersectionObserver(
      ([en]) => {
        if (en?.isIntersecting && !running) {
          running = true;
          raf = requestAnimationFrame(tick);
        } else if (!en?.isIntersecting) {
          running = false;
          cancelAnimationFrame(raf);
        }
      },
      { rootMargin: "30% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  const hold = (id: string) => (n: HTMLElement | null) => {
    beats.current[id] = n;
  };
  return (
    <section className="story rec" id="recuperacao" aria-labelledby="rec-title" data-recovery>
      <h2 id="rec-title" className="sr-only">
        Como o sistema ajuda a recuperar veículos e se paga
      </h2>
      <div className="story__seg" ref={seg}>
        <div className="story__frame" ref={frame}>
          <div className="rec__map">
            <svg viewBox="0 0 620 460" role="img" aria-label="Exemplo de mapa com um veículo a recuperar, pontos de interesse mapeados e pontos de calor onde ele fica parado">
              <defs>
                <pattern id="rec-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M40 0H0V40" fill="none" stroke="#27272a" strokeWidth="1" />
                </pattern>
                <radialGradient id="rec-heat">
                  <stop offset="0" stopColor="#f59e0b" stopOpacity=".95" />
                  <stop offset=".45" stopColor="#f59e0b" stopOpacity=".4" />
                  <stop offset="1" stopColor="#f59e0b" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="620" height="460" rx="22" fill="#111113" />
              <rect width="620" height="460" rx="22" fill="url(#rec-grid)" />
              <path d="M0 330 C140 300 260 360 620 190" fill="none" stroke="#1f1f23" strokeWidth="14" />
              <path d="M180 0 C200 160 240 300 210 460" fill="none" stroke="#1f1f23" strokeWidth="10" />
              <path ref={link} d={LINK} fill="none" stroke="#f59e0b" strokeOpacity=".75" strokeWidth="3" strokeLinecap="round" strokeDasharray="6 8" />
              {SPOTS.map((s, i) => (
                <circle
                  key={`h${s.label}`}
                  ref={(n) => { heats.current[i] = n; }}
                  cx={s.x}
                  cy={s.y}
                  r={s.r}
                  fill="url(#rec-heat)"
                  style={{ opacity: 0, transformBox: "fill-box", transformOrigin: "center" }}
                />
              ))}
              {SPOTS.map((s, i) => (
                <g key={s.label} ref={(n) => { spots.current[i] = n; }} style={{ opacity: 0 }}>
                  <circle cx={s.x} cy={s.y} r="22" fill="none" stroke="#f59e0b" strokeOpacity=".55" strokeDasharray="3 4" />
                  <circle cx={s.x} cy={s.y} r="5" fill="#fde68a" />
                  <g transform={`translate(${s.x > 400 ? s.x - 146 : s.x + 14} ${s.y - 52})`}>
                    <rect width="132" height="38" rx="10" fill="#18181b" stroke="#3f3f46" />
                    <text x="12" y="16" fill="#fafafa" fontSize="12" fontWeight="700">{s.label}</text>
                    <text x="12" y="30" fill="#a1a1aa" fontSize="10.5">{s.sub}</text>
                  </g>
                </g>
              ))}
              <g ref={vehicle} transform={`translate(${VEHICLE.x} ${VEHICLE.y})`} style={{ opacity: 0 }}>
                <circle r="18" fill="#f59e0b" fillOpacity=".2" className="rec__pulse" />
                <circle r="9" fill="#fff" stroke="#f59e0b" strokeWidth="4" />
              </g>
            </svg>
            <span className="rec__flag" ref={flag} style={{ opacity: 0 }}>VEÍCULO A RECUPERAR</span>
            <span className="rec__stamp" ref={stamp} style={{ opacity: 0 }}>VEÍCULO RECUPERADO</span>
          </div>
          <ul className="rec__cars" aria-label="Exemplo de veículos recuperados">
            {CARS.map((c, i) => (
              <li key={c.name} ref={(n) => { cards.current[i] = n; }} style={{ opacity: 0 }}>
                <span>{c.name}</span>
                <b>R$ {c.value} mil</b>
              </li>
            ))}
          </ul>
          <div className="story__copy">
            <div className="story__beat" ref={hold("r1")} style={{ opacity: 1 }}>
              <p className="story__title">Marcou o veículo como roubado. O sistema entra em ação.</p>
              <p className="story__text">Ele fica registrado como a recuperar, e o rastreador ou a tag passam a ser monitorados de perto.</p>
            </div>
            <div className="story__beat" ref={hold("r2")} style={{ opacity: 0, visibility: "hidden" }}>
              <p className="story__title">Mapeia sozinho os pontos de interesse.</p>
              <p className="story__text">Sua equipe não monta o quebra-cabeça na mão: o sistema aponta os locais que importam.</p>
            </div>
            <div className="story__beat" ref={hold("r3")} style={{ opacity: 0, visibility: "hidden" }}>
              <p className="story__title">Vê onde o veículo fica parado e cria pontos de calor.</p>
              <p className="story__text">Quanto mais tempo parado no mesmo lugar, mais quente o ponto. É por ali que a equipe começa.</p>
            </div>
            <div className="story__beat" ref={hold("r4")} style={{ opacity: 0, visibility: "hidden" }}>
              <p className="story__title">
                Cada veículo recuperado entra na conta: <span className="story__big" ref={sum}>R$ 0 mil</span>
              </p>
              <p className="story__text">Exemplo ilustrativo, com valores hipotéticos. Uma recuperação já pode pagar o sistema.</p>
              <a className="story__cta" href="#demonstracao">
                Quero entender a minha operação <ArrowUpRight size={18} />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
