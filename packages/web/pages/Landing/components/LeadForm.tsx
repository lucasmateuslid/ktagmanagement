import { FormEvent, useEffect, useState } from "react";
import { ArrowUpRight, Check, MessageCircle } from "lucide-react";
import { formatPhone, isValidPhone, normalizePhone } from "@ktag/shared";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { WHATSAPP_URL } from "../brand";
import { OperationMode, modeLabel } from "../modes";
type Lead = {
  name: string;
  company: string;
  phone: string;
  email: string;
  vehicles?: string;
};
const initialLead: Lead = { name: "", company: "", phone: "", email: "" };
export function buildWhatsAppLeadUrl(lead: Lead, mode?: OperationMode) {
  const message = [
    "Olá! Quero o diagnóstico grátis dos meus chips no Monitora 360.",
    "",
    `Nome: ${lead.name.trim()}`,
    `Empresa: ${lead.company.trim()}`,
    `WhatsApp: ${formatPhone(lead.phone)}`,
    `E-mail corporativo: ${lead.email.trim()}`,
    ...(lead.vehicles?.trim()
      ? [`Tamanho da operação: ${lead.vehicles.trim()}`]
      : []),
    ...(mode ? [`Modo de uso: ${modeLabel(mode)}`] : []),
  ].join("\n");
  return `${WHATSAPP_URL}?text=${encodeURIComponent(message)}`;
}
export default function LeadForm({
  mode = "integrated",
}: {
  mode?: OperationMode;
}) {
  const [lead, setLead] = useState(initialLead);
  const [error, setError] = useState("");
  const [contactUrl, setContactUrl] = useState("");
  useEffect(() => {
    setContactUrl("");
  }, [mode]);
  const update = (field: keyof Lead, value: string) => {
    setLead((current) => ({ ...current, [field]: value }));
    setContactUrl("");
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (
      !lead.name.trim() ||
      !lead.company.trim() ||
      !isValidPhone(normalizePhone(lead.phone)) ||
      !/^\S+@\S+\.\S+$/.test(lead.email.trim())
    ) {
      setError(
        "Revise os campos. Informe nome, empresa, WhatsApp com DDD e e-mail válido.",
      );
      return;
    }
    setError("");
    const url = buildWhatsAppLeadUrl(
      { ...lead, phone: normalizePhone(lead.phone) },
      mode,
    );
    setContactUrl(url);
    window.open(url, "_blank", "noopener,noreferrer");
  };
  return (
    <section id="demonstracao" className="sales-section contact-section">
      <div className="sales-shell contact-grid">
        <div>
          <span className="sales-kicker">DIAGNÓSTICO GRÁTIS</span>
          <h2>
            Descubra onde seus
            <br />
            <span>chips estão parados.</span>
          </h2>
          <p>
            Conte como sua operação funciona. Voltamos com o mapa do
            desperdício e uma proposta feita só para a sua empresa.
          </p>
          <div className="contact-benefits">
            <span>
              <Check size={16} /> Conversa focada na sua operação
            </span>
            <span>
              <Check size={16} /> Análise dos sistemas que você já usa
            </span>
            <span>
              <Check size={16} /> Proposta exclusiva e personalizada
            </span>
          </div>
          <a
            className="contact-whatsapp"
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={23} />
            <span>
              Prefere uma conversa direta?
              <strong>
                Fale com a equipe pelo WhatsApp <ArrowUpRight size={14} />
              </strong>
            </span>
          </a>
        </div>
        <form className="sales-lead-form" onSubmit={submit}>
          <span className="sales-kicker">VAMOS CONHECER SUA OPERAÇÃO</span>
          <h3>Peça seu diagnóstico.</h3>
          <p className="lead-mode">
            {modeLabel(mode)} <a href="#modos">Alterar</a>
          </p>
          <div className="lead-fields">
            <label htmlFor="lead-name">
              Seu nome
              <Input
                id="lead-name"
                name="name"
                autoComplete="name"
                placeholder="Como podemos chamar você?"
                required
                maxLength={100}
                value={lead.name}
                onChange={(event) => update("name", event.target.value)}
              />
            </label>
            <label htmlFor="lead-company">
              Empresa
              <Input
                id="lead-company"
                name="company"
                autoComplete="organization"
                placeholder="Nome da sua empresa ou associação"
                required
                maxLength={150}
                value={lead.company}
                onChange={(event) => update("company", event.target.value)}
              />
            </label>
            <label htmlFor="lead-phone">
              WhatsApp
              <Input
                id="lead-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="(00) 00000-0000"
                required
                maxLength={20}
                aria-describedby={error ? "lead-error" : undefined}
                value={formatPhone(lead.phone)}
                onChange={(event) => update("phone", event.target.value)}
              />
            </label>
            <label htmlFor="lead-email">
              E-mail corporativo
              <Input
                id="lead-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="voce@empresa.com.br"
                required
                maxLength={180}
                value={lead.email}
                onChange={(event) => update("email", event.target.value)}
              />
            </label>
            <label htmlFor="lead-size">
              Tamanho da operação (opcional)
              <Input
                id="lead-size"
                name="size"
                placeholder="Ex.: 1.200 veículos e 1.500 chips"
                maxLength={120}
                value={lead.vehicles ?? ""}
                onChange={(event) => update("vehicles", event.target.value)}
              />
            </label>
          </div>
          {error && (
            <p id="lead-error" className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button className="sales-button" type="submit">
            Quero o diagnóstico grátis dos meus chips <ArrowUpRight size={18} />
          </Button>
          <small>
            Ao continuar, você abre o WhatsApp com os dados preenchidos para
            falar com a equipe comercial. O diagnóstico é grátis. Nenhuma contratação é feita aqui.
          </small>
          {contactUrl && (
            <p className="contact-fallback" role="status">
              Conversa preparada.{" "}
              <a href={contactUrl} target="_blank" rel="noopener noreferrer">
                Se o WhatsApp não abriu, continue por aqui.
              </a>
            </p>
          )}
        </form>
      </div>
    </section>
  );
}
