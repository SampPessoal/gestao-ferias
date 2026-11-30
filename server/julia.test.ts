import { describe, expect, it } from "vitest";
import { acharPorNome, palavraConfere, palavrasDoNome } from "./julia";
const L = [
  { nome: "IGOR SANTOS SILVA", status: "ativo" }, { nome: "CLEILSON SANTANA GOMES", status: "ativo" },
  { nome: "WELLINGTON WANDERLEY DE MORAES", status: "ativo" }, { nome: "WELLINGTON GAUTAMA COSTA BORGES JUNIOR", status: "ativo" },
  { nome: "MARCO ANTONIO OLIVEIRA RIBEIRO", status: "ativo" }, { nome: "MARCO ANTONIO BARRETO DOS SANTOS", status: "ativo" },
];
describe("Júlia — nomes", () => {
  it("aceita erro de digitação", () => {
    expect(palavraConfere("cleison", "cleilson")).toBe(true);
    expect(palavraConfere("jeferson", "peterson")).toBe(false);
    expect(acharPorNome(["cleison", "santana"], L).map((c) => c.nome)).toEqual(["CLEILSON SANTANA GOMES"]);
  });
  it("primeiro + último nome", () => {
    expect(acharPorNome(["igor", "silva"], L).map((c) => c.nome)).toEqual(["IGOR SANTOS SILVA"]);
    expect(acharPorNome(["wellington", "wanderley"], L).map((c) => c.nome)).toEqual(["WELLINGTON WANDERLEY DE MORAES"]);
  });
  it("ambíguo devolve as opções", () => {
    expect(acharPorNome(["marco", "antonio"], L).length).toBe(2);
  });
});

describe("Júlia — palavras do nome", () => {
  it("tira as palavras da pergunta", () => {
    expect(palavrasDoNome("quando a lorena foi admitida?")).toEqual(["lorena"]);
    expect(palavrasDoNome("Qual é a data de nascimento do Igor Santos?")).toEqual(["igor", "santos"]);
    expect(palavrasDoNome("quanto a empresa paga do plano dele, Wellington Wanderley")).toEqual(["wellington", "wanderley"]);
    expect(palavrasDoNome("quais os benefícios da Ana Carolina")).toEqual(["ana", "carolina"]);
    expect(palavrasDoNome("plano do marco antonio")).toEqual(["marco", "antonio"]);
    expect(palavrasDoNome("aniversariantes de março")).toEqual([]);
  });
});
