import { describe, expect, it } from "vitest";
import { feriadoValePara, regraDoFeriado, ufDaPessoa } from "./feriadosRegra";

const vale = (f: any, setor: number | null, cidade: string | null) => feriadoValePara(regraDoFeriado(f), setor, cidade);

describe("Para quem vale cada feriado", () => {
  it("nacional: todo mundo", () => {
    const f = { tipo: "nacional" };
    expect(vale(f, null, null)).toBe(true);
    expect(vale(f, null, "Coruripe - AL")).toBe(true);
  });
  it("municipal de Salvador (sem cidade): só quem é de Salvador", () => {
    const f = { tipo: "municipal", municipio: null }; // ex.: 08/12 Conceição da Praia
    expect(vale(f, 5, null)).toBe(true);
    expect(vale(f, 5, "Paulo Afonso - BA")).toBe(false);
    expect(vale({ tipo: "municipal", municipio: "Salvador" }, null, "Ilhéus - BA")).toBe(false);
  });
  it("municipal do interior: só quem é da cidade", () => {
    const f = { tipo: "municipal", municipio: "Paulo Afonso - BA" };
    expect(vale(f, null, "PAULO AFONSO - BA")).toBe(true);
    expect(vale(f, null, null)).toBe(false);
    expect(vale(f, null, "Feira de Santana - BA")).toBe(false);
  });
  it("estadual (Bahia): quem trabalha na Bahia", () => {
    const f = { tipo: "estadual" }; // 2 de Julho
    expect(vale(f, null, null)).toBe(true);
    expect(vale(f, null, "Juazeiro - BA")).toBe(true);
    expect(vale(f, null, "Coruripe - AL")).toBe(false);
    expect(vale(f, null, "São Paulo - SP")).toBe(false);
  });
  it("setor marcado também vale", () => {
    const f = { tipo: "municipal", municipio: "Paulo Afonso", setoresAfetados: "[30002]" };
    expect(vale(f, 30002, null)).toBe(true);
    expect(vale(f, 1, null)).toBe(false);
  });
  it("UF da pessoa", () => {
    expect(ufDaPessoa(null)).toBe("BA");
    expect(ufDaPessoa("Coruripe - AL")).toBe("AL");
  });
});
