import { describe, expect, it } from "vitest";
import { horasDosPares, montarDias, montarTotais } from "./zoryaEspelho";

describe("folha de ponto (igual ao Zorya)", () => {
  it("horas pelos pares, virando a meia-noite", () => {
    expect(horasDosPares(["08:06", "12:14", "13:12", "17:05"])).toBe(248 + 233);
    expect(horasDosPares(["18:59", "07:35"])).toBe(12 * 60 + 36);
    expect(horasDosPares(["08:03"])).toBeNull();
  });
  it("junta dois cadastros: vale o que tem batida", () => {
    const dias = montarDias([
      { employeeId: 1, days: [{ date: "2026-02-20", journeyName: "ESCALA PADRÃO 01", records: [] }] },
      { employeeId: 2, days: [{ date: "2026-02-20", journeyName: "(DIA ABONADO)", records: [], allowance: true, note: "Atestado" },
        { date: "2026-02-21", journeyName: "SEFAZ II", records: [{ time: "08:00", protocol: "x", origin: 2 }, { time: "12:00", protocol: null, origin: 4 }] }] },
    ]);
    expect(dias.map((d) => [d.data, d.cadastro, d.abono])).toEqual([["2026-02-20", "2", "dia"], ["2026-02-21", "2", null]]);
    expect(dias[1].batidas[1]).toEqual({ hora: "12:00", origem: 4, pre: true, diaAnterior: false });
    expect(dias[1].trabalhadas).toBe(240);
  });
  it("totais somam os cadastros", () => {
    const t = montarTotais([{ colaborador: 1, "saldo-total": "-06:01", "horas-extras-1": "04:46", faltas: 1, "usa-banco-de-horas": true, "saldo-atual": "-1326:38" },
      { colaborador: 2, "saldo-total": "01:00", faltas: 2 }], "1");
    expect(t.saldoPeriodo).toBe(-361 + 60);
    expect(t.he1).toBe(286);
    expect(t.faltas).toBe(3);
    expect(t.saldoAtual).toBe("-1326:38");
    expect(t.usaBanco).toBe(true);
  });
});
