import { describe, expect, it } from "vitest";
import { calcFim, calcRetorno, feriadosDoAno, problemaSaida, textoPlanejamento } from "../shared/feriasCalc";
import { lerPlanejamento } from "../shared/planejamento";

describe("Contas das férias", () => {
  it("fim e retorno", () => {
    expect(calcFim("2027-01-04", 30)).toBe("2027-02-02");
    expect(calcRetorno("2027-02-02")).toBe("2027-02-03");
    // fim numa sexta → volta na segunda
    expect(calcRetorno("2027-01-15")).toBe("2027-01-18");
    // fim na véspera de Natal → pula o feriado e o fim de semana
    expect(calcRetorno("2026-12-24")).toBe("2026-12-28");
  });
  it("feriados móveis 2027", () => {
    const f = feriadosDoAno(2027);
    expect(f.get("2027-03-28")).toBe("Páscoa");
    expect(f.get("2027-02-08")).toBe("Carnaval (segunda-feira)");
  });
  it("regra da saída", () => {
    expect(problemaSaida("2027-01-04")).toBeNull(); // segunda
    expect(problemaSaida("2027-01-07")).toContain("quinta");
    expect(problemaSaida("2026-12-23")).toContain("48h"); // quarta, Natal em 25
  });
  it("texto do planejamento é lido igual", () => {
    const t = textoPlanejamento("2027-01-04", 20);
    expect(t).toBe("04/01/2027 a 23/01/2027");
    expect(lerPlanejamento(t)).toEqual({ inicio: "2027-01-04", fim: "2027-01-23", dias: 20 });
  });
});
