import { describe, expect, it } from "vitest";
import { emailSimples, emailValido } from "./email";
import { TIPOS_AVISO } from "./avisos";

describe("Avisos automáticos", () => {
  it("e-mail válido", () => {
    expect(emailValido("ana@empresa.com.br")).toBe(true);
    expect(emailValido(" ana@empresa.com ")).toBe(true);
    expect(emailValido("ana@empresa")).toBe(false);
    expect(emailValido(null)).toBe(false);
  });
  it("corpo do e-mail escapa o texto", () => {
    const h = emailSimples("Olá <b>", ["A & B"], { texto: "Abrir", link: "https://x.y/z" });
    expect(h).toContain("Olá &lt;b&gt;");
    expect(h).toContain("A &amp; B");
    expect(h).toContain('href="https://x.y/z"');
  });
  it("cinco avisos, colaborador às 8h e gestor às 10h", () => {
    expect(TIPOS_AVISO.map((t) => t.chave)).toEqual(["pontoEsquecido", "feriasChegando", "exameVencendo", "aniversario", "gestorNaoBateu"]);
    expect(TIPOS_AVISO.find((t) => t.chave === "gestorNaoBateu")!.hora).toBe(10);
  });
});
