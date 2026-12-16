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
    ).toContain("Pare de pagar chip parado.");
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/R\$|\/mês|mensalidade|Simulador|Planos/i);
    const exact = screen.getAllByRole("link", {
      name: /diagnóstico grátis dos meus chips/i,
    });
    expect(exact.length).toBeGreaterThanOrEqual(2);
    const toForm = container.querySelectorAll('a[href="#demonstracao"]');
    expect(toForm.length).toBeGreaterThanOrEqual(6);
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
});
