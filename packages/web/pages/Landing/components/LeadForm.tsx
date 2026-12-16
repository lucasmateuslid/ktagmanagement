import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, MessageCircle } from "lucide-react";
import { formatPhone, isValidPhone, normalizePhone } from "@ktag/shared";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Textarea } from "../../../components/ui/textarea";
import { WHATSAPP_URL } from "../brand";
import { OperationMode, modeLabel } from "../modes";
export type Lead = {
  name: string;
  company: string;
  city: string;
  phone: string;
  pain: string;
};
type Field = keyof Lead;
const initialLead: Lead = { name: "", company: "", city: "", phone: "", pain: "" };

export const LEAD_STEPS: {
  field: Field;
  question: string;
  hint: string;
  placeholder: string;
  autoComplete?: string;
  type?: string;
  long?: boolean;
  action: string;
}[] = [
  { field: "name", question: "Como podemos chamar você?", hint: "Seu nome", placeholder: "Seu nome", autoComplete: "name", action: "Continuar" },
  { field: "company", question: "Qual é a sua empresa?", hint: "Empresa ou associação", placeholder: "Nome da empresa ou associação", autoComplete: "organization", action: "Continuar" },
  { field: "city", question: "Em qual cidade você opera?", hint: "Cidade onde opera", placeholder: "Ex.: Natal/RN", autoComplete: "address-level2", action: "Continuar" },
  { field: "phone", question: "Qual o seu WhatsApp?", hint: "WhatsApp com DDD", placeholder: "(00) 00000-0000", autoComplete: "tel", type: "tel", action: "Continuar" },
  { field: "pain", question: "Nos conte a sua dor.", hint: "O que mais pesa na sua operação hoje", placeholder: "Ex.: pago chip de rastreador que não está mais em campo e não sei quantos são.", long: true, action: "Finalizar" },
];

/** Mensagem de erro do passo, ou "" quando o valor serve. */
export function validateStep(field: Field, lead: Lead): string {
  const value = lead[field].trim();
  switch (field) {
    case "name":
      return value.length >= 2 ? "" : "Diga seu nome para começarmos.";
    case "company":
      return value.length >= 2 ? "" : "Informe o nome da sua empresa ou associação.";
    case "city":
      return value.length >= 2 ? "" : "Informe a cidade onde você opera.";
    case "phone":
      return isValidPhone(normalizePhone(lead.phone))
        ? ""
        : "Informe um WhatsApp válido, com DDD.";
    case "pain":
      return value.length >= 5 ? "" : "Conte em uma frase o que mais pesa na sua operação.";
  }
}

export function buildWhatsAppLeadUrl(lead: Lead, mode?: OperationMode) {
  const message = [
    "Olá! Quero o diagnóstico grátis da minha operação no Monitora 360.",
    "",
    `Nome: ${lead.name.trim()}`,
    `Empresa: ${lead.company.trim()}`,
    `Cidade onde opera: ${lead.city.trim()}`,
    `WhatsApp: ${formatPhone(lead.phone)}`,
    "",
    `Minha dor: ${lead.pain.trim()}`,
    ...(mode ? ["", `Modo de uso: ${modeLabel(mode)}`] : []),
  ].join("\n");
  return `${WHATSAPP_URL}?text=${encodeURIComponent(message)}`;
}

export default function LeadForm({
  mode = "integrated",
}: {
  mode?: OperationMode;
}) {
  const [lead, setLead] = useState(initialLead);
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const fieldRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const moved = useRef(false);
  const current = LEAD_STEPS[step];
  useEffect(() => {
    if (moved.current && !done) fieldRef.current?.focus();
  }, [step, done]);
  const update = (value: string) => {
    setLead((previous) => ({ ...previous, [current.field]: value }));
    if (error) setError("");
  };
  const go = (next: number) => {
    moved.current = true;
    setError("");
    setStep(next);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = validateStep(current.field, lead);
    if (problem) {
      setError(problem);
      return;
    }
    if (step < LEAD_STEPS.length - 1) go(step + 1);
    else {
      moved.current = true;
      setDone(true);
    }
  };
  const url = buildWhatsAppLeadUrl(
    { ...lead, phone: normalizePhone(lead.phone) },
    mode,
  );
  const firstName = lead.name.trim().split(/\s+/)[0];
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
        <form
          className="sales-lead-form step-form"
          onSubmit={submit}
          noValidate
          aria-labelledby="step-title"
        >
          {done ? (
            <div className="step-form__done" role="status">
              <span className="sales-kicker">TUDO CERTO, {firstName.toUpperCase()}</span>
              <h3 id="step-title">Agora vem falar com a gente.</h3>
              <p>
                Já temos o essencial sobre a sua operação. Toque no botão e
                continue a conversa com a nossa equipe no WhatsApp: a mensagem
                vai pronta.
              </p>
              <Button asChild className="sales-button" size="lg">
                <a href={url} target="_blank" rel="noopener noreferrer">
                  Falar com a equipe no WhatsApp <ArrowUpRight size={18} />
                </a>
              </Button>
              <button
                type="button"
                className="step-form__back"
                onClick={() => {
                  setDone(false);
                  go(0);
                }}
              >
                <ArrowLeft size={16} /> Revisar minhas respostas
              </button>
            </div>
          ) : (
            <>
              <span className="sales-kicker">
                PASSO {step + 1} DE {LEAD_STEPS.length}
              </span>
              <div
                className="step-form__bar"
                role="progressbar"
                aria-valuemin={1}
                aria-valuemax={LEAD_STEPS.length}
                aria-valuenow={step + 1}
                aria-label="Progresso do diagnóstico"
              >
                <span style={{ width: `${((step + 1) / LEAD_STEPS.length) * 100}%` }} />
              </div>
              <h3 id="step-title">{current.question}</h3>
              <label className="step-form__label" htmlFor="lead-field">
                {current.hint}
              </label>
              {current.long ? (
                <Textarea
                  ref={fieldRef}
                  id="lead-field"
                  name={current.field}
                  rows={4}
                  maxLength={600}
                  placeholder={current.placeholder}
                  value={lead[current.field]}
                  invalid={!!error}
                  aria-describedby={error ? "lead-error" : undefined}
                  onChange={(event) => update(event.target.value)}
                />
              ) : (
                <Input
                  ref={fieldRef}
                  id="lead-field"
                  name={current.field}
                  type={current.type ?? "text"}
                  autoComplete={current.autoComplete}
                  placeholder={current.placeholder}
                  maxLength={150}
                  value={
                    current.field === "phone"
                      ? formatPhone(lead.phone)
                      : lead[current.field]
                  }
                  invalid={!!error}
                  aria-describedby={error ? "lead-error" : undefined}
                  onChange={(event) => update(event.target.value)}
                />
              )}
              {error && (
                <p id="lead-error" className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="step-form__actions">
                {step > 0 && (
                  <button
                    type="button"
                    className="step-form__back"
                    onClick={() => go(step - 1)}
                  >
                    <ArrowLeft size={16} /> Voltar
                  </button>
                )}
                <Button className="sales-button" type="submit" size="lg">
                  {current.action} <ArrowRight size={18} />
                </Button>
              </div>
              <small>
                Modo escolhido: {modeLabel(mode)}. O diagnóstico é grátis. Nenhuma contratação
                é feita aqui; ao final você escolhe abrir o WhatsApp.
              </small>
            </>
          )}
        </form>
      </div>
    </section>
  );
}
