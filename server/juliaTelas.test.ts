import { describe, expect, it } from "vitest";
import { mesCitado, tentarTelas } from "./juliaTelas";

describe("Júlia — telas (entendimento)", () => {
  it("mês citado", () => {
    expect(mesCitado("planilha de dezembro", "2026-12-11")).toMatchObject({ ano: 2026, mes: 12 });
    expect(mesCitado("custos do mes passado", "2026-01-10")).toMatchObject({ ano: 2025, mes: 12 });
    expect(mesCitado("folha de novembro de 2025", "2026-12-11")).toMatchObject({ ano: 2025, mes: 11 });
    expect(mesCitado("planilha do proximo mes", "2026-12-11")).toMatchObject({ ano: 2027, mes: 1 });
    expect(mesCitado("planilha de janeiro", "2026-12-17", true)).toMatchObject({ ano: 2027, mes: 1 });
    expect(mesCitado("planilha de novembro", "2026-12-17", true)).toMatchObject({ ano: 2026, mes: 11 });
  });
  it("não pega o que é de outros comandos", async () => {
    for (const q of ["relatório de VR e VT", "alterar VR de todos para 42,50", "como funciona a planilha vr/vt", "folha de ponto do Ramon de novembro", "folha do Zorya", "regras do VR", "marcar reunião amanhã"]) {
      expect(await tentarTelas(q, [])).toBeNull();
    }
  });
});
