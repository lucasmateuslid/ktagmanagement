// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Landing from "../Landing";
afterEach(cleanup);
describe("landing consultiva", () => {
  it("promete o diagnóstico e não mostra preço em lugar nenhum", () => {
    const { container } = render(<Landing />);
    expect(
      screen.getByRole("heading", { level: 1 }).textContent,
    ).toContain("Gestão de chips, rastreadores e tags. Recuperação de veículos.");
    // Valores de veículos recuperados (exemplo ilustrativo) ficam em [data-recovery]; o resto não pode ter preço.
    const clone = container.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("[data-recovery]").forEach((node) => node.remove());
    expect(clone.textContent ?? "").not.toMatch(/R\$|\/mês|Simulador|Planos/i);
    const exact = screen.getAllByRole("link", {
      name: /diagnóstico grátis da minha operação/i,
    });
    expect(exact.length).toBeGreaterThanOrEqual(1);
    const toForm = container.querySelectorAll('a[href="#demonstracao"]');
    expect(toForm.length).toBeGreaterThanOrEqual(5);
  });
  it("mostra os logos da prova social com texto alternativo", () => {
    render(<Landing />);
    expect(screen.getByAltText("Logo da Lock Proteção Veicular")).toBeTruthy();
    expect(screen.getByAltText("Logo da Mercosul Proteção Veicular")).toBeTruthy();
  });
  it("escolher o modo de uso muda o resumo do formulário", () => {
    render(<Landing />);
    fireEvent.click(screen.getByRole("button", { name: /Não tem\? Comece completo/ }));
    expect(screen.getAllByText(/Monitora 360 como sistema de rastreamento/).length).toBeGreaterThan(0);
  });
  it("lista as conexões pedidas e não cita Traccar nem K-TAG", () => {
    const { container } = render(<Landing />);
    const strip = container.querySelector(".integration-strip")!;
    const names = Array.from(strip.querySelectorAll("strong")).map(
      (node) => node.textContent,
    );
    expect(names).toEqual(["SGA", "Ileva", "Rastrosystem", "RedeVeiculos", "Siprov"]);
    expect(container.textContent).not.toMatch(/Traccar|K-TAG/i);
  });
  it("o formulário pergunta uma coisa por vez e termina no WhatsApp", () => {
    render(<Landing />);
    const answer = (label: RegExp, value: string, button: RegExp) => {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: button }));
    };
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    expect(screen.getByRole("alert").textContent).toContain("nome");
    answer(/Seu nome/, "Lucas Silva", /^Continuar/);
    answer(/Empresa ou associação/, "Proteção Sul", /^Continuar/);
    answer(/Cidade onde opera/, "Natal/RN", /^Continuar/);
    answer(/WhatsApp com DDD/, "84999999999", /^Continuar/);
    expect(screen.getByRole("heading", { name: "Nos conte a sua dor." })).toBeTruthy();
    answer(/O que mais pesa/, "Pago chip parado todo mês", /^Finalizar/);
    expect(screen.getByRole("heading", { name: "Agora vem falar com a gente." })).toBeTruthy();
    const link = screen.getByRole("link", { name: /Falar com a equipe no WhatsApp/ });
    expect(link.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/558440028922\?text=/);
    expect(decodeURIComponent(link.getAttribute("href")!)).toContain("Cidade onde opera: Natal/RN");
  });
});
