import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import Navbar from "./components/Navbar";
import HeroSection from "./components/HeroSection";
import OperationPreview from "./components/OperationPreview";
import {
  CtaBand,
  DiagnosticSteps,
  GrowthSection,
  OperationModes,
  ProblemSection,
  ReferenceCompanies,
  SalesFAQ,
} from "./components/SalesSections";
import LeadForm from "./components/LeadForm";
import Footer from "./components/Footer";
import type { OperationMode } from "./modes";
import { LANDING_SEO } from "./seo";
import { useScrollReveal } from "./useScrollReveal";
import "./landing.css";
import "./consult.css";
export default function Landing() {
  const [mode, setMode] = useState<OperationMode>("integrated");
  const root = useRef<HTMLDivElement>(null);
  const { progress, stickyCta } = useScrollReveal(root);
  useEffect(() => {
    const previousTitle = document.title;
    document.title = LANDING_SEO.title;
    const existingMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="description"]',
    );
    const meta = existingMeta ?? document.createElement("meta");
    const previousDescription = meta.content;
    if (!existingMeta) {
      meta.name = "description";
      document.head.appendChild(meta);
    }
    meta.content = LANDING_SEO.description;
    return () => {
      document.title = previousTitle;
      if (existingMeta) meta.content = previousDescription;
      else meta.remove();
    };
  }, []);
  return (
    <div className="sales-landing" ref={root}>
      <div
        className="scroll-progress"
        aria-hidden="true"
        style={{ transform: `scaleX(${progress})` }}
      />
      <a className="sales-skip-link" href="#conteudo">
        Pular para o conteúdo
      </a>
      <Navbar />
      <main id="conteudo">
        <HeroSection />
        <ReferenceCompanies />
        <ProblemSection />
        <OperationPreview />
        <GrowthSection />
        <CtaBand />
        <OperationModes mode={mode} onModeChange={setMode} />
        <DiagnosticSteps />
        <SalesFAQ />
        <LeadForm mode={mode} />
      </main>
      <Footer />
      <a
        className={`sticky-cta ${stickyCta ? "is-visible" : ""}`}
        href="#demonstracao"
        tabIndex={stickyCta ? 0 : -1}
        aria-hidden={!stickyCta}
      >
        Quero o diagnóstico grátis dos meus chips <ArrowUpRight size={18} />
      </a>
    </div>
  );
}
