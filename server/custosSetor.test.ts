import { describe, expect, it } from "vitest";
import { acharPessoa, tipoDoSetor, SEM_SETOR } from "./custos";

const pessoas = [
  { id: 1, nome: "JOSE EDUARDO BARBOSA DE CARVALHO", cpf: "111.222.333-44", setor: "Freire Live" },
  { id: 2, nome: "GERIEL DOS SANTOS CASTRO SOARES", cpf: null, setor: "Fábrica SSA" },
  { id: 3, nome: "ANA CAROLINA ASSIS DE ALMEIDA", cpf: null, setor: "Freire Live" },
];
const porId = new Map(pessoas.map((p) => [p.id, p]));

describe("custos por setor", () => {
  it("acha pelo vínculo, CPF e nome cortado da fatura", () => {
    expect(acharPessoa({ colaboradorId: 3, nome: "x" }, pessoas, porId)?.id).toBe(3);
    expect(acharPessoa({ cpf: "11122233344", nome: "x" }, pessoas, porId)?.id).toBe(1);
    expect(acharPessoa({ nome: "JOSE EDUARDO BARBOSA DE" }, pessoas, porId)?.id).toBe(1);
    expect(acharPessoa({ nome: "GERIEL DOS SANTOS CASTRO SOARES1437855598" }, pessoas, porId)?.id).toBe(2);
    expect(acharPessoa({ nome: "RAINE ANDRADE DOS SANTOS" }, pessoas, porId)).toBeNull();
  });
  it("Live, Fábrica e sem setor", () => {
    expect(tipoDoSetor("Sudoeste Live")).toBe("Live");
    expect(tipoDoSetor("Fábrica Smed Alagoas")).toBe("Fábrica");
    expect(tipoDoSetor(SEM_SETOR)).toBe("Sem setor");
  });
});
