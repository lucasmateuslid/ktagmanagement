import { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";

/**
 * Segunda cena presa ao scroll: a rota do veículo se desenha, os pontos de interesse
 * aparecem sozinhos e cada veículo recuperado entra na soma. Valores ilustrativos.
 */
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const gentle = (t: number) => t * t * (3 - 2 * t);
const win = (p: number, a: number, b: number) => gentle(clamp((p - a) / (b - a)));

const ROUTE = "M44 410 C130 396 150 300 236 300 S338 372 410 286 S530 150 566 62";
const PINS = [
  { t: 0.22, label: "Parou 3 h", sub: "ponto criado" },
  { t: 0.5, label: "Local recorrente", sub: "ponto criado" },
  { t: 0.8, label: "Último sinal", sub: "há 4 min" },
] as const;
const CARS = [
  { name: "Hatch", value: 20 },
  { name: "Sedan", value: 30 },
  { name: "SUV", value: 60 },
] as const;
const TOTAL = CARS.reduce((s, c) => s + c.value, 0);
const BEATS = [
  { id: "r1", a: [-1, -0.5], b: [0.2, 0.27] },
  { id: "r2", a: [0.24, 0.3], b: [0.46, 0.52] },
  { id: "r3", a: [0.5, 0.56], b: [0.74, 0.8] },
  { id: "r4", a: [0.78, 0.84], b: [2, 3] },
] as const;

export default function RecoveryStory() {
  const seg = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const beats = useRef<Record<string, HTMLElement | null>>({});
  const route = useRef<SVGPathElement>(null);
  const done = useRef<SVGPathElement>(null);
  const car = useRef<SVGGElement>(null);
  const pins = useRef<(SVGGElement | null)[]>([]);
  const cards = useRef<(HTMLElement | null)[]>([]);
  const sum = useRef<HTMLElement | null>(null);
  const stamp = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = seg.current;
    const box = frame.current;
    const path = route.current;
    if (!el || !box || !path || typeof path.getTotalLength !== "function" || typeof IntersectionObserver === "undefined") return;
    const reduce = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const len = path.getTotalLength();
    path.style.strokeDasharray = `${len}`;
    let p = reduce ? 1 : 0;
    let shown = -1;
    let raf = 0;
    let running = false;

    const render = (t: number) => {
      const draw = win(t, 0.02, 0.62);
      path.style.strokeDashoffset = `${len * (1 - draw)}`;
      if (done.current) {
        done.current.style.strokeDasharray = `${len}`;
        done.current.style.strokeDashoffset = `${len * (1 - draw)}`;
      }
      const pt = path.getPointAtLength(len * draw);
      if (car.current) car.current.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
      PINS.forEach((pin, i) => {
        const g = pins.current[i];
        if (!g) return;
        const q = path.getPointAtLength(len * pin.t);
        const on = win(t, pin.t * 0.62 + 0.04, pin.t * 0.62 + 0.1);
        g.setAttribute("transform", `translate(${q.x.toFixed(1)} ${q.y.toFixed(1)})`);
        g.style.opacity = on.toFixed(3);
      });
      let acc = 0;
      CARS.forEach((c, i) => {
        const on = win(t, 0.5 + i * 0.07, 0.56 + i * 0.07);
        const n = cards.current[i];
        if (n) {
          n.style.opacity = on.toFixed(3);
          n.style.transform = `translate3d(${((1 - on) * 24).toFixed(1)}px,0,0)`;
        }
        acc += c.value * on;
      });
      if (sum.current) sum.current.textContent = `R$ ${Math.round(acc)} mil`;
      if (stamp.current) stamp.current.style.opacity = win(t, 0.62, 0.7).toFixed(3);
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
            <svg viewBox="0 0 620 460" role="img" aria-label="Exemplo de rota de um veículo com pontos de interesse criados automaticamente">
              <defs>
                <pattern id="rec-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M40 0H0V40" fill="none" stroke="#27272a" strokeWidth="1" />
                </pattern>
              </defs>
              <rect width="620" height="460" rx="22" fill="#111113" />
              <rect width="620" height="460" rx="22" fill="url(#rec-grid)" />
              <path d="M0 330 C140 300 260 360 620 190" fill="none" stroke="#1f1f23" strokeWidth="14" />
              <path d="M180 0 C200 160 240 300 210 460" fill="none" stroke="#1f1f23" strokeWidth="10" />
              <path d={ROUTE} fill="none" stroke="#3f3f46" strokeWidth="3" strokeDasharray="2 8" strokeLinecap="round" />
              <path ref={route} d={ROUTE} fill="none" stroke="#f59e0b" strokeWidth="4" strokeLinecap="round" style={{ strokeDashoffset: 0 }} />
              <path ref={done} d={ROUTE} fill="none" stroke="#fde68a" strokeOpacity=".25" strokeWidth="12" strokeLinecap="round" />
              {PINS.map((pin, i) => (
                <g key={pin.label} ref={(n) => { pins.current[i] = n; }} style={{ opacity: 0 }}>
                  <circle r="26" fill="#f59e0b" fillOpacity=".12" stroke="#f59e0b" strokeOpacity=".5" strokeDasharray="3 4" />
                  <circle r="6" fill="#f59e0b" />
                  <g transform={`translate(${pin.t > 0.7 ? -146 : 14} -40)`}>
                    <rect width="132" height="38" rx="10" fill="#18181b" stroke="#3f3f46" />
                    <text x="12" y="16" fill="#fafafa" fontSize="12" fontWeight="700">{pin.label}</text>
                    <text x="12" y="30" fill="#a1a1aa" fontSize="10.5">{pin.sub}</text>
                  </g>
                </g>
              ))}
              <g ref={car}>
                <circle r="18" fill="#f59e0b" fillOpacity=".2" className="rec__pulse" />
                <circle r="9" fill="#fff" stroke="#f59e0b" strokeWidth="4" />
              </g>
            </svg>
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
              <span className="story__eyebrow">01 · A ROTA</span>
              <p className="story__title">O sistema monta a rota e mostra por onde o veículo passou.</p>
              <p className="story__text">Rastreador, tag e rastreamento do veículo no mesmo mapa. Uma tag já basta para rastrear, sem mensalidade de linha.</p>
            </div>
            <div className="story__beat" ref={hold("r2")} style={{ opacity: 0, visibility: "hidden" }}>
              <span className="story__eyebrow">02 · OS PONTOS</span>
              <p className="story__title">Cria pontos de interesse sozinho: onde parou, onde dorme, onde volta.</p>
              <p className="story__text">Sua equipe chega ao veículo sem montar o quebra-cabeça na mão.</p>
            </div>
            <div className="story__beat" ref={hold("r3")} style={{ opacity: 0, visibility: "hidden" }}>
              <span className="story__eyebrow">03 · A RECUPERAÇÃO</span>
              <p className="story__title">
                Cada veículo recuperado entra na conta: <span className="story__big" ref={sum}>R$ 0 mil</span>
              </p>
              <p className="story__text">Exemplo ilustrativo, com valores hipotéticos de veículos.</p>
            </div>
            <div className="story__beat" ref={hold("r4")} style={{ opacity: 0, visibility: "hidden" }}>
              <span className="story__eyebrow">04 · O RETORNO</span>
              <p className="story__title">Uma recuperação já paga o sistema.</p>
              <p className="story__text">Análise de chips, rastreadores, tags e recuperação, num sistema pensado para a sua empresa agir e crescer.</p>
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
