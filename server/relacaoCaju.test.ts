import { describe, expect, it } from "vitest";
import { montarRelacaoCaju, rotuloNucleo } from "../shared/relacaoCaju";
import { gerarExcelCaju } from "../shared/excelCaju";

const S = (empresaNome: string, setorNome: string, vr1: number, vt1: number, vr2: number, vt2: number, aux = 0) => ({
  empresaNome, setorNome, totalVrQ1: vr1, totalVtQ1: vt1, totalVrQ2: vr2, totalVtQ2: vt2,
  totalGeral: Math.round((vr1 + vt1 + vr2 + vt2) * 100) / 100, totalAuxilioVeiculo: aux,
  colaboradores: aux ? [{ nome: "DIJALMA", tipoRecebimentoCaju: "auxilio_veiculo", vtFixoQ1: aux, vtFixoQ2: 0 }] : [],
});
// Valores da planilha "RELAÇÃO CAJU - FREIRE" de dezembro/2026 enviada pelo RH
const setores = [
  S("FREIRE", "Fábrica Freire", 1236.6, 0, 1360.26, 0),
  S("FREIRE", "Freire Live", 9892.8, 1180, 10882.08, 1298, 1000),
  S("SUDOESTE", "Fábrica Sefaz 2", 6100.56, 590, 5812.02, 601.8),
  S("SUDOESTE", "Camaçari Live", 2473.2, 300, 2967.84, 360),
  S("SUDOESTE", "Sudoeste Live", 21207.94, 2579.6, 20863.55, 2218.8),
  S("SUDOESTE", "Fábrica PA", 7007.4, 480, 8079.12, 576),
];

describe("Relação Financeira (Relação Caju)", () => {
  it("nomes dos núcleos como na planilha do RH", () => {
    expect(rotuloNucleo("SUDOESTE", "Fábrica Sefaz 2")).toBe("SUDOESTE - FÁB SEFAZ 2");
    expect(rotuloNucleo("SUDOESTE", "Camaçari Live")).toBe("SUDOESTE - LIVE CAMAÇARI");
    expect(rotuloNucleo("SUDOESTE", "Fábrica PA")).toBe("SUDOESTE - FÁB PAULO AFONSO");
    expect(rotuloNucleo("SUDOESTE", "Fábrica Smed Alagoas")).toBe("SUDOESTE - FÁB SMED/AL");
    expect(rotuloNucleo("FREIRE", "Fábrica Freire")).toBe("FÁBRICA FREIRE");
  });
  it("totais batem com a planilha do RH e com a contabilidade", () => {
    const [freire, sudoeste] = montarRelacaoCaju(setores);
    expect(freire.empresa).toBe("FREIRE");
    expect(freire.q1.nucleos.map((n) => n.rotulo)).toEqual(["FREIRE LIVE", "FÁBRICA FREIRE"]);
    expect(freire.q1.aux).toBe(1000);
    expect(freire.veiculo).toEqual([{ nome: "DIJALMA", nucleo: "FREIRE LIVE", q1: 1000, q2: 0, total: 1000 }]);
    expect(freire.q1.total).toBe(13309.4); // D12 = 11072,80 + 1236,60 + 1000
    expect(freire.q2.total).toBe(13540.34); // D22
    expect(freire.geral).toBe(26849.74); // D25
    expect(freire.totalContabilidade).toBe(25849.74); // sem o auxílio veículo
    expect(sudoeste.ladoALado).toBe(true);
    expect(sudoeste.q1.nucleos.map((n) => n.rotulo)).toEqual(["SUDOESTE LIVE", "SUDOESTE - FÁB SEFAZ 2", "SUDOESTE - LIVE CAMAÇARI", "SUDOESTE - FÁB PAULO AFONSO"]);
  });
  it("gera o Excel no modelo", async () => {
    const [freire, sudoeste] = montarRelacaoCaju(setores);
    const b1 = Buffer.from(await gerarExcelCaju(freire, 12, 2026)); expect(b1.subarray(0, 2).toString()).toBe("PK");
    expect((await gerarExcelCaju(sudoeste, 12, 2026)).byteLength).toBeGreaterThan(3000);
  });
});

describe("Relação Caju — Live e Fábrica", () => {
  const set = (empresaNome: string, setorNome: string, vr1: number, vt1: number, vr2: number, vt2: number) =>
    ({ empresaNome, setorNome, totalVrQ1: vr1, totalVtQ1: vt1, totalVrQ2: vr2, totalVtQ2: vt2, totalGeral: vr1 + vt1 + vr2 + vt2, colaboradores: [] });
  it("junta os núcleos da Sudoeste em Live e Fábrica e mantém os totais", () => {
    const setores = [
      set("SUDOESTE", "SUDOESTE LIVE", 100, 10, 80, 8),
      set("SUDOESTE", "CAMAÇARI LIVE", 50, 5, 40, 4),
      set("SUDOESTE", "FÁBRICA SEFAZ 2", 30, 3, 20, 2),
      set("SUDOESTE", "FÁBRICA PA", 10.1, 0, 10.2, 0),
    ];
    const [nuc] = montarRelacaoCaju(setores, "nucleo");
    const [lf] = montarRelacaoCaju(setores, "liveFabrica");
    expect(lf.q1.nucleos).toEqual([
      { rotulo: "SUDOESTE LIVE", vr: 150, vt: 15 },
      { rotulo: "FÁBRICA SUDOESTE", vr: 40.1, vt: 3 },
    ]);
    expect(lf.q2.nucleos.map((n) => n.rotulo)).toEqual(["SUDOESTE LIVE", "FÁBRICA SUDOESTE"]);
    expect(lf.q1.total).toBe(nuc.q1.total);
    expect(lf.q2.total).toBe(nuc.q2.total);
    expect(lf.geral).toBe(nuc.geral);
    expect(lf.ladoALado).toBe(false);
  });
});
