import { describe, expect, it } from "vitest";
import { cargaPrevista, resumoRiscos, riscosDaJornada } from "../shared/vigiaJornada";
import { PEDE_VIGIA } from "./juliaPontoMais";

const m = (o: Record<string, string[]>) => new Map(Object.entries(o));

describe("Vigia da jornada", () => {
  it("dia normal não gera risco", () => {
    expect(riscosDaJornada(m({ "2026-12-01": ["08:00", "12:00", "13:00", "17:00"], "2026-12-02": ["08:00", "12:00", "13:00", "17:00"] }), 480)).toEqual([]);
  });
  it("hora extra acima de 2h e sem almoço", () => {
    const r = riscosDaJornada(m({ "2026-12-01": ["07:00", "19:30"] }), 480);
    expect(r.map((x) => x.tipo)).toEqual(["horaExtra", "almoco"]);
    expect(r[0].texto).toBe("01/12: 4h30 de hora extra (trabalhou 12h30, 07:00–19:30)");
    expect(r[1].texto).toBe("01/12: trabalhou 12h30 sem intervalo de almoço");
  });
  it("almoço curto", () => {
    const r = riscosDaJornada(m({ "2026-12-01": ["08:00", "12:00", "12:30", "17:00"] }), 480);
    expect(r.map((x) => x.texto)).toEqual(["01/12: trabalhou 8h30 com só 30 min de intervalo"]);
  });
  it("descanso menor que 11h entre jornadas (madrugada de implantação junta numa jornada só)", () => {
    const r = riscosDaJornada(m({ "2026-12-01": ["08:00", "12:00", "13:00", "17:00", "22:00"], "2026-12-02": ["02:00", "08:00", "12:00", "13:00", "17:00"] }), 480);
    // 22:00–02:00 é outra jornada (pausa de 5h depois das 17h) e 08:00 do dia 2 começa 6h depois das 02:00
    expect(r.filter((x) => x.tipo === "interjornada").map((x) => x.texto)).toEqual([
      "01/12: só 5h00 de descanso desde a saída anterior (17:00)",
      "02/12: só 6h00 de descanso desde a saída anterior (02:00)",
    ]);
  });
  it("turno 12x36 da noite não acusa hora extra com a jornada cadastrada", () => {
    const carga = cargaPrevista({ entrada: "19:00", saida: "07:00", intervalo: 60 });
    expect(carga).toBe(660);
    const r = riscosDaJornada(m({ "2026-12-01": ["19:00"], "2026-12-02": ["01:00", "02:00", "07:00"] }), carga);
    expect(r).toEqual([]);
  });
  it("dia com batida faltando fica para Pontos a corrigir", () => {
    expect(riscosDaJornada(m({ "2026-12-01": ["07:00", "12:00", "13:00"] }), 480)).toEqual([]);
  });
  it("resumo e frases da Júlia", () => {
    expect(resumoRiscos(riscosDaJornada(m({ "2026-12-01": ["07:00", "19:30"] }), 480))).toBe("1× hora extra acima de 2h · 1× sem 1h de almoço");
    for (const q of ["vigia da jornada", "riscos trabalhistas", "quem ficou sem almoço", "hora extra acima de 2h", "vigia da jornada do davi"]) expect(PEDE_VIGIA.test(q.normalize("NFD").replace(/[̀-ͯ]/g, ""))).toBe(true);
  });
});
