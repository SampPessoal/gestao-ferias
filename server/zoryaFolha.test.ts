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
