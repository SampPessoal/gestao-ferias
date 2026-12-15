import { describe, expect, it } from "vitest";
import { cidadeChave } from "./db";
import { proximosFeriadosInterior, secaoFeriadosInterior } from "./feriadosInterior";

const f = (data: string, nome: string, municipio: string | null, extra: Partial<{ recorrente: boolean; ativo: boolean; tipo: string }> = {}) =>
  ({ data, nome, municipio, tipo: "municipal", recorrente: true, ativo: true, ...extra });
const cs = [
  { id: 1, nome: "TALITA OLIVEIRA GOMES", cidadeInterior: "Paulo Afonso - BA" },
  { id: 2, nome: "IGOR SANTOS", cidadeInterior: null },
  { id: 3, nome: "ISAAC MARQUES", cidadeInterior: "Feira de Santana - BA" },
];

describe("Feriados das cidades do interior", () => {
  it("compara a cidade sem acento, caixa ou UF", () => {
    expect(cidadeChave("Paulo Afonso - BA")).toBe("PAULO AFONSO");
    expect(cidadeChave("PAULO AFONSO")).toBe("PAULO AFONSO");
    expect(cidadeChave("Ilhéus - BA")).toBe(cidadeChave("ILHEUS"));
  });
  it("só pega quem é da cidade e só nos próximos 30 dias", () => {
    const fs = [f("2026-07-28", "Emancipação", "Paulo Afonso - BA"), f("2026-12-25", "Natal", null, { tipo: "nacional" }), f("2026-01-06", "Reis", "Salvador")];
    const r = proximosFeriadosInterior("2027-07-10", fs, cs);
    expect(r).toHaveLength(1);
    expect(r[0].data).toBe("2027-07-28");
    expect(r[0].pessoas.map((p) => p.id)).toEqual([1]);
    expect(proximosFeriadosInterior("2027-06-01", fs, cs)).toHaveLength(0);
  });
  it("recorrente passa para o ano seguinte", () => {
    const r = proximosFeriadosInterior("2026-12-20", [f("2026-01-07", "São Tomaz", "Paulo Afonso - BA")], cs);
    expect(r[0].data).toBe("2027-01-07");
  });
  it("aviso de Pendências com cidade e feriado", () => {
    const s = secaoFeriadosInterior("2027-07-10", [f("2026-07-26", "Senhora Sant'Ana", "Feira de Santana - BA")], cs);
    expect(s?.itens[0].nome).toBe("Isaac Marques");
    expect(s?.itens[0].detalhe).toContain("Feira de Santana");
    expect(s?.itens[0].detalhe).toContain("26/07 (seg)");
  });
});
