import { describe, expect, it } from "vitest";
import { desmascarar, mascararNomes, vale_traduzir } from "./juliaTradutor";

const cs = [{ nome: "GLEDSON SANTIAGO" }, { nome: "RAMON PARAGUASSU RANGEL CARDOSO" }, { nome: "DAVI SANTOS BORGENS" }, { nome: "MARIA ROSA LIMA" }];
describe("Júlia — tradutor (nomes não vão para a IA)", () => {
  it("troca nomes por marcadores e devolve depois", () => {
    const m = mascararNomes("bota o Gledson pra folgar sexta à tarde por causa do Novembro Azul", cs);
    expect(m.texto).toBe("bota o [P1] pra folgar sexta à tarde por causa do Novembro Azul");
    expect(m.nomes).toEqual(["Gledson"]);
    expect(desmascarar("registrar meia folga do [P1] dia 18/12 à tarde", m.nomes)).toBe("registrar meia folga do Gledson dia 18/12 à tarde");
  });
  it("nome composto vira um marcador; lista e mês não", () => {
    const m = mascararNomes("coloca Ramon Paraguassu e Davi Santos na lista Outubro Rosa", cs, ["Outubro Rosa"]);
    expect(m.texto).toBe("coloca [P1] e [P2] na lista Outubro Rosa");
    expect(m.nomes).toEqual(["Ramon Paraguassu", "Davi Santos"]);
  });
  it("erro de digitação no nome também é escondido", () => {
    expect(mascararNomes("folga pro Gledsom amanhã", cs).nomes).toEqual(["Gledsom"]);
  });
  it("quando vale traduzir", () => {
    expect(vale_traduzir({ texto: "Não entendi a pergunta." })).toBe(true);
    expect(vale_traduzir({ texto: "Qual o dia da folga? Ex.: ..." })).toBe(true);
    expect(vale_traduzir({ texto: "Nada foi gravado ainda.", acao: { tipo: "folga", titulo: "", colunas: [], itens: [] } })).toBe(false);
    expect(vale_traduzir({ texto: "3 pessoas:", tabela: { colunas: [], linhas: [] } })).toBe(false);
  });
});
