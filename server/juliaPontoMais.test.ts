import { describe, expect, it } from "vitest";
import { diaCitado, periodoCitado, tentarPontoMais } from "./juliaPontoMais";
import { hojeBahia, somarDias } from "./juliaDia";

describe("Júlia — ponto e pendências (entendimento)", () => {
  it("dia citado", () => {
    expect(diaCitado("quem chegou atrasado hoje")).toBe(hojeBahia());
    expect(diaCitado("quem nao bateu ponto ontem")).toBe(somarDias(hojeBahia(), -1));
    expect(diaCitado("atrasados em 05/12/2026")).toBe("2026-12-05");
  });
  it("período citado", () => {
    expect(periodoCitado("atrasos do ramon de 01/11/2026 a 15/11/2026")).toMatchObject({ inicio: "2026-11-01", fim: "2026-11-15" });
    expect(periodoCitado("pontos a corrigir do davi em novembro de 2025")).toMatchObject({ inicio: "2025-11-01", fim: "2025-11-30" });
    expect(periodoCitado("pontos a corrigir do marcos desde 2023").inicio).toBe("2023-01-01");
    expect(periodoCitado("pontos a corrigir do marcos em 2024")).toMatchObject({ inicio: "2024-01-01", fim: "2024-12-31" });
  });
  it("não pega o que é de outros assuntos", async () => {
    expect(await tentarPontoMais("quem está com férias atrasadas?", [], {})).toBeNull();
    expect(await tentarPontoMais("plano do Igor Santos", [], {})).toBeNull();
    expect(await tentarPontoMais("aniversariantes de dezembro", [], {})).toBeNull();
  });
});
