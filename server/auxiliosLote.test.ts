import { describe, expect, it } from "vitest";
import { empresaDoEnum } from "./auxiliosLote";

describe("empresaDoEnum", () => {
  it("reconhece as 4 empresas pelo nome do cadastro", () => {
    expect(empresaDoEnum("SUDOESTE")).toBe("SUDOESTE");
    expect(empresaDoEnum("Freire Serviços")).toBe("FREIRE");
    expect(empresaDoEnum("joanes")).toBe("JOANES");
    expect(empresaDoEnum("Solar")).toBe("SOLAR");
  });
  it("devolve null para empresa desconhecida", () => {
    expect(empresaDoEnum("Outra")).toBeNull();
    expect(empresaDoEnum(null)).toBeNull();
  });
});
