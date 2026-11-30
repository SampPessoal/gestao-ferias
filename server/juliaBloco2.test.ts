import { describe, expect, it, vi } from "vitest";

// Banco falso: só o necessário para as prévias do Bloco 2
const BEN_SAUDE = [
  { id: 10, empresa: "SUDOESTE", numeroBeneficiario: "093977871", nome: "WELLINGTON WANDERLEY DE MORAES", tipo: "T", plano: "967077", idade: 45, mensalidade: "979.09", colaboradorId: 1, titularNumeroBeneficiario: null, ativo: true },
  { id: 11, empresa: "SUDOESTE", numeroBeneficiario: "093977874", nome: "ANA BEATRIZ DE MORAES", tipo: "D", plano: "967077", idade: 12, mensalidade: "395.92", colaboradorId: 1, titularNumeroBeneficiario: "093977871", ativo: true },
];
const BEN_ODONTO = [{ id: 20, empresa: "SUDOESTE", numeroOdontoprev: "657852900", nome: "WELLINGTON WANDERLEY DE MORAES", tipo: "T", plano: "Master", valor: "99.90", colaboradorId: 1, titularNumeroOdontoprev: null, ativo: true }];
vi.mock("./db", () => ({
  getDb: async () => ({
    select: () => ({ from: (tab: any) => ({ where: async () => (tab?.numeroOdontoprev ? BEN_ODONTO : tab?.valorSeguroVida ? [{ id: 4, nome: "SUDOESTE", valorSeguroVida: "6.33" }] : BEN_SAUDE) }) }),
  }),
  getValorPorFaixaEtaria: async (_e: string, cod: string, idade: number) => ({ valorTitular: cod === "967067" ? 500 + idade : 900, valorDependente: 300 }),
  getProximoNumeroBeneficiario: async () => "097775999",
  createPlanoSaude: async () => ({}), updatePlanoSaude: async () => ({}), alterarValorSeguroEmpresa: async () => ({}),
}));
import { tentarBloco2 } from "./juliaBloco2";

let id = 1;
const C = (nome: string, o: Record<string, unknown> = {}) => ({ id: id++, nome, status: "ativo", empresa: "SUDOESTE", dataNascimento: "1990-06-01", cpf: "12345678901", ...o }) as any;
const cs = [C("WELLINGTON WANDERLEY DE MORAES"), C("IGOR SANTOS SILVA")];

describe("Júlia — Bloco 2 (prévias)", () => {
  it("incluir titular no plano com número", async () => {
    const r = (await tentarBloco2("incluir o Igor Santos no plano de saúde Prata QC, número 123456789", cs))!;
    expect(r.acao!.tipo).toBe("planoIncluir");
    expect(r.acao!.itens[0].dados).toMatchObject({ numero: "123456789", plano: "967067", tipo: "T", empresa: "SUDOESTE" });
  });
  it("sem número usa o provisório", async () => {
    const r = (await tentarBloco2("incluir o Igor Santos no plano de saúde Prata QC", cs))!;
    expect(r.acao!.itens[0].dados.numero).toBe("097775999");
    expect(r.texto).toMatch(/provisório/);
  });
  it("dependente", async () => {
    const r = (await tentarBloco2("incluir dependente Maria Clara de Moraes, filha do Wellington Wanderley, no plano de saúde, nascida em 10/05/2015", cs))!;
    expect(r.acao!.itens[0].dados).toMatchObject({ nome: "MARIA CLARA DE MORAES", tipo: "D", tipoDepend: "Filho/Filha", titular: "093977871", plano: "967077" });
  });
  it("excluir titular leva os dependentes", async () => {
    const r = (await tentarBloco2("excluir o Wellington Wanderley do plano de saúde", cs))!;
    expect(r.acao!.itens.map((i) => i.id)).toEqual([10, 11]);
  });
  it("trocar plano da família", async () => {
    const r = (await tentarBloco2("trocar o plano do Wellington Wanderley para Prata QC", cs))!;
    expect(r.acao!.itens.map((i) => i.dados.plano)).toEqual(["967067", "967067"]);
  });
  it("odonto: trocar e incluir", async () => {
    const r = (await tentarBloco2("trocar o odonto do Wellington Wanderley para Integral DOC", cs))!;
    expect(r.acao!.itens[0].dados).toEqual({ plano: "Integral DOC", valor: 13.9 });
    const i = (await tentarBloco2("incluir o Igor Santos no odonto Master, número 657000111", cs))!;
    expect(i.acao!.itens[0].dados).toMatchObject({ numero: "657000111", plano: "Master", valor: 99.9 });
  });
  it("valor do seguro da empresa", async () => {
    const r = (await tentarBloco2("alterar o valor do seguro da Sudoeste para 6,50", cs))!;
    expect(r.acao!.itens[0].dados.valor).toBe(6.5);
  });
  it("não pega consultas", async () => {
    expect(await tentarBloco2("plano do Wellington Wanderley", cs)).toBeNull();
    expect(await tentarBloco2("incluir a Lorena no seguro", cs)).toBeNull();
  });
});

import { lerDependente } from "./juliaBloco2";
describe("lerDependente", () => {
  it("nome com 'de' no meio", () => {
    expect(lerDependente("incluir dependente maria clara de moraes, filha do wellington wanderley, no plano de saude")).toEqual({ nomeDep: "MARIA CLARA DE MORAES", titular: "wellington wanderley" });
    expect(lerDependente("incluir dependente joao pedro conjuge da ana carolina no odonto numero 1")).toEqual({ nomeDep: "JOAO PEDRO", titular: "ana carolina" });
  });
});

import { acharTitular } from "./juliaBloco2";
describe("acharTitular", () => {
  it("acha pelo CPF e pelo nome com números colados", () => {
    const ben = [
      { tipo: "T", colaboradorId: null, cpf: "98765432100", nome: "FULANO DE TAL" },
      { tipo: "T", colaboradorId: null, cpf: null, nome: "WELLINGTON WANDERLEY DE MORAES131973550" },
    ];
    expect(acharTitular(ben, { id: 9, nome: "FULANO DE TAL", cpf: "987.654.321-00" } as any)?.nome).toBe("FULANO DE TAL");
    expect(acharTitular(ben, { id: 1, nome: "WELLINGTON WANDERLEY DE MORAES", cpf: "" } as any)?.nome).toMatch(/^WELLINGTON/);
  });
});
