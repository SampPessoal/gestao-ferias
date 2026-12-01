import { describe, expect, it, vi } from "vitest";

vi.mock("./db", async () => {
  const S = await import("../drizzle/schema");
  const rows = new Map<unknown, unknown[]>([
    [S.colaboradores, [{ id: 1, nome: "WELLINGTON WANDERLEY DE MORAES", cpf: "111.111.111-11" }]],
    [S.planoSaude, [
      { tipo: "T", colaboradorId: null, cpf: "11111111111", nome: "WELLINGTON", numeroBeneficiario: "093977871", titularNumeroBeneficiario: null, empresa: "SUDOESTE", plano: "967077", idade: 45, mensalidade: "979.09", tipoDepend: "", ativo: true },
      { tipo: "D", colaboradorId: null, cpf: null, nome: "ANA BEATRIZ", numeroBeneficiario: "093977874", titularNumeroBeneficiario: "093977871", empresa: "SUDOESTE", plano: "967077", idade: 12, mensalidade: "395.92", tipoDepend: "Filho/Filha", ativo: true },
      { tipo: "T", colaboradorId: null, cpf: "22222222222", nome: "OUTRO", numeroBeneficiario: "000000001", titularNumeroBeneficiario: null, empresa: "SUDOESTE", plano: "967067", idade: 30, mensalidade: "500", tipoDepend: "", ativo: true },
    ]],
    [S.planoOdontologico, [
      { tipo: "T", colaboradorId: null, cpf: null, nome: "WELLINGTON WANDERLEY DE MORAES", numeroOdontoprev: "657852900", titularNumeroOdontoprev: null, plano: "Master", valor: "99.90", parentesco: "", empresa: "SUDOESTE", ativo: true },
      { tipo: "D", colaboradorId: null, cpf: null, nome: "ANA BEATRIZ", numeroOdontoprev: "657852901", titularNumeroOdontoprev: "657852900", plano: "Master", valor: "99.90", parentesco: "Filho(a)", empresa: "SUDOESTE", ativo: true },
    ]],
    [S.tabelaPrecos, [
      { empresa: "SUDOESTE", codigoPlano: "967067", faixaInicio: 44, faixaFim: 48, valorTitular: "800.00" },
      { empresa: "FREIRE", codigoPlano: "967067", faixaInicio: 44, faixaFim: 48, valorTitular: "1.00" },
    ]],
  ]);
  const q = (t: unknown) => { const p = Promise.resolve(rows.get(t) ?? []); return Object.assign(p, { where: () => Object.assign(Promise.resolve(rows.get(t) ?? []), { catch: (f: any) => Promise.resolve(rows.get(t) ?? []).catch(f) }) }); };
  return { getDb: async () => ({ select: () => ({ from: q }) }) };
});
import { planosDoColaborador } from "./planosColaborador";

describe("planos do colaborador (busca em paralelo)", () => {
  it("mesmos valores: subsídio 70% do Prata QC da empresa/faixa, dependentes e odonto", async () => {
    const p = await planosDoColaborador(1);
    expect(p.saude!.linhas.map((l) => [l.tipo, l.valor, l.empresaPaga, l.colaboradorPaga])).toEqual([["T", 979.09, 560, 419.09], ["D", 395.92, 0, 395.92]]);
    expect(p.saude!.plano).toBe("Ouro QC");
    expect(p.odonto!.linhas.map((l) => [l.tipo, l.empresaPaga])).toEqual([["T", 6.95], ["D", 0]]);
  });
});
