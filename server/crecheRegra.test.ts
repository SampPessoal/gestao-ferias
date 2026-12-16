import { describe, expect, it } from "vitest";
import { CRECHE_VALOR_0_2, CRECHE_VALOR_2_5, calcularValorCreche, faixaCreche, modalidadeCreche, observacaoComModalidade } from "../shared/const";

const ref = new Date(2026, 11, 16); // 16/12/2026
describe("Auxílio creche / babá", () => {
  it("valores pelo piso de R$ 1.888,24", () => {
    expect(CRECHE_VALOR_0_2).toBe(566.47);
    expect(CRECHE_VALOR_2_5).toBe(377.65);
  });
  it("faixas por meses de idade", () => {
    expect(faixaCreche("2024-12-16", ref)).toBe("0-24");  // 24 meses exatos
    expect(faixaCreche("2024-12-15", ref)).toBe("24-60"); // 24 meses e 1 dia
    expect(faixaCreche("2021-12-16", ref)).toBe("24-60"); // 60 meses exatos
    expect(faixaCreche("2021-12-15", ref)).toBe("fora");
    expect(calcularValorCreche("2026-01-01", ref)).toBe(566.47);
    expect(calcularValorCreche("2020-01-01", ref)).toBe(0);
  });
  it("babá marcada na observação", () => {
    expect(modalidadeCreche("[Babá] Lançado pela Júlia")).toBe("baba");
    expect(modalidadeCreche("Lançado pela Júlia")).toBe("creche");
    expect(observacaoComModalidade("nota", "baba")).toBe("[Babá] nota");
    expect(observacaoComModalidade("[Babá] nota", "creche")).toBe("nota");
  });
});
