import { describe, expect, it } from "vitest";
import { cifrar, decifrar } from "./configIA";

describe("token da IA", () => {
  it("guarda cifrado e lê de volta; texto adulterado não abre", () => {
    const g = cifrar("AIzaSyExemploDeToken1234567890");
    expect(g.startsWith("v1:")).toBe(true);
    expect(g).not.toContain("AIzaSy");
    expect(decifrar(g)).toBe("AIzaSyExemploDeToken1234567890");
    const partes = g.split(":"); partes[3] = Buffer.from("outro").toString("base64");
    expect(decifrar(partes.join(":"))).toBeNull();
  });
});
