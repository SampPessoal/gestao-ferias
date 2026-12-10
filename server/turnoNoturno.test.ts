import { describe, expect, it } from "vitest";
import { avaliarDia, costumeDoPeriodo, ehNoturna, faltandoNoDia, jornadaDoCadastro, juntarTurnoNoturno, type Jornada } from "../shared/jornada";

const noite = jornadaDoCadastro("19:00", "07:00", "01:00")!;
const ant = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);

describe("turno da noite (12x36 das 19:00 às 07:00)", () => {
  it("a ficha aceita saída no dia seguinte", () => {
    expect(noite).not.toBeNull();
    expect(ehNoturna(noite)).toBe(true);
    expect(ehNoturna({ entrada: "08:00", saida: "17:00" } as Jornada)).toBe(false);
  });
  it("batidas da manhã vão para o turno que começou na véspera", () => {
    const r = juntarTurnoNoturno(new Map([["2026-12-01", ["19:02"]], ["2026-12-02", ["01:00", "02:00", "07:05"]]]), noite, ant);
    expect(r.get("2026-12-01")).toEqual(["19:02", "25:00", "26:00", "31:05"]);
    expect(r.has("2026-12-02")).toBe(false);
  });
  it("turno completo: no horário, sem nada a corrigir", () => {
    const hs = ["19:02", "25:00", "26:00", "31:03"];
    const av = avaliarDia(noite, hs, { passado: true });
    expect(av.faltas).toEqual([]);
    expect(av.entrada?.status).toBe("no_horario");
    expect(av.saida?.status).toBe("no_horario");
    expect(faltandoNoDia(costumeDoPeriodo([], noite), hs)).toEqual([]);
  });
  it("esqueceu a saída de manhã", () => {
    expect(faltandoNoDia(costumeDoPeriodo([], noite), ["19:00", "25:00", "26:00"]).map((i) => i.tipo)).toEqual(["saida"]);
  });
  it("jornada de dia não muda nada", () => {
    const dia = jornadaDoCadastro("08:00", "17:00", "01:00")!;
    const m = new Map([["2026-12-01", ["08:00", "12:00"]]]);
    expect(juntarTurnoNoturno(m, dia, ant)).toBe(m);
  });
});

import { juntarMadrugada } from "../shared/jornada";
describe("noite extra de implantação (jornada normal)", () => {
  const ant = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
  it("entrou à noite e saiu de manhã: a manhã vai para o dia da entrada", () => {
    const r = juntarMadrugada(new Map([["2026-11-26", ["18:59"]], ["2026-11-27", ["01:20", "02:20", "07:18"]]]), ant);
    expect(r.get("2026-11-26")).toEqual(["18:59", "25:20", "26:20", "31:18"]);
    expect(r.has("2026-11-27")).toBe(false);
  });
  it("virou a meia-noite batendo 23:59/00:00", () => {
    const r = juntarMadrugada(new Map([["2026-11-23", ["18:45", "23:59"]], ["2026-11-24", ["00:00", "07:12"]]]), ant);
    expect(r.get("2026-11-23")).toEqual(["18:45", "23:59", "24:00", "31:12"]);
  });
  it("dia normal esquecendo a saída não junta com a manhã seguinte", () => {
    const r = juntarMadrugada(new Map([["2026-11-10", ["08:00", "12:00", "13:00"]], ["2026-11-11", ["08:05", "12:00", "13:00", "17:30"]]]), ant);
    expect(r.get("2026-11-10")).toEqual(["08:00", "12:00", "13:00"]);
    expect(r.get("2026-11-11")?.length).toBe(4);
  });
});
