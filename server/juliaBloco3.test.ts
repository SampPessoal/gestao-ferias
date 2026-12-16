import { describe, expect, it, vi } from "vitest";

const BONUS = [{ id: 30002, nomeIndicador: "ERE BARBOSA DE FREITAS MATOS", nomeIndicado: "GABRIELE SOUZA DOS SANTOS", empresa: "SUDOESTE", dataAdmissaoIndicado: "2026-08-17", dataPagamentoPrevisto: "2026-11-17", dataPagamentoEfetivo: null, valorBonus: "1000.00", status: "pendente" }];
vi.mock("./crechePiso", () => ({
  lerPisoCreche: async () => ({ piso: 1888.24, atualizadoEm: null, atualizadoPor: null }),
  pisoValido: (v: number) => v >= 500 && v <= 20000, gravarPisoCreche: async () => {},
}));
vi.mock("./db", () => ({
  getMovimentacaoBonusIndicacao: async () => BONUS,
  getMovimentacaoSeguroVida: async () => [{ nomeColaborador: "IGOR SANTOS SILVA", empresa: "SUDOESTE", tipo: "incluir", data: "2026-11-10" }],
  getMovimentacaoAuxilioNotebook: async () => [], getMovimentacaoPlanoSaude: async () => [], getMovimentacaoValeTransporte: async () => [],
  getMovimentacaoAuxilioCreche: async () => [],
  getAuxilioNotebookAtivos: async () => [{ nomeColaborador: "ANA CAROLINA", empresa: "FREIRE", dataInicio: "2026-01-05", valor: "150.00" }],
  getAuxilioCrecheAtivos: async () => [],
  createMovimentacaoAuxilioCreche: async () => {}, createMovimentacaoAuxilioNotebook: async () => {}, createMovimentacaoBonusIndicacao: async () => {},
  createMovimentacaoSeguroVida: async () => {}, createMovimentacaoValeTransporte: async () => {}, updateMovimentacaoBonusIndicacao: async () => {},
}));
import { tentarBloco3 } from "./juliaBloco3";

let id = 1;
const C = (nome: string, o: Record<string, unknown> = {}) => ({ id: id++, nome, status: "ativo", empresa: "SUDOESTE", admissao: "2026-09-10", auxilioVeiculo: null, ...o }) as any;
const cs = [C("IGOR SANTOS SILVA"), C("LORENA LINDSEY COELHO DUARTE SANTOS"), C("ERE BARBOSA DE FREITAS MATOS"), C("GABRIELE SOUZA DOS SANTOS"), C("DIJALMA GUIMARAES", { auxilioVeiculo: "1000.00" }), C("YAN FREIRE DA SILVA CERQUEIRA")];

describe("Júlia — Bloco 3", () => {
  it("consulta a movimentação do mês", async () => {
    const r = (await tentarBloco3("movimentação de novembro", cs))!;
    expect(r.titulo).toMatch(/novembro/);
    expect(r.tabela!.linhas[0][0]).toBe("Seguro de vida");
  });
  it("bônus pendentes e marcar como pago", async () => {
    expect((await tentarBloco3("bônus pendentes", cs))!.tabela!.linhas).toHaveLength(1);
    const p = (await tentarBloco3("marcar o bônus do Ere Barbosa como pago", cs))!;
    expect(p.acao!.tipo).toBe("movBonusPago");
    expect(p.acao!.itens[0].id).toBe(30002);
  });
  it("lançar bônus de indicação", async () => {
    const r = (await tentarBloco3("lançar bônus de indicação: Igor Santos indicou a Lorena Lindsey, admitida em 10/09/2026", cs))!;
    expect(r.acao!.itens[0].dados).toMatchObject({ nomeIndicado: "LORENA LINDSEY COELHO DUARTE SANTOS", adm: "2026-09-10", valor: 1000 });
  });
  it("auxílios ativos com veículo", async () => {
    const r = (await tentarBloco3("quem tem auxílio", cs))!;
    expect(r.tabela!.linhas.map((l) => l[0])).toEqual(["Notebook", "Veículo"]);
  });
  it("auxílio notebook e creche", async () => {
    const n = (await tentarBloco3("lançar auxílio notebook do Igor Santos de 150", cs))!;
    expect(n.acao!.itens[0].dados).toMatchObject({ tipo: "incluir", valor: 150 });
    const c = (await tentarBloco3("lançar auxílio creche do Igor Santos para o filho Pedro Silva, nascido em 10/05/2024, valor 300", cs))!;
    expect(c.acao!.itens[0].dados).toMatchObject({ filho: "PEDRO SILVA", nasc: "2024-05-10", valor: 300 });
  });
  it("cancelamento do auxílio notebook (falado ou com erro do ditado)", async () => {
    for (const frase of [
      "movimentação do mês resiste e cancelamento de auxílio notebook para Yan Freire",
      "registre o cancelamento do auxílio notebook do Yan Freire",
      "cancelar auxílio notebook do Yan Freire",
    ]) {
      const r = (await tentarBloco3(frase, cs))!;
      expect(r.acao?.tipo, frase).toBe("movNotebook");
      expect(r.acao!.itens[0].dados).toMatchObject({ tipo: "excluir", nome: "YAN FREIRE DA SILVA CERQUEIRA" });
    }
  });
  it("auxílio babá com a regra da creche", async () => {
    const r = (await tentarBloco3("lançar auxílio babá do Igor Santos para o filho Pedro Silva, nascido em 10/05/2026", cs))!;
    expect(r.acao!.titulo).toBe("Auxílio babá");
    expect(r.acao!.itens[0].dados).toMatchObject({ filho: "PEDRO SILVA", obs: "[Babá]", valor: 566.47 });
  });
  it("piso da creche: consultar e alterar", async () => {
    const q = (await tentarBloco3("qual o piso da creche", cs))!;
    expect(q.texto).toContain("1.888,24");
    expect(q.acao).toBeUndefined();
    for (const frase of ["alterar o piso da creche para 1.950,00", "mudar salário base do auxílio creche para 1950", "trocar o piso do auxílio babá para R$ 1.950"]) {
      const r = (await tentarBloco3(frase, cs))!;
      expect(r.acao?.tipo, frase).toBe("pisoCreche");
      expect(r.acao!.itens[0].dados, frase).toMatchObject({ piso: 1950, anterior: 1888.24 });
    }
    expect((await tentarBloco3("alterar o piso da creche", cs))!.texto).toContain("Qual o novo piso");
  });
  it("movimentação de VT", async () => {
    const r = (await tentarBloco3("registrar na movimentação a exclusão do VT do Igor Santos", cs))!;
    expect(r.acao!.tipo).toBe("movVT");
    expect(r.acao!.itens[0].dados.tipo).toBe("excluir");
  });
  it("não pega outros pedidos", async () => {
    expect(await tentarBloco3("incluir a Lorena no seguro", cs)).toBeNull();
    expect(await tentarBloco3("como funciona a movimentação do mês", cs)).toBeNull();
    expect(await tentarBloco3("plano do Igor Santos", cs)).toBeNull();
  });
});
