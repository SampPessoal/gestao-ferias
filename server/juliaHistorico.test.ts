import { describe, expect, it } from "vitest";
import { escopo, planejarDesfazer } from "./juliaHistorico";

describe("desfazer: plano de volta", () => {
  it("alteração que criou linha (ex.: folga): apaga só a criada", () => {
    const p = planejarDesfazer([{ id: 1 }, { id: 2 }], [1, 2, 7], [1, 2, 7, 8]);
    expect(p.apagar).toEqual([7]); // a 8 foi criada depois, por outra pessoa: fica
    expect(p.atualizar.map((r) => r.id)).toEqual([1, 2]);
    expect(p.recriar).toEqual([]);
  });
  it("alteração que apagou linha (ex.: excluir folga): recria", () => {
    const p = planejarDesfazer([{ id: 3, x: 1 }], [], []);
    expect(p.recriar).toEqual([{ id: 3, x: 1 }]);
  });
  it("usuários: só atualiza (nunca recria senha)", () => {
    expect(planejarDesfazer([{ id: 2, role: "usuario" }], [2], [], true).recriar).toEqual([]);
  });
  it("escopo de cada comando", () => {
    expect(escopo("vr", [5]).map((e) => e.nome)).toEqual(["colaboradores"]);
    expect(escopo("status", [5]).map((e) => e.nome)).toEqual(["colaboradores", "planoSaude", "planoOdontologico"]);
    expect(escopo("cancelarFerias", [5]).map((e) => e.nome)).toEqual(["colaboradores", "historicoFerias", "cancelamentoFerias"]);
    expect(escopo("usuarioAlterar", [2])[0].colunas).toEqual(["id", "role", "ativo"]);
  });
});
