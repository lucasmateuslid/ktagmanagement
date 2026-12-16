import { ArrowDown, ArrowUpRight, Check, Layers, Radio } from "lucide-react";
import { Button } from "../../../components/ui/button";
import DiagnosticMock from "./DiagnosticMock";
export default function HeroSection() {
  return (
    <section id="topo" className="sales-hero">
      <div className="sales-shell">
        <div className="sales-hero__grid">
          <div className="sales-hero__copy">
            <span className="hero-label">
              <span /> DIAGNÓSTICO GRÁTIS PARA RASTREAMENTO E PROTEÇÃO VEICULAR
            </span>
            <h1>
              Pare de pagar <br />
              <span className="hero-underline">chip parado.</span>
            </h1>
            <p>
              Linha sem rastreador. Rastreador sem linha. Estoque esquecido.
              Encontramos cada um e entregamos uma proposta feita só para a sua
              operação.
            </p>
            <div className="hero-actions">
              <Button asChild className="sales-button" size="lg">
                <a href="#demonstracao">
                  Quero o diagnóstico grátis dos meus chips{" "}
                  <ArrowUpRight size={18} />
                </a>
              </Button>
              <a className="sales-text-link" href="#diagnostico">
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
          <div className="sales-hero__visual">
            <div className="hero-window-label">
              <span>
                <Radio size={13} /> O QUE O DIAGNÓSTICO ENTREGA
              </span>
              <span>360°</span>
            </div>
            <DiagnosticMock />
            <div className="hero-connection">
              <span>
                <Layers size={19} />
              </span>
              <div>
                <strong>Cada linha ociosa, identificada.</strong>
                <p>Chips + rastreadores + estoque, cruzados num só relatório</p>
              </div>
              <ArrowUpRight size={19} />
            </div>
          </div>
        </div>
        <div className="hero-bottom">
          <span>
            FEITO PARA QUEM
            <br />
            <strong>protege o que importa.</strong>
          </span>
          <span>Empresas de rastreamento</span>
          <span>Associações de proteção veicular</span>
          <a href="#como-funciona" aria-label="Conhecer os modos de uso">
            <ArrowDown size={20} />
          </a>
        </div>
      </div>
    </section>
  );
}
