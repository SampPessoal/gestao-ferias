import { describe, expect, it } from "vitest";
import { lerEmpregadores, paraYYYYMMDD, urlRegistros } from "./zorya";
import { minutosTrabalhados, rotuloOrigem, separarDataHora } from "../client/src/lib/zorya";

describe("Zorya — chamada da API", () => {
  it("monta a URL com vários employerId e datas YYYYMMDD", () => {
    expect(paraYYYYMMDD("2024-01-31")).toBe("20240131");
    const u = new URL(urlRegistros(["abc123", "def 456"], "2024-01-01", "2024-01-31"));
    expect(u.origin + u.pathname).toBe("https://api.usezorya.ai/v1/attendance-records");
    expect(u.searchParams.getAll("employerId")).toEqual(["abc123", "def 456"]);
    expect(u.searchParams.get("startDate")).toBe("20240101");
    expect(u.searchParams.get("endDate")).toBe("20240131");
  });

  it("lê a lista de empregadores guardada, ignorando lixo", () => {
    expect(lerEmpregadores(null)).toEqual([]);
    expect(lerEmpregadores("não é json")).toEqual([]);
    expect(lerEmpregadores(JSON.stringify([{ id: " abc ", nome: "Sudoeste" }, { id: "" }, { id: "x" }]))).toEqual([
      { id: "abc", nome: "Sudoeste" }, { id: "x", nome: "x" },
    ]);
  });
});

describe("Zorya — exibição das marcações", () => {
  it("separa data e hora em formatos diferentes", () => {
    expect(separarDataHora("2024-01-15 08:01:23")).toEqual({ data: "2024-01-15", hora: "08:01" });
    expect(separarDataHora("2024-01-15T17:59:00")).toEqual({ data: "2024-01-15", hora: "17:59" });
    expect(separarDataHora("15/01/2024 08:01")).toEqual({ data: "2024-01-15", hora: "08:01" });
    expect(separarDataHora("2024-01-15T11:00:00Z")).toEqual({ data: "2024-01-15", hora: "08:00" }); // Bahia = UTC-3
  });

  it("soma as horas por pares de marcações", () => {
    expect(minutosTrabalhados(["08:00", "12:00", "13:00", "17:30"])).toBe(510);
    expect(minutosTrabalhados(["08:00", "12:00", "13:00"])).toBeNull();
    expect(minutosTrabalhados([])).toBeNull();
  });

  it("traduz a origem", () => {
    expect(rotuloOrigem(4)).toBe("Lançamento manual");
    expect(rotuloOrigem(99)).toBe("Origem 99");
  });
});
