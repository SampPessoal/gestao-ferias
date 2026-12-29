import { describe, expect, it } from "vitest";
import { decompor } from "./custosExplicacao";

const p = (o: Partial<any>) => ({ id: 1, nome: "ANA", empresa: "SUDOESTE", setor: "Sudoeste Live", vr: 0, vt: 0, diaVR: 41.22, diaVT: 0, diasBase: 20, ferias: 0, atestado: 0, faltas: 0, adicionais: 0, ...o });
describe("por que o VR mudou", () => {
  it("férias explicam a queda", () => {
    const r = decompor(p({ vr: 412.2, ferias: 10 }), p({ vr: 824.4 }), "vr");
    expect(r).toEqual([expect.objectContaining({ causa: "ferias", valor: -412.2 })]);
  });
  it("dias úteis e falta", () => {
    const r = decompor(p({ vr: 41.22 * 19, diasBase: 20, faltas: 1 }), p({ vr: 41.22 * 22, diasBase: 22 }), "vr");
    const m = Object.fromEntries(r.map((x) => [x.causa, x.valor]));
    expect(m.diasUteis).toBeCloseTo(-82.44); expect(m.faltas).toBeCloseTo(-41.22); expect(m.outros).toBeUndefined();
  });
  it("entrou e saiu", () => {
    expect(decompor(p({ vr: 800 }), undefined, "vr")[0]).toMatchObject({ causa: "entrou", valor: 800 });
    expect(decompor(undefined, p({ vr: 800 }), "vr")[0]).toMatchObject({ causa: "saiu", valor: -800 });
  });
  it("sobra vai para outros", () => {
    const r = decompor(p({ vr: 700 }), p({ vr: 824.4 }), "vr");
    expect(r).toEqual([expect.objectContaining({ causa: "outros", valor: -124.4 })]);
  });
});
