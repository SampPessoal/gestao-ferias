import { describe, expect, it } from "vitest";
import { tentarRelatorio } from "./juliaRelatorios";
import { normalizar } from "./julia";
import { respostaRegras } from "./juliaConhecimento";

const base = { cpf: "12345678901", admissao: "2024-01-10", periodoAquisitivo: "2025-01-10", vencimento: "2026-01-09", dataLimite: "2026-12-09", saldo: 30, diasDireito: 30, auxilioVeiculo: null, celular: null, emailCorporativo: null, temSeguroVida: true, valorSeguroVida: "6,33", seguroEmpresa: "6,33", cargo: "ANALISTA", setor: "Fábrica SSA", valorVR: "41.22", valorVT: "11.80", dataDemissao: null };
let id = 1;
const C = (nome: string, o: Record<string, unknown>) => ({ ...base, id: id++, nome, status: "ativo", empresa: "SUDOESTE", dataNascimento: "1990-12-05", ...o }) as any;
const cs = [
  C("JOAO VITOR PRATES CERQUEIRA", { empresa: "SOLAR", dataNascimento: "2008-03-11" }),
  C("IGOR SANTOS SILVA", {}),
  C("ANA CAROLINA ASSIS DE ALMEIDA", { empresa: "FREIRE" }),
  C("EDSON DESLIGADO", { status: "inativo", dataDemissao: "2026-11-20" }),
];

describe("Júlia — relatórios e ficha", () => {
  it("ficha em PDF (padrão) e em Word", async () => {
    const r = (await tentarRelatorio("quero a ficha do colaborador João Vitor", cs))!;
    expect(r.ficha).toEqual({ colaboradorId: cs[0].id, formato: "pdf", nome: "Joao Vitor Prates Cerqueira" });
    expect((await tentarRelatorio("ficha do Igor Santos em word", cs))!.ficha!.formato).toBe("docx");
  });
  it("colaboradores ativos (padrão) e por empresa", async () => {
    const r = (await tentarRelatorio("relatório de todos os colaboradores ativos", cs))!;
    expect(r.planilha!.linhas.map((l) => l[0])).toEqual(["Ana Carolina Assis de Almeida", "Joao Vitor Prates Cerqueira", "Igor Santos Silva"]);
    expect(r.planilha!.arquivo).toMatch(/^Colaboradores_ativos_\d{4}-\d{2}-\d{2}\.xlsx$/);
    const s = (await tentarRelatorio("baixa o relatório dos ativos da Sudoeste", cs))!;
    expect(s.planilha!.linhas.map((l) => l[0])).toEqual(["Igor Santos Silva"]);
  });
  it("desligados, com data de desligamento", async () => {
    const r = (await tentarRelatorio("relatório dos desligados", cs))!;
    expect(r.planilha!.linhas.map((l) => l[0])).toEqual(["Edson Desligado"]);
    expect(r.planilha!.colunas).toContain("Desligamento");
  });
  it("aniversariantes e VR/VT", async () => {
    const a = (await tentarRelatorio("relatório de aniversariantes de dezembro", cs))!;
    expect(a.planilha!.linhas.length).toBe(2);
    const v = (await tentarRelatorio("relatório de VR e VT", cs))!;
    expect(v.planilha!.colunas).toContain("Tipo de VR");
    expect(v.planilha!.linhas.length).toBe(3);
  });
  it("não confunde com perguntas que não pedem arquivo", async () => {
    expect(await tentarRelatorio("como funciona a planilha vr/vt", cs)).toBeNull();
    expect(await tentarRelatorio("plano do Igor Santos", cs)).toBeNull();
  });
  it("explica ativo x desligado", () => {
    expect(respostaRegras(normalizar("qual a diferença entre ativo e desligado?"), cs)!.titulo).toBe("Ativos e desligados");
  });
});

import { metadeEmpresa } from "../shared/seguroVida";
describe("seguro: metade da empresa sem erro de centavo", () => {
  it("10,12 → 5,06; 8,27 → 4,13; 6,33 → 3,16; 6,14 → 3,07", () => {
    expect([10.12, 8.27, 6.33, 6.14].map(metadeEmpresa)).toEqual([5.06, 4.13, 3.16, 3.07]);
  });
});
