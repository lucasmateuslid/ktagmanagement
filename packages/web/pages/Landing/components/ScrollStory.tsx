import { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";

/**
 * Cena presa ao scroll: a posição da página é o "playhead". Um campo de pontos
 * (cada ponto, um chip) mostra o diagnóstico acontecendo: a base acende, uma
 * varredura cruza chip × rastreador × estoque, e o que está parado vira o achado.
 * Tudo num canvas, redesenhado só quando o progresso muda. Números ilustrativos.
 */
const COLS = 46;
const ROWS = 24;
const TOTAL = COLS * ROWS;
const IDLE_SHARE = 463 / 1500;
// Categorias dos ociosos: sem rastreador, sem linha, estoque.
const SPLIT = [212, 87, 164];
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const gentle = (t: number) => t * t * (3 - 2 * t);
const win = (p: number, a: number, b: number) => gentle(clamp((p - a) / (b - a)));

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

interface Dot {
  gx: number; // posição na grade, 0..1
  gy: number;
  cat: number; // -1 = ativo, 0..2 = ocioso
  k: number; // índice dentro da categoria
  delay: number;
}

function buildDots(): Dot[] {
  const rand = rng(360);
  const idleCount = Math.round(TOTAL * IDLE_SHARE);
  const idleIdx = new Set<number>();
  while (idleIdx.size < idleCount) idleIdx.add(Math.floor(rand() * TOTAL));
  const sum = SPLIT.reduce((a, b) => a + b, 0);
  const caps = SPLIT.map((n) => Math.round((n / sum) * idleCount));
  const used = [0, 0, 0];
  const dots: Dot[] = [];
  for (let i = 0; i < TOTAL; i += 1) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    let cat = -1;
    let k = 0;
    if (idleIdx.has(i)) {
      cat = used[0] < caps[0] ? 0 : used[1] < caps[1] ? 1 : 2;
      k = used[cat]++;
    }
    dots.push({ gx: col / (COLS - 1), gy: row / (ROWS - 1), cat, k, delay: rand() * 0.12 });
  }
  return dots;
}

const BEATS = [
  { id: "b1", a: [-1, -0.5], b: [0.2, 0.27] },
  { id: "b2", a: [0.25, 0.31], b: [0.5, 0.57] },
  { id: "b3", a: [0.55, 0.61], b: [0.8, 0.86] },
  { id: "b4", a: [0.84, 0.9], b: [2, 3] },
] as const;

const LABELS = ["Chip sem vínculo", "Rastreador sem funcionar", "Estoque parado"];
const COUNTS = SPLIT;

export default function ScrollStory() {
  const seg = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const beats = useRef<Record<string, HTMLElement | null>>({});
  const counters = useRef<(HTMLElement | null)[]>([]);
  const total = useRef<HTMLElement | null>(null);
  const labels = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    const el = seg.current;
    const box = frame.current;
    const canvas = cv.current;
    if (!el || !box || !canvas) return;
    if (typeof ResizeObserver === "undefined" || typeof IntersectionObserver === "undefined") return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    const reduce = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const dots = buildDots();
    const catCount = [0, 0, 0];
    for (const q of dots) if (q.cat >= 0) catCount[q.cat] += 1;
    const cs = getComputedStyle(el);
    const read = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
    const AMBER = read("--accent", "#f59e0b");

    let w = 0;
    let h = 0;
    let dpr = 1;
    let area = { x: 0, y: 0, w: 0, h: 0 };
    let p = reduce ? 0.9 : 0;
    let shown = -1;
    let dirty = true;
    let running = false;
    let raf = 0;

    const size = () => {
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      w = box.clientWidth;
      h = box.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const narrow = w < 900;
      area = narrow
        ? { x: w * 0.06, y: h * 0.14, w: w * 0.88, h: h * 0.4 }
        : { x: w * 0.44, y: h * 0.17, w: w * 0.5, h: h * 0.7 };
      dirty = true;
    };

    const draw = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const lit = win(t, 0.02, 0.2); // a base acende da esquerda para a direita
      const sweep = win(t, 0.27, 0.52); // varredura do cruzamento
      const gather = win(t, 0.58, 0.82); // ociosos se juntam por categoria
      const dim = win(t, 0.55, 0.75); // ativos apagam
      const step = Math.min(area.w / COLS, area.h / ROWS);
      const r = Math.max(1.6, step * 0.26);
      // Destino dos ociosos: três blocos de pontos, um por categoria.
      const cols = 11;
      const pitch = Math.min(step * 0.9, 12);
      const blockW = cols * pitch;
      const gap = Math.max(14, (area.w - blockW * 3) / 2);
      const top = area.y + area.h * 0.18;

      for (const d of dots) {
        const hx = area.x + d.gx * (area.w - step) + step / 2;
        const hy = area.y + d.gy * (area.h - step) + step / 2;
        let x = hx;
        let y = hy;
        let color = "rgba(228,228,231,0.5)";
        let radius = r;
        let alpha = (0.2 + 0.8 * clamp((lit * 1.25 - d.gx) * 3)) * (1 - d.delay);
        if (d.cat >= 0) {
          const hit = clamp((sweep * 1.12 - d.gx) * 8);
          if (hit > 0) {
            color = AMBER;
            radius = r * (1 + (w < 900 ? 0.4 : 0.9) * hit);
            alpha = Math.max(alpha, hit);
          }
          if (gather > 0) {
            const tx = area.x + d.cat * (blockW + gap) + (d.k % cols) * pitch + pitch / 2;
            const ty = top + Math.floor(d.k / cols) * pitch;
            x = hx + (tx - hx) * gather;
            y = hy + (ty - hy) * gather;
            radius = r * ((w < 900 ? 1.5 : 1.9) - 0.5 * gather);
            alpha = 1;
          }
        } else {
          alpha *= 1 - dim * 0.88;
        }
        if (alpha <= 0.01) continue;
        ctx.globalAlpha = clamp(alpha);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        if (w >= 900 && d.cat >= 0 && color === AMBER && gather < 0.5) {
          ctx.globalAlpha = clamp(alpha) * 0.14 * (1 - gather * 2);
          ctx.beginPath();
          ctx.arc(x, y, radius * 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      // Linha de varredura.
      if (sweep > 0.01 && sweep < 0.99) {
        const sx = area.x + sweep * 1.12 * area.w - area.w * 0.06;
        const g = ctx.createLinearGradient(sx - 50, 0, sx + 2, 0);
        g.addColorStop(0, "rgba(245,158,11,0)");
        g.addColorStop(1, "rgba(245,158,11,0.32)");
        ctx.fillStyle = g;
        ctx.fillRect(sx - 50, area.y - 10, 52, area.h + 20);
        ctx.fillStyle = AMBER;
        ctx.fillRect(sx, area.y - 10, 2, area.h + 20);
      }
      // Posição dos rótulos dos blocos (DOM) acompanha o canvas.
      labels.current.forEach((lab, i) => {
        if (!lab) return;
        lab.style.left = `${area.x + i * (blockW + gap)}px`;
        lab.style.top = `${top + Math.ceil(catCount[i] / cols) * pitch + 10}px`;
        lab.style.width = `${blockW}px`;
        lab.style.opacity = String(gather > 0.85 ? (gather - 0.85) / 0.15 : 0);
      });
    };

    const text = (t: number) => {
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
      const c = win(t, 0.3, 0.52);
      counters.current.forEach((n, i) => {
        if (n) n.textContent = Math.round(COUNTS[i] * c).toLocaleString("pt-BR");
      });
      if (total.current) {
        const n = Math.round(463 * win(t, 0.56, 0.74));
        total.current.textContent = n.toLocaleString("pt-BR");
      }
    };

    const measure = () => {
      const r = el.getBoundingClientRect();
      const range = Math.max(1, r.height - box.clientHeight);
      return clamp(-r.top / range);
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const goal = reduce ? 0.9 : measure();
      p += (goal - p) * 0.18;
      if (Math.abs(goal - p) < 0.0004) p = goal;
      if (p !== shown || dirty) {
        shown = p;
        dirty = false;
        draw(p);
        text(p);
      }
    };
    const start = () => {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    size();
    p = reduce ? 0.9 : measure();
    draw(p);
    text(p);
    const ro = new ResizeObserver(size);
    ro.observe(box);
    const io = new IntersectionObserver(([en]) => (en?.isIntersecting ? start() : stop()), {
      rootMargin: "30% 0px",
    });
    io.observe(el);
    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  const hold = (id: string) => (n: HTMLElement | null) => {
    beats.current[id] = n;
  };
  return (
    <section className="story" id="como-funciona" aria-labelledby="story-title">
      <h2 id="story-title" className="sr-only">
        Como o diagnóstico encontra o desperdício da operação
      </h2>
      <div className="story__seg" ref={seg}>
        <div className="story__frame" ref={frame}>
          <canvas ref={cv} className="story__canvas" aria-hidden="true" />
          {LABELS.map((l, i) => (
            <span key={l} className="story__tag" ref={(n) => { labels.current[i] = n; }} aria-hidden="true">
              <b>{COUNTS[i]}</b> {l}
            </span>
          ))}
          <div className="story__copy">
            <div className="story__beat" ref={hold("b1")} style={{ opacity: 1 }}>
              <span className="story__eyebrow">01 · A BASE</span>
              <p className="story__title">Chips, rastreadores e tags. Quantos estão trabalhando de verdade?</p>
              <p className="story__text">Cada ponto é um ativo seu, pago todo mês, parado ou não.</p>
            </div>
            <div className="story__beat" ref={hold("b2")} style={{ opacity: 0, visibility: "hidden" }}>
              <span className="story__eyebrow">02 · O CRUZAMENTO</span>
              <p className="story__title">Cruzamos cada chip com o rastreador, o veículo e o estoque.</p>
              <ul className="story__counts">
                {LABELS.map((l, i) => (
                  <li key={l}>
                    <b ref={(n) => { counters.current[i] = n; }}>0</b>
                    <span>{l}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="story__beat" ref={hold("b3")} style={{ opacity: 0, visibility: "hidden" }}>
              <span className="story__eyebrow">03 · O ACHADO</span>
              <p className="story__title">
                <span className="story__big" ref={total}>463</span> ativos pagos sem dar retorno.
              </p>
              <p className="story__text">Exemplo ilustrativo. No seu diagnóstico, o número é o da sua base.</p>
            </div>
            <div className="story__beat" ref={hold("b4")} style={{ opacity: 0, visibility: "hidden" }}>
              <span className="story__eyebrow">04 · A PROPOSTA</span>
              <p className="story__title">Do achado, uma proposta feita só para a sua operação.</p>
              <p className="story__text">Onde uma só tag rastreia o veículo, você deixa de pagar a mensalidade da linha.</p>
              <a className="story__cta" href="#demonstracao">
                Quero o diagnóstico grátis da minha operação <ArrowUpRight size={18} />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
