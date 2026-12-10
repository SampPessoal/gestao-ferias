import { describe, expect, it } from "vitest";
import { justificativa } from "./zoryaFolha";

describe("dia justificado no Zorya", () => {
  it("abono parcial (João 31/12/2025: só a manhã, tarde liberada)", () =>
    expect(justificativa({ j: "(DIA ABONADO PARCIALMENTE) ", a: "horas", h: "03:59", n: 2 })).toBe("Abonado parcialmente no Zorya (03:59)"));
  it("dia abonado com observação", () =>
    expect(justificativa({ j: "(DIA ABONADO) ", a: "dia", o: "FERIADO MUNICIPAL PADROEIRA DO MUNUCUPIO." })).toBe("Dia abonado no Zorya — FERIADO MUNICIPAL PADROEIRA DO MUNUCUPIO."));
  it("feriado e folga", () => {
    expect(justificativa({ j: "FERIADO NATAL" })).toBe("FERIADO NATAL");
    expect(justificativa({ j: "FOLGA" })).toBe("FOLGA (trabalhou na folga)");
  });
  it("só observação", () => expect(justificativa({ j: "ESCALA PADRÃO 01", o: "Turno só pela manhã" })).toBe("Observação no Zorya — Turno só pela manhã"));
  it("dia comum sem nada no Zorya não é justificado", () => {
    expect(justificativa({ j: "ESCALA PADRÃO 01" })).toBeNull();
    expect(justificativa(undefined)).toBeNull();
  });
});

import { diasDaApi } from "./zoryaFolha";
describe("folha pela API (/timesheet-days)", () => {
  it("guarda só dias com batida e com algo registrado", () => {
    const r = diasDaApi([
      { date: "2025-12-31", journeyName: "(DIA ABONADO PARCIALMENTE)", records: [{ time: "08:43" }, { time: "12:44" }], partialAllowance: true, allowanceHours: "03:59" },
      { date: "2025-12-30", journeyName: "ESCALA PADRÃO 01", records: [{}, {}, {}, {}] },
      { date: "2025-12-25", journeyName: "FERIADO NATAL", records: [] },
      { date: "2025-12-08", journeyName: "ESCALA PADRÃO 01", records: [{}], note: "Saiu para o médico", medicalLicense: true },
    ]);
    expect(Object.keys(r).sort()).toEqual(["2025-12-08", "2025-12-31"]);
    expect(r["2025-12-31"]).toEqual({ n: 2, j: "(DIA ABONADO PARCIALMENTE)", a: "horas", h: "03:59" });
    expect(r["2025-12-08"].au).toBe("Atestado médico");
  });
});
