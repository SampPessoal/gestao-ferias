import { describe, expect, it } from "vitest";
import { situacaoExame, textoExame } from "../shared/examePeriodico";
import { gerarTabelaPdf } from "./tabelaPdf";

const exames = [
  { colaboradorId: 1, ano: 2026, realizou: true, dataExame: "2026-04-10" },
  { colaboradorId: 2, ano: 2026, realizou: false, dataExame: null },
  { colaboradorId: 3, ano: 2026, realizou: true, dataExame: "2026-08-20" },
  { colaboradorId: 4, ano: 2025, realizou: true, dataExame: "2025-11-05" },
];
const isentos = new Set([5]);

describe("exame periódico na Relação de Férias", () => {
  it("exame em abril e férias em junho: Sim, não precisa de outro na volta", () => {
    expect(textoExame(situacaoExame(exames, isentos, 1, "2026-06-01"))).toBe("Sim (10/04/2026)");
  });
  it("férias antes do exame e exame feito na volta (mesmo ano): Sim", () => {
    expect(situacaoExame(exames, isentos, 3, "2026-01-12").situacao).toBe("sim");
  });
  it("sem exame no ano das férias: Não (exame de outro ano não conta)", () => {
    expect(textoExame(situacaoExame(exames, isentos, 2, "2026-03-01"))).toBe("Não");
    expect(textoExame(situacaoExame(exames, isentos, 4, "2026-02-01"))).toBe("Não");
    expect(textoExame(situacaoExame(exames, isentos, 4, "2025-12-01"))).toBe("Sim (05/11/2025)");
  });
  it("isento de exame aparece como Isento", () => {
    expect(textoExame(situacaoExame(exames, isentos, 5, "2026-06-01"))).toBe("Isento");
  });
  it("gera o PDF da relação com várias páginas", async () => {
    const linhas = Array.from({ length: 80 }, (_, i) => [`Colaborador ${i}`, "SUDOESTE", "Fábrica", "12/01/2026", "Sim (10/04/2026)"]);
    const pdf = await gerarTabelaPdf({ titulo: "Relação de Férias — 2026", colunas: ["Colaborador", "Empresa", "Setor", "Saída", "Exame periódico"], linhas });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(3000);
  });
});
