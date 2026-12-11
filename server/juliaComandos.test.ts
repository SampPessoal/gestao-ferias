import { describe, expect, it } from "vitest";
import { comandoFolga, comandoSeguro, comandoValor, normCmd } from "./juliaComandos";
import { normalizar } from "./julia";
import { regrasVR, regrasVT, respostaPaginas, respostaRegras, tipoVR } from "./juliaConhecimento";

const base = { status: "ativo", cpf: "00000000000", admissao: "2024-01-10", dataNascimento: "1990-01-01", periodoAquisitivo: null, vencimento: null, dataLimite: null, saldo: 30, diasDireito: 30, auxilioVeiculo: null, celular: null, emailCorporativo: null, temSeguroVida: false, valorSeguroVida: null, seguroEmpresa: "6,33" };
let id = 1;
const C = (nome: string, o: Record<string, unknown>) => ({ ...base, id: id++, nome, cargo: "ANALISTA", empresa: "SUDOESTE", setor: "Fábrica SSA", valorVR: "41.22", valorVT: "11.80", ...o }) as any;
const cs = [
  C("IGOR SANTOS SILVA", {}),
  C("ANA CAROLINA ASSIS DE ALMEIDA", { empresa: "FREIRE", setor: "Freire Live", valorVR: "39.52" }),
  C("LUCAS KELVIM SILVA CASTRO", { cargo: "ESTAGIARIO", valorVR: "26.59" }),
  C("KAYLA DA HORA FALCAO", { valorVR: "884.00", valorVT: null }),
  C("PEDRO FEIRENSE", { setor: "Fábrica FSA", valorVT: "9.80" }),
  C("DIJALMA GUIMARAES", { valorVT: "1000.00" }),
  C("LORENA LINDSEY", { temSeguroVida: false }),
  C("JOSE INATIVO", { status: "inativo" }),
];
const q = (s: string) => normCmd(s);
const sp = (a: string[]) => a.map((x) => x.replace(/\u00a0/g, " "));

describe("Júlia — VR/VT", () => {
  it("tipo de VR", () => {
    expect(cs.map((c) => tipoVR(c))).toEqual(["clt", "clt", "estagiario", "mensal", "clt", "clt", "clt", "clt"]);
  });
  it("VR de todos = só CLT ativos, fora estagiário e mensal", () => {
    const r = comandoValor(q("alterar VR de todos para 42,50"), cs)!;
    expect(r.acao!.itens.map((i) => i.nome)).toEqual(["Igor Santos Silva", "Ana Carolina Assis de Almeida", "Pedro Feirense", "Dijalma Guimaraes", "Lorena Lindsey"]);
    expect(r.acao!.foraDoAlcance!.join(" ")).toMatch(/Lucas.*estagi.*Kayla.*mensal/);
    expect(r.acao!.itens[0].dados.para).toBe(42.5);
  });
  it("VR por empresa", () => {
    const r = comandoValor(q("mudar o VR da Freire para 42,50"), cs)!;
    expect(r.acao!.itens.map((i) => i.nome)).toEqual(["Ana Carolina Assis de Almeida"]);
  });
  it("VT de todos é recusado (valor depende do local)", () => {
    const r = comandoValor(q("alterar VT de todos para 12,00"), cs)!;
    expect(r.acao).toBeUndefined();
    expect(r.texto).toMatch(/local/);
  });
  it("VT de quem recebe 11,80 não mexe em interior nem fixo", () => {
    const r = comandoValor(q("alterar VT de quem recebe 11,80 para 12,00"), cs)!;
    expect(r.acao!.itens.map((i) => i.nome)).not.toContain("Pedro Feirense");
    expect(r.acao!.itens.map((i) => i.nome)).not.toContain("Dijalma Guimaraes");
    expect(r.acao!.itens.length).toBe(4);
  });
  it("VT de uma pessoa", () => {
    const r = comandoValor(q("alterar VT do Igor Santos para 12,50"), cs)!;
    expect(r.acao!.itens).toHaveLength(1);
    expect(sp(r.acao!.itens[0].cols)).toEqual(["Igor Santos Silva", "SUDOESTE", "R$ 11,80", "R$ 12,50"]);
  });
});

describe("Júlia — folga e seguro", () => {
  it("registrar folga compensatória com data", async () => {
    const r = (await comandoFolga(q("registrar folga compensatória do Igor Santos dia 05/12"), cs))!;
    expect(r.acao!.itens[0].dados).toMatchObject({ tipoFolga: "compensatoria", inicio: `${new Date().getFullYear()}-12-05` });
  });
  it("folga de vários dias", async () => {
    const r = (await comandoFolga(q("marcar folga do Igor Santos de 05/12/2026 a 06/12/2026"), cs))!;
    expect(r.acao!.itens[0].cols[2]).toBe("2");
  });
  it("meia folga à tarde com horário", async () => {
    const r = (await comandoFolga(q("registrar meia folga do Igor Santos dia 05/12 à tarde das 13h às 17h30"), cs))!;
    expect(r.acao!.itens[0].dados).toMatchObject({ meia: 1, periodo: "tarde", horaInicio: "13:00", horaFim: "17:30" });
    expect(r.acao!.itens[0].cols[2]).toBe("½");
  });
  it("meia folga de manhã sem horário usa o padrão", async () => {
    const r = (await comandoFolga(q("registrar meia folga do Igor Santos dia 05/12 de manhã"), cs))!;
    expect(r.acao!.itens[0].dados).toMatchObject({ meia: 1, periodo: "manha", horaInicio: "08:00", horaFim: "12:00" });
  });
  it("incluir no seguro usa o valor da empresa", () => {
    const r = comandoSeguro(q("incluir a Lorena Lindsey no seguro"), cs)!;
    expect(r.acao!.tipo).toBe("seguroIncluir");
    expect(r.acao!.itens[0].dados.valor).toBe("6,33");
  });
});

describe("Júlia — conhecimento", () => {
  it("regras do VR e VT", () => {
    expect(regrasVR(cs).linhas![0].valor).toMatch(/41,22/);
    expect(regrasVT(cs).tabela!.linhas.length).toBeGreaterThan(1);
    expect(respostaRegras(normalizar("quais as regras de ferias?"), cs)!.titulo).toMatch(/férias/);
  });
  it("explica páginas", () => {
    expect(respostaPaginas(normalizar("como funciona a planilha vr/vt"))!.titulo).toBe("Planilha VR/VT");
    expect(respostaRegras(normalizar("como funciona a planilha vr/vt"), cs)).toBeNull();
    expect(respostaRegras(normalizar("como funciona o vt"), cs)!.titulo).toMatch(/VT/);
    expect(respostaPaginas(normalizar("o que tem no sistema"))!.tabela!.linhas.length).toBe(27);
  });
});
