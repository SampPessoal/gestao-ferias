import { describe, expect, it } from "vitest";
import { avaliarDia, estimarJornada, intervaloEmMin, jornadaDoCadastro } from "../shared/jornada";

describe("Jornada e pontualidade", () => {
  const j = jornadaDoCadastro("08:30", "17:30", "1")!;
  it("lê a jornada do cadastro", () => {
    expect(j).toEqual({ entrada: "08:30", saida: "17:30", intervalo: 60, fonte: "cadastro" });
    expect(jornadaDoCadastro(null, "17:30", null)).toBeNull();
    expect(intervaloEmMin("01:00")).toBe(60);
    expect(intervaloEmMin("1,5")).toBe(90);
    expect(intervaloEmMin("90")).toBe(90);
  });
  it("atraso, adiantado e tolerância de 5 min", () => {
    expect(avaliarDia(j, ["08:49"], false).entrada).toEqual({ status: "atrasado", min: 19, hora: "08:49" });
    expect(avaliarDia(j, ["08:34"], false).entrada?.status).toBe("no_horario");
    expect(avaliarDia(j, ["08:10"], false).entrada).toEqual({ status: "adiantado", min: 20, hora: "08:10" });
  });
  it("saída antes / depois e horas trabalhadas", () => {
    const a = avaliarDia(j, ["08:30", "12:00", "13:00", "17:00"], true);
    expect(a.saida).toEqual({ status: "antes", min: 30, hora: "17:00" });
    expect(a.trabalhado).toBe(7 * 60 + 30);
    expect(a.previsto).toBe(8 * 60);
    expect(avaliarDia(j, ["08:30", "12:00", "13:20", "18:10"], true).saida?.status).toBe("depois");
    expect(avaliarDia(j, ["08:30", "12:00", "13:20", "18:10"], true).intervalo?.excedeu).toBe(15);
    expect(avaliarDia(j, ["08:30", "12:00"], false).saida).toBeNull(); // dia ainda aberto
  });
  it("3 h ou mais de diferença é outro turno, não atraso", () => {
    const a = avaliarDia(j, ["19:00", "23:00"], true);
    expect(a.entrada?.status).toBe("fora_jornada");
    expect(a.saida).toBeNull();
  });
  it("estagiário da tarde", () => {
    const est = jornadaDoCadastro("13:30", "17:30", null)!;
    expect(avaliarDia(est, ["13:28", "17:31"], true)).toMatchObject({ entrada: { status: "no_horario" }, saida: { status: "no_horario" } });
  });
  it("estima a jornada pelo histórico", () => {
    const dias = [["07:55", "12:01", "13:00", "17:02"], ["08:03", "12:00", "13:01", "17:05"], ["07:58", "12:00", "13:00", "16:58"], ["08:01", "12:02", "13:02", "17:00"], ["08:05", "12:00", "13:00", "17:10"]].map((horas) => ({ horas }));
    expect(estimarJornada(dias)).toEqual({ entrada: "08:00", saida: "17:00", intervalo: 60, fonte: "estimada" });
    expect(estimarJornada(dias.slice(0, 3))).toBeNull();
  });
});
