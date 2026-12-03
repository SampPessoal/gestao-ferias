import { describe, expect, it } from "vitest";
import { diasUteisDoAtestado } from "./db";

describe("atestado na planilha VR/VT: só dias úteis", () => {
  it("quinta a domingo desconta 2 dias (quinta e sexta)", () => {
    expect(diasUteisDoAtestado("2026-11-12", "2026-11-15", 4)).toBe(2);
  });
  it("sem data final usa os dias de afastamento a partir do início", () => {
    expect(diasUteisDoAtestado("2026-11-12", null, 4)).toBe(2);
  });
  it("feriado no meio não conta", () => {
    expect(diasUteisDoAtestado("2026-11-19", "2026-11-20", 2, (d) => d === "2026-11-20")).toBe(1);
  });
  it("nunca desconta mais que os dias de afastamento lançados", () => {
    expect(diasUteisDoAtestado("2026-11-03", "2026-11-05", 1)).toBe(1);
  });
  it("uma semana inteira de seg a dom desconta 5", () => {
    expect(diasUteisDoAtestado("2026-11-09", "2026-11-15", 7)).toBe(5);
  });
});
