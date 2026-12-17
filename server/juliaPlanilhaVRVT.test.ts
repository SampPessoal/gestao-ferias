import { describe, expect, it } from "vitest";
import { comandoDescontoLote, entenderDesconto, guiaPlanilhaVRVT } from "./juliaPlanilhaVRVT";
import type { Colab } from "./julia";

const c = (id: number, nome: string, empresa: string, setor: string, vr: string | null = "41.22", vt: string | null = null, status = "ativo"): Colab => ({
  id, nome, status, cpf: null, cargo: null, admissao: null, dataNascimento: null, periodoAquisitivo: null, vencimento: null, dataLimite: null,
  saldo: 30, diasDireito: 30, temSeguroVida: null, valorSeguroVida: null, valorVR: vr, valorVT: vt, auxilioVeiculo: null,
  celular: null, emailCorporativo: null, empresa, setor, seguroEmpresa: null,
});
const cs = [
  c(1, "IGOR SANTOS DA SILVA", "SUDOESTE", "Sudoeste Live", "41.22", "11.80"),
  c(2, "LORENA LINDSEY SOUZA", "SUDOESTE", "Fábrica SSA"),
  c(3, "DAVI COSTA LIMA", "SOLAR", "Solar Live"),
  c(4, "ANA CAROLINA ASSIS DE ALMEIDA", "FREIRE", "Freire Live", "41.22", "23.60"),
  c(5, "SEM BENEFICIO NENHUM", "FREIRE", "Freire Live", null, null),
  c(6, "PEDRO DESLIGADO", "SOLAR", "Solar Live", "41.22", null, "inativo"),
];
const hoje = new Date(2026, 11, 17);
const semAusencia = async () => new Map<number, { dias: number; obs: string | null }>();

describe("Júlia — descontos em lote na Planilha VR/VT", () => {
  it("todos, mês de janeiro do ano seguinte", () => {
    const p = entenderDesconto("descontar 1 dia de todos em janeiro", cs, hoje);
    expect(p && !("erro" in p) && { dias: p.dias, mes: p.mes, ano: p.ano, ids: p.alvo.map((x) => x.id).sort() }).toEqual({ dias: 1, mes: 1, ano: 2027, ids: [1, 2, 3, 4] });
  });
  it("o dia 31/12 vira 1 dia com motivo", () => {
    const p = entenderDesconto("descontar o dia 31/12 de todos em janeiro", cs, hoje) as any;
    expect(p.dias).toBe(1);
    expect(p.mes).toBe(1);
    expect(p.motivo).toContain("31/12");
    expect(p.alvo).toHaveLength(4);
  });
  it("por setor, por empresa e Live/Fábrica", () => {
    expect((entenderDesconto("descontar 1 dia da Sudoeste Live em janeiro", cs, hoje) as any).alvo.map((x: Colab) => x.id)).toEqual([1]);
    expect((entenderDesconto("descontar 1 dia da Sudoeste em janeiro", cs, hoje) as any).alvo.map((x: Colab) => x.id).sort()).toEqual([1, 2]);
    expect((entenderDesconto("descontar 1 dia de todos da live em janeiro", cs, hoje) as any).alvo.map((x: Colab) => x.id).sort()).toEqual([1, 3, 4]);
  });
  it("menos alguns nomes", () => {
    const p = entenderDesconto("descontar 1 dia de todos menos Igor e Lorena em janeiro", cs, hoje) as any;
    expect(p.alvo.map((x: Colab) => x.id).sort()).toEqual([3, 4]);
    expect(p.escopo).toContain("menos");
  });
  it("lista de nomes (inclusive nome com 'de')", () => {
    const p = entenderDesconto("descontar 2 dias do Igor, da Lorena e da Ana Carolina Assis de Almeida em janeiro", cs, hoje) as any;
    expect(p.dias).toBe(2);
    expect(p.alvo.map((x: Colab) => x.id).sort()).toEqual([1, 2, 4]);
  });
  it("quem não recebe fica de fora", () => {
    const p = entenderDesconto("descontar 1 dia do Igor e do Sem Beneficio Nenhum em janeiro", cs, hoje) as any;
    expect(p.alvo.map((x: Colab) => x.id)).toEqual([1]);
    expect(p.fora.join(" ")).toContain("não recebe");
  });
  it("prévia soma com a ausência que já existe", async () => {
    const ler = async () => new Map([[1, { dias: 2, obs: "falta" }]]);
    const r = await comandoDescontoLote("descontar 1 dia de todos em janeiro motivo 31/12 pago e nao trabalhado", cs, ler, hoje);
    expect(r?.acao?.tipo).toBe("desconto");
    const igor = r!.acao!.itens.find((i) => i.id === 1)!;
    expect(igor.dados.dias).toBe(3);
    expect(igor.dados.mes).toBe(1);
    expect(igor.dados.ano).toBe(2027);
    expect(String(igor.dados.obs)).toContain("falta | +1d");
    expect(r!.acao!.itens).toHaveLength(4);
  });
  it("retirar devolve e zera", async () => {
    const ler = async () => new Map([[1, { dias: 1, obs: "+1d" }], [3, { dias: 3, obs: null }]]);
    const r = await comandoDescontoLote("retirar o desconto de 1 dia de todos em janeiro", cs, ler, hoje);
    expect(r!.acao!.itens.map((i) => [i.id, i.dados.dias, i.dados.obs])).toEqual([[3, 2, "-1d pela Júlia"], [1, 0, ""]]);
  });
  it("sem mês usa a planilha que abre (mês seguinte)", () => {
    expect((entenderDesconto("descontar 1 dia do Igor", cs, hoje) as any).mes).toBe(1);
  });
  it("comando antigo de uma pessoa continua", async () => {
    const r = await comandoDescontoLote("descontar 5 dias do Igor em dezembro", cs, semAusencia, hoje);
    expect(r!.acao!.itens.map((i) => [i.id, i.dados.dias, i.dados.mes, i.dados.ano])).toEqual([[1, 5, 12, 2026]]);
  });
  it("não pega outras frases", () => {
    expect(entenderDesconto("desconto do Igor na folha de novembro", cs, hoje)).toBeNull();
    expect(entenderDesconto("planilha de janeiro", cs, hoje)).toBeNull();
  });
});

describe("Júlia — guia da Planilha VR/VT", () => {
  it("visão geral e tudo", () => {
    expect(guiaPlanilhaVRVT("como funciona a planilha VR/VT?")?.titulo).toContain("visão geral");
    expect(guiaPlanilhaVRVT("me ensina tudo da planilha vr/vt")?.tabela?.linhas.length).toBeGreaterThan(15);
  });
  it("cada parte", () => {
    expect(guiaPlanilhaVRVT("o que é a relação de pedido?")?.titulo).toBe("As três abas");
    expect(guiaPlanilhaVRVT("como lanço descontos em lote na planilha?")?.titulo).toBe("Descontos em lote");
    expect(guiaPlanilhaVRVT("o que é o desc. VR da planilha?")?.titulo).toContain("Desconto do VR");
    expect(guiaPlanilhaVRVT("como funcionam os feriados na planilha?")?.titulo).toContain("Feriados");
    expect(guiaPlanilhaVRVT("o que significam as cores da planilha?")?.titulo).toContain("Cores");
    expect(guiaPlanilhaVRVT("como exportar o excel da planilha vr vt?")?.titulo).toBe("Exportar Excel");
    expect(guiaPlanilhaVRVT("como são contados os dias úteis na planilha?")?.titulo).toContain("Dias úteis");
    expect(guiaPlanilhaVRVT("pra que serve o gerenciar colaboradores?")?.titulo).toBe("Gerenciar Colaboradores");
  });
  it("não pega consultas de números", () => {
    expect(guiaPlanilhaVRVT("planilha de janeiro")).toBeNull();
    expect(guiaPlanilhaVRVT("quanto o Igor recebe de VR em janeiro")).toBeNull();
    expect(guiaPlanilhaVRVT("como está a planilha de janeiro")).toBeNull();
  });
});
