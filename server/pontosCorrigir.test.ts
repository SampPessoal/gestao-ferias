import { describe, expect, it } from "vitest";
import { costumeDoPeriodo, faltandoNoDia, juntarMadrugada, type Jornada } from "../shared/jornada";

const j: Jornada = { entrada: "08:00", saida: "17:00", intervalo: 60, fonte: "cadastro" };
const c = costumeDoPeriodo([], j)!; // 08:00 · 12:00 · 13:00 · 17:00
const tipos = (h: string[]) => faltandoNoDia(c, h).map((i) => i.tipo);

describe("pontos a corrigir", () => {
  it("costume pela jornada põe o almoço no meio", () => expect([c.L1, c.L2]).toEqual([720, 780]));
  it("4 batidas = completo, mesmo chegando tarde", () => expect(tipos(["11:05", "13:03", "14:03", "17:31"])).toEqual([]));
  it("2 batidas num dia curto de sábado = completo", () => expect(faltandoNoDia(c, ["08:00", "12:00"], { fimDeSemana: true })).toEqual([]));
  it("dia de semana: entrou e saiu para o almoço e não voltou (Rafaela 16/12/2020)", () => {
    const k = { E: 510, L1: 799, L2: 858, S: 1050, fonte: "batidas" as const }; // 08:30 · 13:19 · 14:18 · 17:30
    expect(faltandoNoDia(k, ["08:32", "13:42"]).map((i) => i.texto)).toEqual(["Saída ou volta do almoço (só uma foi batida)", "Saída da empresa"]);
  });
  it("dia de semana: meio expediente que termina perto da saída de costume = completo", () => {
    const k = { E: 780, L1: 960, L2: 1020, S: 1080, fonte: "batidas" as const }; // 13:00 · 16:00 · 17:00 · 18:00
    expect(faltandoNoDia(k, ["13:00", "18:00"])).toEqual([]);
  });
  it("só entrada e saída num dia cheio: falta o almoço", () => {
    const r = faltandoNoDia(c, ["08:02", "17:10"]);
    expect(r.map((i) => i.tipo)).toEqual(["almoco"]);
    expect(r[0].previsto).toBe("12:00 e 13:00");
  });
  it("sem entrada", () => expect(tipos(["12:01", "13:00", "17:05"])).toEqual(["entrada"]));
  it("sem saída", () => expect(tipos(["07:43", "12:06", "13:19"])).toEqual(["saida"]));
  it("bateu 12:00 e não voltou: falta a volta", () => {
    const r = faltandoNoDia(c, ["08:00", "12:00", "17:02"]);
    expect(r.map((i) => i.texto)).toEqual(["Volta do almoço"]);
  });
  it("bateu 13:00: falta a saída para o almoço", () => expect(faltandoNoDia(c, ["08:00", "13:01", "17:00"]).map((i) => i.texto)).toEqual(["Saída para o almoço"]));
  it("batida no meio do almoço: dúvida entre saída e volta", () => expect(faltandoNoDia(c, ["08:00", "12:30", "17:00"])[0].texto).toMatch(/Saída ou volta/));
  it("só a entrada: falta almoço e saída", () => expect(tipos(["07:57"])).toEqual(["almoco", "saida"]));
  it("costume pelas batidas do mês", () => {
    const k = costumeDoPeriodo([["07:40", "12:00", "13:00", "16:40"], ["07:45", "12:05", "13:05", "16:45"], ["07:42", "11:58", "12:58", "16:50"]], j)!;
    expect(k.fonte).toBe("batidas");
    expect(faltandoNoDia(k, ["07:41", "12:01", "12:59"]).map((i) => i.tipo)).toEqual(["saida"]);
  });
  it("almoço tarde (1 h entre duas batidas): falta a saída", () => expect(tipos(["09:16", "15:52", "16:52"])).toEqual(["saida"]));
  it("chegou e bateu só almoço e saída: falta a entrada", () => expect(tipos(["12:01", "13:19", "17:52"])).toEqual(["entrada"]));
  it("só as duas do almoço: falta entrada e saída", () => expect(tipos(["12:00", "13:00"])).toEqual(["entrada", "saida"]));
  it("5 batidas: diz qual ficou sem par", () => expect(faltandoNoDia(c, ["08:15", "09:40", "12:00", "13:00", "17:00"])[0].texto).toMatch(/09:40/));
  it("saída depois da meia-noite vai para o dia anterior", () => {
    const ant = (d: string) => ({ "2026-09-05": "2026-09-04" } as Record<string, string>)[d] ?? "";
    const r = juntarMadrugada(new Map([["2026-09-04", ["07:38", "12:28", "14:11"]], ["2026-09-05", ["01:19"]]]), ant);
    expect(r.get("2026-09-04")).toEqual(["07:38", "12:28", "14:11", "25:19"]);
    expect(r.has("2026-09-05")).toBe(false);
    expect(faltandoNoDia(c, r.get("2026-09-04")!)).toEqual([]);
  });
});
