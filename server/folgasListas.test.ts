import { describe, expect, it } from "vitest";
import { juntarPessoas, resumir, type ListaFolga } from "./folgasListas";

const base: ListaFolga = { id: "x", nome: "Novembro Azul", prazo: null, obs: null, criadoEm: "2026-11-03T10:00:00Z", criadoPor: "RH", pessoas: [] };
describe("listas de folgas a tirar", () => {
  it("junta pessoas sem repetir e devolve quem foi tirado por engano", () => {
    let l = juntarPessoas(base, [1, 2, 2, 3], "RH", "t1");
    l = { ...l, pessoas: l.pessoas.map((p) => (p.colaboradorId === 3 ? { ...p, status: "removido" as const } : p.colaboradorId === 2 ? { ...p, status: "tirou" as const } : p)) };
    l = juntarPessoas(l, [2, 3, 4], "RH", "t2");
    expect(l.pessoas.map((p) => `${p.colaboradorId}:${p.status}`)).toEqual(["1:pendente", "2:tirou", "3:pendente", "4:pendente"]);
  });
  it("resumo: inativos somem, conta quem já tirou, conclui quando não falta ninguém", () => {
    const l = juntarPessoas(base, [1, 2, 3], "RH", "t");
    l.pessoas[0].status = "tirou";
    expect(resumir(l, new Set([1, 2]))).toEqual({ pendentes: 1, tiraram: 1, total: 2, concluida: false });
    l.pessoas[1].status = "tirou";
    expect(resumir(l, new Set([1, 2])).concluida).toBe(true);
  });
});
