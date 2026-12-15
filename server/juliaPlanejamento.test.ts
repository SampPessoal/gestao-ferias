import { describe, expect, it } from "vitest";
import { numeroDoPlanejamento, tentarPlanejamento } from "./juliaPlanejamento";
import type { Colab } from "./julia";

const c = (id: number, nome: string): Colab => ({ id, nome, status: "ativo", cpf: null, cargo: null, admissao: null, dataNascimento: null, periodoAquisitivo: null, vencimento: null, dataLimite: null, saldo: 30, diasDireito: 30, temSeguroVida: null, valorSeguroVida: null, valorVR: null, valorVT: null, auxilioVeiculo: null, celular: null, emailCorporativo: null, empresa: "SOLAR", setor: null, seguroEmpresa: null });
const cs = [c(1, "IGOR SANTOS DA SILVA"), c(2, "TALITA OLIVEIRA GOMES")];

describe("Júlia — planejamento de férias", () => {
  it("número do planejamento", () => {
    expect(numeroDoPlanejamento("planejamento 2 do igor")).toBe(2);
    expect(numeroDoPlanejamento("terceiro planejamento")).toBe(3);
    expect(numeroDoPlanejamento("planejar ferias")).toBeNull();
  });
  it("prévia com fim, retorno e venda", async () => {
    const r = await tentarPlanejamento("planejar férias da Talita dia 04/01/2027, 20 dias, planejamento 1, com venda", cs);
    expect(r?.acao?.tipo).toBe("planejamento");
    const it0 = r!.acao!.itens[0];
    expect(it0.id).toBe(2);
    expect(it0.dados).toEqual({ n: 1, texto: "04/01/2027 a 23/01/2027", venda: 1 });
    expect(it0.cols).toContain("25/01/2027"); // 23 é sábado → volta segunda 25
  });
  it("período de/até conta os dias", async () => {
    const r = await tentarPlanejamento("planejamento 2 do Igor de 05/07/2027 a 19/07/2027 sem venda", cs);
    expect(r?.acao?.itens[0].dados).toEqual({ n: 2, texto: "05/07/2027 a 19/07/2027", venda: 0 });
  });
  it("avisa saída fora da regra e pergunta o que falta", async () => {
    const r = await tentarPlanejamento("planejar ferias do igor dia 07/01/2027, 30 dias, planejamento 3", cs);
    expect(r?.texto).toContain("quinta");
    expect((await tentarPlanejamento("planejar ferias do igor dia 04/01/2027, 30 dias", cs))?.texto).toContain("1, 2 ou 3");
    expect((await tentarPlanejamento("planejar ferias do igor dia 04/01/2027 planejamento 1", cs))?.texto).toContain("Quantos dias");
  });
  it("limpar", async () => {
    const r = await tentarPlanejamento("limpar planejamento 3 do igor", cs);
    expect(r?.acao?.itens[0].dados).toEqual({ n: 3, texto: null, venda: 0 });
  });
  it("não pega outras perguntas", async () => {
    expect(await tentarPlanejamento("férias do igor", cs)).toBeNull();
    expect(await tentarPlanejamento("relatorio de planejamento de todos", cs)).toBeNull();
  });
});
