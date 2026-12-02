import { describe, expect, it, vi } from "vitest";

vi.mock("./aniversarioFotos", () => ({ idsComFoto: async () => new Map([[1, "2026-11-28T10:00:00Z"], [3, "2026-11-28T10:00:00Z"]]) }));
import { tentarCards } from "./juliaCards";

const base = { cpf: null, admissao: null, valorVR: null, valorVT: null, temSeguroVida: false, valorSeguroVida: null, seguroEmpresa: null, empresa: "SUDOESTE", setor: "Live", saldo: 30, dataLimite: null, vencimento: null };
const cs = [
  { ...base, id: 1, nome: "SILVIA UCHOA LINS", status: "ativo", dataNascimento: "1980-12-02" },
  { ...base, id: 2, nome: "JOAO VITOR PRATES", status: "ativo", dataNascimento: "1995-12-15" },
  { ...base, id: 3, nome: "ANA PAULA SOUZA", status: "ativo", dataNascimento: "1990-12-20" },
  { ...base, id: 4, nome: "CARLOS MENDES", status: "inativo", dataNascimento: "1988-12-05" },
  { ...base, id: 5, nome: "LUCIA REIS", status: "ativo", dataNascimento: "1991-07-09" },
] as any;

describe("Júlia: cards de aniversário", () => {
  it("card de uma pessoa com foto: manda baixar com a data do aniversário", async () => {
    for (const p of ["card de aniversário da Silvia", "CARD DE ANIVERSARIO DA SILVIA UCHOA", "gera o cartão de aniversário da silvia lins", "card da Silvia"]) {
      const r = (await tentarCards(p, cs))!;
      expect(r.cards).toEqual([{ colaboradorId: 1, nome: "SILVIA UCHOA LINS", dia: 2, mes: 12 }]);
    }
  });
  it("sem foto: explica onde enviar e não baixa nada", async () => {
    const r = (await tentarCards("card de aniversário do João Vitor", cs))!;
    expect(r.cards).toBeUndefined();
    expect(r.texto).toMatch(/Ainda não tenho a foto de Joao/);
    expect(r.texto).toMatch(/Enviar fotos do mês/);
  });
  it("cards do mês: só ativos, só quem tem foto, e lista quem falta", async () => {
    const r = (await tentarCards("cards dos aniversariantes de dezembro", cs))!;
    expect(r.cards?.map((c) => c.colaboradorId)).toEqual([1, 3]);
    expect(r.texto).toMatch(/Falta a foto de 1: Joao/);
    expect(r.tabela?.linhas.length).toBe(3);
  });
  it("nome que não existe não baixa o mês inteiro", async () => {
    const r = (await tentarCards("card de aniversário do Xavierzinho", cs))!;
    expect(r.cards).toBeUndefined();
    expect(r.texto).toMatch(/Não encontrei/);
  });
  it("card pela data: dia/mês ou só o dia", async () => {
    const r = (await tentarCards("quero o card de aniversario do dia 02/12", cs))!;
    expect(r.cards?.map((c) => c.colaboradorId)).toEqual([1]);
    const s = (await tentarCards("cards do dia 20 de dezembro", cs))!;
    expect(s.cards?.map((c) => c.colaboradorId)).toEqual([3]);
    const n = (await tentarCards("card de aniversário do dia 19/12", cs))!;
    expect(n.texto).toBe("Ninguém faz aniversário em 19/12.");
  });
  it("não se mete em outros pedidos", async () => {
    expect(await tentarCards("aniversariantes de dezembro", cs)).toBeNull();
    expect(await tentarCards("relatório de aniversariantes de dezembro", cs)).toBeNull();
    expect(await tentarCards("plano da Silvia", cs)).toBeNull();
  });
});
