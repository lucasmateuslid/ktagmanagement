import { describe, expect, it } from "vitest";
import { LEAD_STEPS, buildWhatsAppLeadUrl, validateStep } from "./LeadForm";
const lead = {
  name: " Lucas ",
  company: "Operação & Proteção",
  city: "Natal/RN",
  phone: "84999999999",
  pain: "Pago chip de rastreador que não está em campo",
};
const messageFrom = (url: string) => new URL(url).searchParams.get("text")!;
describe("contato comercial", () => {
  it("monta a mensagem do diagnóstico com dados codificados e sem preço", () => {
    const url = buildWhatsAppLeadUrl(lead, "standalone");
    const text = messageFrom(url);
    expect(url).toMatch(/^https:\/\/wa\.me\/558440028922\?text=/);
    expect(text).toContain("diagnóstico grátis da minha operação");
    expect(text).toContain("Nome: Lucas\n");
    expect(text).toContain("Empresa: Operação & Proteção");
    expect(text).toContain("Cidade onde opera: Natal/RN");
    expect(text).toContain("Minha dor: Pago chip de rastreador");
    expect(text).toContain("Modo de uso: Monitora 360 como sistema de rastreamento");
    expect(text).not.toMatch(/R\$|Plano de interesse|Mensalidade/);
  });
});
describe("etapas do formulário", () => {
  it("segue a ordem nome, empresa, cidade, WhatsApp e dor", () => {
    expect(LEAD_STEPS.map((step) => step.field)).toEqual([
      "name", "company", "city", "phone", "pain",
    ]);
  });
  it("valida cada passo", () => {
    const empty = { name: "", company: "", city: "", phone: "", pain: "" };
    for (const field of ["name", "company", "city", "phone", "pain"] as const) {
      expect(validateStep(field, empty)).not.toBe("");
      expect(validateStep(field, lead)).toBe("");
    }
    expect(validateStep("phone", { ...lead, phone: "123" })).not.toBe("");
  });
});
