import { describe, expect, it } from "vitest";
import { avisoCpf, cpfValido } from "../shared/cpf";
import { sobrepoe } from "./validacoes";

describe("CPF", () => {
  it("aceita CPF válido e recusa inválido", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(avisoCpf("")).toBe("");
    expect(avisoCpf("529.982")).toBe("CPF incompleto");
    expect(avisoCpf("52998224724")).toBe("CPF inválido: confira os números");
  });
});

describe("férias sobrepostas", () => {
  it("no dia do retorno pode começar outra", () => {
    expect(sobrepoe({ saida: "2026-12-01", retorno: "2026-12-11" }, { saida: "2026-12-11", retorno: "2026-12-21" })).toBe(false);
    expect(sobrepoe({ saida: "2026-12-01", retorno: "2026-12-11" }, { saida: "2026-12-10", retorno: "2026-12-21" })).toBe(true);
    expect(sobrepoe({ saida: "2026-12-05", retorno: "2026-12-08" }, { saida: "2026-12-01", retorno: "2026-12-21" })).toBe(true);
  });
});

import { naoEntendeu } from "./juliaNaoEntendidas";
describe("Júlia: pergunta não entendida", () => {
  it("reconhece as respostas de 'não entendi'", () => {
    expect(naoEntendeu("Não entendi a pergunta. Experimente um destes exemplos:")).toBe(true);
    expect(naoEntendeu('Não encontrei ninguém com "faz amanha".')).toBe(true);
    expect(naoEntendeu("19 aniversariante(s) em Dezembro:")).toBe(false);
  });
});
