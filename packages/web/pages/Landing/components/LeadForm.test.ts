import { describe, expect, it } from "vitest";
import { buildWhatsAppLeadUrl } from "./LeadForm";
const lead = {
  name: " Lucas ",
  company: "Operação & Proteção",
  phone: "84999999999",
  email: "lucas@example.com",
  vehicles: "1.200 veículos e 1.500 chips",
};
const messageFrom = (url: string) => new URL(url).searchParams.get("text")!;
describe("contato comercial", () => {
  it("monta a mensagem do diagnóstico com dados codificados e sem preço", () => {
    const url = buildWhatsAppLeadUrl(lead, "standalone");
    const text = messageFrom(url);
    expect(url).toMatch(/^https:\/\/wa\.me\/558440028922\?text=/);
    expect(text).toContain("diagnóstico grátis dos meus chips");
    expect(text).toContain("Empresa: Operação & Proteção");
    expect(text).toContain("Nome: Lucas\n");
    expect(text).toContain("Tamanho da operação: 1.200 veículos e 1.500 chips");
    expect(text).toContain("Modo de uso: Monitora 360 como sistema de rastreamento");
    expect(text).not.toMatch(/R\$|Plano de interesse|Mensalidade/);
  });
  it("omite o tamanho da operação quando vazio", () => {
    const text = messageFrom(buildWhatsAppLeadUrl({ ...lead, vehicles: " " }));
    expect(text).not.toContain("Tamanho da operação");
  });
});
