import { ArrowDown, ArrowUpRight, Check } from "lucide-react";
import { Button } from "../../../components/ui/button";
import OrbitScene from "./OrbitScene";

export default function HeroSection() {
  return (
    <section id="topo" className="orbit-hero">
      <div className="sales-shell">
        <div className="orbit-hero__copy">
          <span className="hero-label">
            <span /> DIAGNÓSTICO GRÁTIS · CHIPS, RASTREADORES, TAGS E RECUPERAÇÃO
          </span>
          <h1>
            Pare de perder dinheiro com uma{" "}
            <span className="hero-underline">operação que não funciona.</span>
          </h1>
          <p>
            Chip pago sem uso. Veículo sem recuperar. Rastreador ocioso na
            gaveta. Todos esses problemas? O Monitora 360 resolve para você. Faça
            o melhor investimento para a saúde da sua empresa.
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
      <p className="orbit-hero__note">Exemplo ilustrativo do que o diagnóstico e o sistema entregam.</p>
    </section>
  );
}
