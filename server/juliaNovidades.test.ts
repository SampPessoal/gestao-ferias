import { describe, expect, it, vi } from "vitest";
vi.mock("./folgasListas", () => ({ lerTodas: async () => LISTAS }));
import { acharVarias, nomeDaNovaLista, tentarNovidades } from "./juliaNovidades";
import type { Colab } from "./julia";

const c = (id: number, nome: string, status = "ativo") => ({ id, nome, status, empresa: "SOLAR", setor: "Implantação" } as unknown as Colab);
const CS = [c(1, "GLEDSON SANTIAGO"), c(2, "RAMON PARAGUASSU RANGEL CARDOSO"), c(3, "DAVI SANTOS"), c(4, "DANIELA VILAS BOAS"), c(5, "MARCOS MOTA")];
let LISTAS: any[] = [];

describe("Júlia — folgas a tirar", () => {
  it("nome da nova lista", () => {
    expect(nomeDaNovaLista("registrar nas folgas a tirar do novembro azul: gledson, ramon")).toBe("novembro azul");
    expect(nomeDaNovaLista("cria a lista outubro rosa com a daniela e o marcos")).toBe("outubro rosa");
    expect(nomeDaNovaLista('cria a lista "Dia do RH" com o davi')).toBe("Dia do RH");
  });
  it("acha várias pessoas separadas por vírgula e 'e'", () => {
    const r = acharVarias("gledson, ramon paraguassu e davi santos, fulano inexistente", CS);
    expect(r.achados.map((x) => x.id)).toEqual([1, 2, 3]);
    expect(r.naoAchei).toEqual(["fulano inexistente"]);
  });
  it("cria a lista com prévia", async () => {
    LISTAS = [];
    const r = await tentarNovidades("Júlia, registra nas folgas a tirar do Novembro Azul: Gledson, Ramon e Davi", CS);
    expect(r?.acao?.tipo).toBe("folgaListaIncluir");
    expect(r?.acao?.itens.map((i) => i.id)).toEqual([1, 2, 3]);
    expect(r?.acao?.itens[0].dados.nomeLista).toBe("Novembro Azul");
  });
  it("já tirou / tirar da lista / consulta numa lista existente", async () => {
    LISTAS = [{ id: "x1", nome: "Novembro Azul", prazo: null, obs: null, criadoEm: "2026-11-03", criadoPor: null,
      pessoas: [{ colaboradorId: 1, status: "pendente" }, { colaboradorId: 2, status: "pendente" }, { colaboradorId: 3, status: "tirou" }] }];
    const t = await tentarNovidades("o Gledson já tirou a folga do novembro azul dia 28/11", CS);
    expect(t?.acao?.tipo).toBe("folgaListaTirou");
    expect(t?.acao?.itens[0].dados).toMatchObject({ lista: "x1", data: `${new Date().getFullYear()}-11-28` });
    const rm = await tentarNovidades("tirar o Ramon da lista Novembro Azul", CS);
    expect(rm?.acao?.tipo).toBe("folgaListaRemover");
    const q = await tentarNovidades("quem falta tirar folga do novembro azul?", CS);
    expect(q?.tabela?.linhas.length).toBe(2);
    const inc = await tentarNovidades("incluir a Daniela e o Gledson na lista novembro azul", CS);
    expect(inc?.acao?.itens.map((i) => i.id)).toEqual([4]);
  });
  it("meia folga nas listas", async () => {
    LISTAS = [{ id: "x1", nome: "Novembro Azul", prazo: null, obs: null, criadoEm: "2026-11-03", criadoPor: null,
      pessoas: [{ colaboradorId: 1, status: "pendente", meia: true }, { colaboradorId: 2, status: "pendente" }] }];
    const inc = await tentarNovidades("incluir a Daniela na lista novembro azul com meia folga", CS);
    expect(inc?.acao?.itens[0].dados).toMatchObject({ nomeLista: "Novembro Azul", meia: 1 });
    const t = await tentarNovidades("o Gledson já tirou a folga do novembro azul dia 28/11", CS);
    expect(t?.acao?.itens[0].dados).toMatchObject({ meia: 1, periodo: "tarde", horaInicio: "13:00", horaFim: "18:00" });
    const t2 = await tentarNovidades("o Ramon já tirou a folga do novembro azul hoje", CS);
    expect(t2?.acao?.itens[0].dados.meia).toBeUndefined();
  });
  it("folga comum com data não vira lista", async () => {
    expect(await tentarNovidades("registrar folga compensatória do Igor dia 05/12", CS)).toBeNull();
    expect(await tentarNovidades("registrar folga novembro azul do Gledson dia 31/12", CS)).toBeNull();
  });
});

import { textoSimples } from "./configIA";
describe("texto da IA no chat", () => {
  it("tira a marcação", () => {
    expect(textoSimples("**Passo a passo:**\n1. Acesse **Relação de Folgas**\n---\n- *\"registrar folga\"*")).toBe("Passo a passo:\n1. Acesse Relação de Folgas\n\n• \"registrar folga\"");
  });
});

import { feriasAtrasadas } from "./juliaNovidades";
describe("férias atrasadas", () => {
  const cs = [
    { id: 1, nome: "ANA", status: "ativo", saldo: 30, dataLimite: "2026-11-01", empresa: "SOLAR" },
    { id: 2, nome: "BIA", status: "ativo", saldo: 10, dataLimite: "2027-01-15", empresa: "SOLAR" },
    { id: 3, nome: "CAU", status: "ativo", saldo: 0, dataLimite: "2026-10-01", empresa: "SOLAR" },
    { id: 4, nome: "DUDA", status: "ativo", saldo: 30, dataLimite: "2027-06-01", empresa: "SOLAR" },
  ] as unknown as Colab[];
  it("lista quem passou e quem vence em 60 dias (com saldo)", () => {
    const r = feriasAtrasadas("quem esta com ferias atrasadas", cs, "2026-12-11")!;
    expect(r.tabela!.linhas.map((l) => l[0])).toEqual(["Ana", "Bia"]);
    expect(r.texto).toMatch(/^1 já passaram/);
  });
  it("não pega pergunta comum de férias", () => expect(feriasAtrasadas("quem esta de ferias hoje", cs)).toBeNull());
});

describe("já folgou / dar baixa", () => {
  it("entende 'já folgou ontem, dar baixa no Novembro Azul'", async () => {
    LISTAS = [{ id: "x1", nome: "Novembro Azul", prazo: null, obs: null, criadoEm: "2026-11-03", criadoPor: null, pessoas: [{ colaboradorId: 4, status: "pendente" }] }];
    const r = await tentarNovidades("a Daniela Vilas ja folgou ontem, pode dar baixa no novembro azul", CS);
    expect(r?.acao?.tipo).toBe("folgaListaTirou");
    expect(r?.acao?.itens[0].id).toBe(4);
  });
});
