import { describe, expect, it } from "vitest";
import { batidasDoDia, horasUnicas, juntarProximas } from "../shared/zorya";

describe("batidas que valem no dia", () => {
  it("a mesma batida repetida conta uma vez (17:30 lançado 15 vezes)", () =>
    expect(horasUnicas(["08:26:56", "12:00:26", "13:02:34", ...Array(15).fill("17:30:00")])).toEqual(["08:26", "12:00", "13:02", "17:30"]));
  it("recadastro no mesmo dia: vale o cadastro com o dia completo (Rafaela 17/12/2020)", () => {
    const r = batidasDoDia([{ cadastro: "44727", horas: ["08:32", "12:00", "13:01"] }, { cadastro: "78281", horas: ["08:30", "12:05", "13:05", "17:31"] }]);
    expect(r.horas).toEqual(["08:30", "12:05", "13:05", "17:31"]);
    expect(r.cadastro).toBe("78281");
  });
  it("um cadastro só: fica como está", () => expect(batidasDoDia([{ cadastro: "1", horas: ["08:00", "12:00", "13:00"] }]).horas).toEqual(["08:00", "12:00", "13:00"]));
  it("dia dividido entre os dois cadastros: junta", () => {
    const r = batidasDoDia([{ cadastro: "10", horas: ["08:00", "12:00"] }, { cadastro: "20", horas: ["13:00", "17:00"] }]);
    expect(r.horas).toEqual(["08:00", "12:00", "13:00", "17:00"]);
    expect(r.juntou).toBe(true);
  });
  it("nenhum fecha: o que tem mais batidas", () =>
    expect(batidasDoDia([{ cadastro: "10", horas: ["08:00"] }, { cadastro: "20", horas: ["08:01", "12:00", "13:00"] }]).cadastro).toBe("20"));
  it("batidas a menos de 10 min viram uma só ao juntar", () => expect(juntarProximas(["08:30", "08:32", "12:00", "12:05"])).toEqual(["08:30", "12:00"]));
});

import { repetidas } from "../shared/zorya";
describe("batidas repetidas que o Zorya conta", () => {
  it("acha a cópia (Bruno 16/11: 08:30 duas vezes)", () =>
    expect(repetidas(["08:30:00", "08:30:12", "12:00", "13:00", "17:30"])).toEqual([{ hora: "08:30", vezes: 2 }]));
  it("sem repetição não acusa nada", () => expect(repetidas(["08:00", "12:00", "13:00", "17:00"])).toEqual([]));
});
