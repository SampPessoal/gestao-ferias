import { describe, expect, it, vi } from "vitest";
import { diasNoMes, resumoAbonosPorMes } from "../shared/abonosMes";

const linhas = [
  { colaboradorId: 1, dataAbono: "2026-09-10", dataAbono2: "2026-09-11", diasAbonados: 2, anoReferencia: 2026 },
  { colaboradorId: 2, dataAbono: "2026-09-30", dataAbono2: "2026-10-01", diasAbonados: 2, anoReferencia: 2025 },
  { colaboradorId: 3, dataAbono: "2026-10-15", dataAbono2: null, diasAbonados: 1, anoReferencia: 2026 },
  { colaboradorId: 1, dataAbono: "2025-09-02", dataAbono2: null, diasAbonados: 1, anoReferencia: 2025 },
];
const fila = (rows: unknown[]) => { const p: any = Promise.resolve(rows); p.where = () => fila(rows); p.orderBy = () => fila(rows); return p; };
vi.mock("./db", async (orig) => ({
  ...(await orig<typeof import("./db")>()),
  getDb: async () => ({ select: () => ({ from: () => fila(linhas) }) }),
}));
import { tentarBloco1 } from "./juliaBloco1";

const base = { cpf: null, admissao: "2020-01-01", dataNascimento: null, empresa: "SUDOESTE", setor: "Live" };
const cs = [
  { ...base, id: 1, nome: "ANA PAULA SOUZA", status: "ativo" },
  { ...base, id: 2, nome: "BRUNO LIMA", status: "ativo" },
  { ...base, id: 3, nome: "CARLA DIAS", status: "ativo" },
] as any;

describe("abonos por mês do calendário", () => {
  it("conta cada dia no mês em que caiu, sem olhar o ano de referência", () => {
    expect(diasNoMes(linhas[1], 2026, 9)).toBe(1);
    expect(diasNoMes(linhas[1], 2026, 10)).toBe(1);
    const r = resumoAbonosPorMes(linhas, 2026);
    expect(r[8]).toEqual({ mes: 9, pessoas: 2, dias: 3 });
    expect(r[9]).toEqual({ mes: 10, pessoas: 2, dias: 2 });
    expect(r[0]).toEqual({ mes: 1, pessoas: 0, dias: 0 });
  });
  it("Júlia responde quantas pessoas tiraram abono no mês", async () => {
    const r = (await tentarBloco1("quantas pessoas tiraram abono em setembro de 2026", cs))!;
    expect(r.texto).toBe("2 pessoa(s) tiraram abono em setembro/2026, somando 3 dia(s).");
    expect(r.tabela?.linhas.map((l) => l[0])).toEqual(["Ana Paula Souza", "Bruno Lima"]);
    const o = (await tentarBloco1("abonos de outubro 2026", cs))!;
    expect(o.titulo).toBe("Abonos de Outubro/2026");
    expect(o.tabela?.linhas.length).toBe(2);
  });
});
