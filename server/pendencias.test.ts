import { describe, expect, it } from "vitest";
import { montarSecoes } from "./pendencias";

const c = (id: number, nome: string, extra: Record<string, unknown> = {}) => ({
  id, nome, status: "ativo", cpf: "52998224725", dataNascimento: "1990-01-01", admissao: "2020-01-01", setorId: 1, dataLimite: "2027-06-01", saldo: 30, temSeguroVida: true, ...extra,
});
const vazio = { fotos: new Set<number>(), exames: [], bonus: [], atestados: [], planos: [], auxilios: [] };

describe("Pendências do mês", () => {
  const hoje = "2026-12-04";
  it("aniversariante sem foto até o fim do próximo mês (com foto não entra)", () => {
    const s = montarSecoes({ ...vazio, hoje, fotos: new Set([2]), colabs: [c(1, "ANA LIMA", { dataNascimento: "1990-12-08" }), c(2, "BIA SOUZA", { dataNascimento: "1991-12-09" }), c(3, "CAIO REIS", { dataNascimento: "1992-02-10" })] as any });
    const f = s.find((x) => x.chave === "fotos")!;
    expect(f.itens.map((i) => i.nome)).toEqual(["Ana Lima"]);
    expect(f.itens[0].urgente).toBe(true);
  });
  it("desligado ainda com plano, seguro e notebook", () => {
    const s = montarSecoes({ ...vazio, hoje, colabs: [c(1, "ANA LIMA", { status: "inativo", temSeguroVida: true })] as any,
      planos: [{ colaboradorId: null, cpf: "52998224725", tipo: "T", nome: "ANA LIMA", odonto: false }], auxilios: [{ colaboradorId: 1, tipo: "notebook" }] });
    expect(s.find((x) => x.chave === "desligados")!.itens[0].detalhe).toBe("ainda com plano de saúde, seguro de vida, auxílio notebook");
  });
  it("cadastro incompleto (Kayla dispensada) e atestado com dias diferentes", () => {
    const s = montarSecoes({ ...vazio, hoje, colabs: [c(1, "ANA LIMA", { cpf: null }), c(2, "KAYLA DA HORA", { cpf: null, dataNascimento: null })] as any,
      atestados: [{ colaboradorId: 1, dataInicio: "2026-11-03", dataFim: "2026-11-05", diasAfastamento: 1 }, { colaboradorId: 1, dataInicio: "2026-11-10", dataFim: "2026-11-11", diasAfastamento: 2 }] });
    expect(s.find((x) => x.chave === "cadastro")!.itens).toEqual([{ id: 1, nome: "Ana Lima", detalhe: "sem CPF" }]);
    expect(s.find((x) => x.chave === "atestados")!.itens.map((i) => i.detalhe)).toEqual(["03/11 a 05/11: lançado 1 dia(s), pelas datas são 3"]);
  });
  it("férias com limite em até 60 dias e bônus a pagar", () => {
    const s = montarSecoes({ ...vazio, hoje, colabs: [c(1, "ANA LIMA", { dataLimite: "2026-12-20", saldo: 10 }), c(2, "BIA SOUZA", { dataLimite: "2027-03-20" })] as any,
      bonus: [{ id: 9, indicadorId: 1, nomeIndicador: "ANA LIMA", nomeIndicado: "JOAO", dataPagamentoPrevisto: "2026-12-01", status: "pendente" }] });
    expect(s.find((x) => x.chave === "ferias")!.itens.map((i) => i.nome)).toEqual(["Ana Lima"]);
    const b = s.find((x) => x.chave === "bonus")!.itens[0];
    expect(b.detalhe).toBe("indicou Joao · pagar 01/12/2026 (há 3 dia(s))");
    expect(b.urgente).toBe(true);
  });
});
