import { describe, expect, it } from "vitest";
import { horasSchema, textoHoras } from "./atestadoHoras";
import { horasDoTexto } from "./juliaBloco1";

describe("Atestado de comparecimento com horário", () => {
  it("valida o horário", () => {
    expect(horasSchema.safeParse({ inicio: "08:00", fim: "11:30", local: "Clínica X" }).success).toBe(true);
    expect(horasSchema.safeParse({ inicio: "11:00", fim: "08:00", local: null }).success).toBe(false);
    expect(horasSchema.safeParse({ inicio: "8:00", fim: "11:00", local: null }).success).toBe(false);
  });
  it("texto", () => {
    expect(textoHoras({ inicio: "08:00", fim: "11:00", local: "Hospital Aliança" })).toBe("das 08:00 às 11:00 · Hospital Aliança");
    expect(textoHoras({ inicio: "13:30", fim: "15:00", local: null })).toBe("das 13:30 às 15:00");
  });
  it("Júlia entende o horário", () => {
    expect(horasDoTexto("lancar atestado de comparecimento do igor dia 10/12 das 8h as 11h")).toEqual({ inicio: "08:00", fim: "11:00" });
    expect(horasDoTexto("atestado das 13:30 ate 15:00")).toEqual({ inicio: "13:30", fim: "15:00" });
    expect(horasDoTexto("de 9h30 a 10h")).toEqual({ inicio: "09:30", fim: "10:00" });
    expect(horasDoTexto("das 11h as 8h")).toBeNull();
    expect(horasDoTexto("atestado de 2 dias")).toBeNull();
  });
});
