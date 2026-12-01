import { describe, expect, it, vi } from "vitest";

vi.mock("./db", async () => {
  const S = await import("../drizzle/schema");
  const odonto = [
    { empresa: "SUDOESTE", tipo: "T", nome: "WELLINGTON WANDERLEY DE MORAES", numeroOdontoprev: "657852900", titularNumeroOdontoprev: null, parentesco: "", plano: "Master", valor: "99.90", ativo: true },
    { empresa: "SUDOESTE", tipo: "D", nome: "ANA BEATRIZ SAMPAIO WANDERLEY", numeroOdontoprev: "657852901", titularNumeroOdontoprev: "657852900", parentesco: "Filho(a)", plano: "Master", valor: "99.90", ativo: true },
    { empresa: "FREIRE", tipo: "T", nome: "ANA CAROLINA ASSIS", numeroOdontoprev: "656100000", titularNumeroOdontoprev: null, parentesco: "", plano: "Integral DOC", valor: "13.90", ativo: true },
  ];
  return { getDb: async () => ({ select: () => ({ from: (t: unknown) => ({ where: async () => (t === S.planoOdontologico ? odonto : []) }) }) }) };
});
import { tentarRelatorio } from "./juliaRelatorios";

describe("relação de dependentes", () => {
  it("a frase do usuário: relação dos dependentes do plano odontológico", async () => {
    const r = (await tentarRelatorio("quero uma relação dos dependentes do plano odontologico", []))!;
    expect(r.titulo).toBe("Plano odontológico — dependentes");
    expect(r.planilha!.linhas).toEqual([["SUDOESTE", "Ana Beatriz Sampaio Wanderley", "Filho(a)", "Wellington Wanderley de Moraes", "657852901", "657852900", "Master", 99.9]]);
    expect(r.tabela!.linhas[0][7]).toBe("99,90"); // prévia no chat
  });
  it("só titulares e lista completa", async () => {
    expect((await tentarRelatorio("relação dos titulares do odonto", []))!.planilha!.linhas).toHaveLength(2);
    expect((await tentarRelatorio("listagem do odontológico", []))!.planilha!.linhas).toHaveLength(3);
  });
  it("explicação da página continua sendo explicação", async () => {
    expect(await tentarRelatorio("como funciona a relação de férias", [])).toBeNull();
  });
});

describe("dependentes sem dizer de onde", () => {
  it("pergunta de onde em vez de gerar outro relatório", async () => {
    const r = (await tentarRelatorio("relacao quero saber sobre dependentes", []))!;
    expect(r.texto).toBe("Dependentes de onde?");
    expect(r.planilha).toBeUndefined();
  });
});
