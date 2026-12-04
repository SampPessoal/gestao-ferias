import { describe, expect, it } from "vitest";
import { empresaDe, somarPor } from "./custos";

describe("custos por empresa", () => {
  it("agrupa pelo nome da empresa (com acento/minúsculas) e soma em centavos", () => {
    expect(empresaDe("Sudoeste Serviços")).toBe("SUDOESTE");
    expect(empresaDe("x")).toBe("OUTRA");
    expect(somarPor([{ e: "FREIRE", v: 0.1 }, { e: "freire", v: 0.2 }, { e: "Solar", v: 10 }], (x) => x.e, (x) => x.v)).toEqual({ FREIRE: 0.3, SOLAR: 10 });
  });
});
