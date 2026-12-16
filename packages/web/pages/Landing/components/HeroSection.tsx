import { ArrowDown, ArrowUpRight, Check } from "lucide-react";
import { Button } from "../../../components/ui/button";
import OrbitScene from "./OrbitScene";

export default function HeroSection() {
  return (
    <section id="topo" className="orbit-hero">
      <div className="sales-shell">
        <div className="orbit-hero__copy">
          <h1>
            Gestão de chips, rastreadores e tags.{" "}
            <br />
            <span>Recuperação de veículos.</span>
          </h1>
          <p>
            O Monitora 360 acha chip pago sem uso e rastreador parado na gaveta.
            Com o veículo marcado como roubado, ele mapeia pontos de interesse e
            mostra onde o veículo fica parado, em pontos de calor. Uma só tag já
            rastreia, sem mensalidade de linha.
          </p>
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
      <OrbitScene />
    </section>
  );
}
