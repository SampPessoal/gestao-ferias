import { describe, expect, it } from "vitest";
import { calcDataFim, calcRetorno, lerLinhasFerias } from "../shared/feriasCalculo";
describe("cálculo de férias", () => {
  it("fim e retorno com fim de semana e feriado", () => {
    expect(calcDataFim("2026-12-14", 10)).toBe("2026-12-23");
    expect(calcRetorno("2026-12-23")).toBe("2026-12-24");
    expect(calcRetorno("2026-12-24")).toBe("2026-12-28"); // 25/12 feriado + fim de semana
  });
  it("lê o modelo do Word de controle de férias", () => {
    const t = `CONTROLE DE FÉRIAS\nEMPRESA: SUDOESTE\n\nFERNANDO LIMA RODRIGUES – 15/12/2026 a 29/12/2026  | 15 dias | SALDO\nTIAGO DE AMORIM DIAS – 14/12/2026 a 02/01/2026 | 20 dias | \nEMPRESA: SOLAR\nFABRICIO MACEDO SANTANA – 01/12/2026 a 20/12/2026 | 20 dias | VENDA 10\nJEFERSON SUNDERLANDE DE OLIVEIRA – 14/12/2026 a 23/12/2026\nCLEISON SANTANA GOMES – 01/12/2026 a 30/12/2026 | 30 dias | VENDA 100%`;
    const l = lerLinhasFerias(t);
    expect(l.length).toBe(5);
    expect(l[0]).toMatchObject({ empresa: "SUDOESTE", nome: "FERNANDO LIMA RODRIGUES", inicio: "2026-12-15", fim: "2026-12-29", dias: 15, obs: "SALDO" });
    expect(l[1].fim).toBe("2027-01-02");
    expect(l[1].avisos.length).toBe(1);
    expect(l[2]).toMatchObject({ empresa: "SOLAR", obs: "VENDA 10", dias: 20 });
    expect(l[3].dias).toBeNull();
    expect(l[4].obs).toBe("VENDA 100%");
  });
  it("junta observação quebrada na linha de baixo", () => {
    const l = lerLinhasFerias("GABRIEL BARRETO – 09/12/2026 a 28/12/2026 | 20 dias |\nVENDA 10\nMARINEIDE – 21/12/2026 a 30/12/2026 | 10 dias | VENDA 20");
    expect(l.map((x) => x.obs)).toEqual(["VENDA 10", "VENDA 20"]);
  });
});
