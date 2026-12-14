import { describe, expect, it } from "vitest";
import { COMPETENCIAS_PADRAO, conceito, diferencas, enps, media, resultadoClima, zonaEnps, type RespostaClima } from "../shared/desempenho";
import { PEDE_AVALIACAO, PEDE_CLIMA } from "./juliaGestao";

const r = (n: number, empresa: string | null, notas: Record<string, number> = { lideranca: 4 }): RespostaClima => ({ enps: n, notas, comentario: null, empresa, setor: null, em: "2026-12-14" });

describe("Desempenho e clima", () => {
  it("média e conceito", () => {
    expect(media({ a: 4, b: 5, c: 3 })).toBe(4);
    expect(media({})).toBeNull();
    expect(conceito(4.6)).toBe("Excelente");
    expect(conceito(3.2)).toBe("Dentro do esperado");
  });
  it("diferenças grandes entre auto e gestor", () => {
    const d = diferencas({ qualidade: 5, equipe: 3 }, { qualidade: 2, equipe: 3 }, COMPETENCIAS_PADRAO.map((c) => ({ ...c })));
    expect(d).toEqual([{ rotulo: "Qualidade do trabalho", auto: 5, gestor: 2, dif: 3 }]);
  });
  it("eNPS", () => {
    expect(enps([10, 9, 8, 7, 3])).toEqual({ valor: 20, promotores: 2, neutros: 2, detratores: 1, total: 5 });
    expect(enps([]).valor).toBeNull();
    expect(zonaEnps(55)).toBe("Qualidade");
    expect(zonaEnps(-10)).toBe("Crítica");
  });
  it("anonimato: grupo com menos de 3 respostas não aparece separado", () => {
    const res = resultadoClima([r(10, "SOLAR"), r(9, "SOLAR"), r(5, "SOLAR"), r(2, "FREIRE")]);
    expect(res.porGrupo).toEqual([{ nome: "SOLAR", respostas: 3, enps: 33 }]);
    expect(res.escondidos).toBe(1);
    expect(res.geral.total).toBe(4);
    expect(res.porPergunta.find((p) => p.chave === "lideranca")!.media).toBe(4);
  });
  it("Júlia", () => {
    for (const q of ["pesquisa de clima", "qual o enps"]) expect(PEDE_CLIMA.test(q)).toBe(true);
    for (const q of ["avaliacoes de desempenho", "avaliacao do davi", "como foi a avaliacao"]) expect(PEDE_AVALIACAO.test(q)).toBe(true);
  });
});
