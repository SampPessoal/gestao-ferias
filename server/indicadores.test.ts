import { describe, expect, it } from "vitest";
import { ativoEm, diasUteis, serieMensal, tempoDeCasa, ultimosMeses, mesesEntre } from "../shared/indicadores";
import { extrasPorMes } from "../shared/vigiaJornada";
import { PEDE_INDICADOR } from "./juliaGestao";

const c = (id: number, admissao: string, extra: Record<string, unknown> = {}) => ({ id, status: "ativo", admissao, dataDemissao: null, empresa: "SOLAR", setor: "TI", ...extra });

describe("Indicadores", () => {
  it("meses e dias úteis", () => {
    expect(ultimosMeses("2026-12-14", 3)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(ultimosMeses("2026-02-01", 3)).toEqual(["2025-12", "2026-01", "2026-02"]);
    expect(diasUteis("2026-11")).toBe(21);
    expect(diasUteis("2026-11", new Set(["2026-11-20"]))).toBe(20);
    expect(diasUteis("2026-12", new Set(), "2026-12-14")).toBe(10);
  });
  it("ativo no dia e quadro do mês", () => {
    expect(ativoEm(c(1, "2026-01-10") as any, "2026-01-09")).toBe(false);
    expect(ativoEm(c(1, "2026-01-10", { status: "inativo", dataDemissao: "2026-06-30" }) as any, "2026-06-30")).toBe(false);
    expect(ativoEm(c(1, "2026-01-10", { status: "inativo", dataDemissao: "2026-06-30" }) as any, "2026-06-29")).toBe(true);
    expect(ativoEm(c(1, "2026-01-10", { status: "inativo" }) as any, "2026-03-01")).toBe(false);
  });
  it("rotatividade e absenteísmo", () => {
    const colabs = [c(1, "2020-01-01"), c(2, "2020-01-01"), c(3, "2026-11-05"), c(4, "2020-01-01", { status: "inativo", dataDemissao: "2026-11-20" })] as any;
    const [nov] = serieMensal({ meses: ["2026-11"], hoje: "2026-12-14", colabs, atestados: [{ colaboradorId: 1, dataInicio: "2026-11-03", dias: 2 }], faltasPorMes: new Map([["2026-11", 1]]) });
    expect(nov).toMatchObject({ quadro: 3, admissoes: 1, desligamentos: 1, diasAtestado: 2, faltas: 1, diasUteis: 21 });
    // quadro médio (3 + 3) / 2 = 3 → rotatividade 1/3 = 33,3%; absenteísmo 3 / (3 × 21) = 4,8%
    expect(nov.rotatividade).toBe(33.3);
    expect(nov.absenteismo).toBe(4.8);
  });
  it("tempo de casa", () => {
    expect(mesesEntre("2025-12-15", "2026-12-14")).toBe(11);
    const t = tempoDeCasa([c(1, "2026-11-01"), c(2, "2025-12-15"), c(3, "2018-01-01"), c(4, "2018-01-01", { status: "inativo" })] as any, "2026-12-14");
    expect(t.faixas.map((f) => f.pessoas)).toEqual([1, 1, 0, 0, 1]);
    expect(t.total).toBe(3);
  });
  it("horas extras por mês", () => {
    const dias = new Map([["2026-11-03", ["08:00", "12:00", "13:00", "19:00"]], ["2026-11-04", ["08:00", "12:00", "13:00", "17:05"]], ["2026-12-01", ["08:00", "12:00", "13:00", "18:00"]]]);
    const ex = extrasPorMes(dias, 480);
    expect(ex.get("2026-11")).toBe(120);
    expect(ex.get("2026-12")).toBe(60);
  });
  it("frases da Júlia", () => {
    for (const q of ["indicadores", "qual a rotatividade", "turnover", "absenteismo do mes", "tempo de casa", "horas extras por setor", "custo por colaborador"]) expect(PEDE_INDICADOR.test(q)).toBe(true);
  });
});
