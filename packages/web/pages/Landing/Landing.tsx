import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import Navbar from "./components/Navbar";
import HeroSection from "./components/HeroSection";
import ScrollStory from "./components/ScrollStory";
import RecoveryStory from "./components/RecoveryStory";
import { AboutSection, ProofBar } from "./components/AboutSections";
import OperationPreview from "./components/OperationPreview";
import {
  DiagnosticSteps,
  DifferentialsSection,
  GrowthSection,
  OperationModes,
  ProblemSection,
  ReferenceCompanies,
  SalesFAQ,
  TagsSection,
} from "./components/SalesSections";
import LeadForm from "./components/LeadForm";
import Footer from "./components/Footer";
import type { OperationMode } from "./modes";
import { LANDING_SEO } from "./seo";
import { useScrollReveal } from "./useScrollReveal";
import "./landing.css";
import "./consult.css";
import "./orbit.css";
import "./tags.css";
import "./differentials.css";
import "./about.css";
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
        <ProofBar />
        <ReferenceCompanies />
        <ScrollStory />
        <ProblemSection />
        <RecoveryStory />
        <TagsSection />
        <OperationPreview />
        <DifferentialsSection />
        <AboutSection />
        <GrowthSection />
        <DiagnosticSteps />
        <OperationModes mode={mode} onModeChange={setMode} />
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
        Quero o diagnóstico grátis da minha operação <ArrowUpRight size={18} />
      </a>
    </div>
  );
}
