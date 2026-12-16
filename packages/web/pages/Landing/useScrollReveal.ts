import { RefObject, useEffect, useState } from "react";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Entrada por scroll sem esconder nada no HTML pré-renderizado: só os blocos
 * `[data-reveal]` que estão abaixo da dobra ganham `reveal-pending` depois que
 * o JS monta. Com prefers-reduced-motion nada é escondido nem animado.
 */
export function useScrollReveal(root: RefObject<HTMLElement | null>) {
  const [progress, setProgress] = useState(0);
  const [stickyCta, setStickyCta] = useState(false);

  useEffect(() => {
    const el = root.current;
    if (!el || prefersReducedMotion() || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-in");
          io.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.08 },
    );
    el.querySelectorAll<HTMLElement>("[data-reveal]").forEach((node) => {
      if (node.getBoundingClientRect().top < window.innerHeight * 0.92) return;
      node.classList.add("reveal-pending");
      io.observe(node);
    });
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0);
      const hero = el.querySelector("#topo")?.getBoundingClientRect();
      const form = el.querySelector("#demonstracao")?.getBoundingClientRect();
      const pastHero = !!hero && hero.bottom < 0;
      const onForm = !!form && form.top < window.innerHeight * 0.6;
      const story = el.querySelector(".story__seg")?.getBoundingClientRect();
      const inStory = !!story && story.top < window.innerHeight * 0.5 && story.bottom > window.innerHeight * 0.5;
      setStickyCta(pastHero && !onForm && !inStory);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [root]);

  return { progress, stickyCta };
}
