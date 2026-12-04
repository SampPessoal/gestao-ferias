import { describe, expect, it } from "vitest";
import { ehPerguntaDePonto } from "./juliaPonto";
import { normalizar } from "./julia";

describe("Júlia: perguntas de ponto", () => {
  it("reconhece perguntas sobre marcações", () => {
    expect(ehPerguntaDePonto(normalizar("registros de ponto de hoje"))).toBe(true);
    expect(ehPerguntaDePonto(normalizar("quem bateu ponto ontem"))).toBe(true);
    expect(ehPerguntaDePonto(normalizar("marcações do João"))).toBe(true);
  });
  it("não confunde com feriado ou com dúvida sobre a página", () => {
    expect(ehPerguntaDePonto(normalizar("dia 20 é ponto facultativo?"))).toBe(false);
    expect(ehPerguntaDePonto(normalizar("onde fica a tela de ponto"))).toBe(false);
    expect(ehPerguntaDePonto(normalizar("quem faz aniversário hoje"))).toBe(false);
  });
});
