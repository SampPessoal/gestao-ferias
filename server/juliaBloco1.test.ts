import { describe, expect, it } from "vitest";
import { cmdEditar, cmdStatus, datasDoTexto, tentarBloco1 } from "./juliaBloco1";
import { normalizar } from "./julia";

const base = { cpf: "12345678901", admissao: "2024-01-10", dataNascimento: "1990-01-01", periodoAquisitivo: null, vencimento: null, dataLimite: null, saldo: 30, diasDireito: 30, auxilioVeiculo: null, celular: "(71) 99999-0000", emailCorporativo: null, temSeguroVida: true, valorSeguroVida: "6,33", seguroEmpresa: "6,33", cargo: "ANALISTA", setor: "Fábrica SSA", empresa: "SUDOESTE", valorVR: "41.22", valorVT: "11.80" };
let id = 1;
const C = (nome: string, o: Record<string, unknown> = {}) => ({ ...base, id: id++, nome, status: "ativo", ...o }) as any;
const cs = [C("IGOR SANTOS SILVA"), C("JOAO VITOR PRATES CERQUEIRA", { empresa: "SOLAR" }), C("EDSON ALEXANDRINO", { status: "inativo" })];

describe("Júlia — Bloco 1", () => {
  it("datas com e sem ano", () => {
    expect(datasDoTexto("dia 05/01/2027 a 06/01/2027")).toEqual(["2027-01-05", "2027-01-06"]);
    expect(datasDoTexto("dia 25/12")[0]).toMatch(/^\d{4}-12-25$/);
  });
  it("editar cargo e celular", async () => {
    const r = (await cmdEditar("alterar cargo do Igor Santos para Analista de Sistemas", normalizar("alterar cargo do Igor Santos para Analista de Sistemas"), cs))!;
    expect(r.acao!.itens[0].dados).toEqual({ campo: "cargo", valor: "ANALISTA DE SISTEMAS" });
    const t = (await cmdEditar("mudar o celular do João Vitor para 71988887777", normalizar("mudar o celular do João Vitor para 71988887777"), cs))!;
    expect(t.acao!.itens[0].dados.valor).toBe("(71) 98888-7777");
  });
  it("não confunde com VR/VT", async () => {
    expect(await cmdEditar("alterar VT do setor Fábrica FSA para 10,00", normalizar("alterar VT do setor Fábrica FSA para 10,00"), cs)).toBeNull();
  });
  it("desligar e reativar", () => {
    const d = cmdStatus(normalizar("desligar o Igor Santos em 30/11/2026"), cs)!;
    expect(d.acao!.itens[0].dados).toEqual({ status: "inativo", data: "2026-11-30", motivo: null });
    const r = cmdStatus(normalizar("reativar o Edson Alexandrino"), cs)!;
    expect(r.acao!.itens[0].dados.status).toBe("ativo");
    expect(cmdStatus(normalizar("relatório dos desligados"), cs)).toBeNull();
  });
  it("não pega perguntas comuns", async () => {
    expect(await tentarBloco1("plano do Igor Santos", cs)).toBeNull();
    expect(await tentarBloco1("alterar VR de todos para 42,50", cs)).toBeNull();
  });
});
