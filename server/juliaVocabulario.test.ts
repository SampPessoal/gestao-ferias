import { describe, expect, it } from "vitest";
import { corrigirPalavra, entenderPedido } from "./juliaVocabulario";

const cs = [
  { id: 1, nome: "IGOR SANTOS SILVA", status: "ativo" }, { id: 2, nome: "WELLINGTON WANDERLEY DE MORAES", status: "ativo" },
  { id: 3, nome: "ANTONIETA QUEIROZ DE SOUZA", status: "ativo" }, { id: 4, nome: "DIJALMA GUIMARAES PASSOS SALES", status: "ativo" },
] as any;
const e = (s: string) => entenderPedido(s, cs);

describe("vocabulário aberto", () => {
  it("o pedido original e variações viram relatório de dependentes do odonto", () => {
    for (const s of [
      "quero uma relação dos dependentes do plano odontologico",
      "QUERO UMA RELACAO DOS DEPENDENTES DO PLANO ODONTOLOGICO",
      "puxa os dependentes do odonto",
      "me mostra td os dependetes do plano odontologio",
      "monta uma lista dos dependentes do dentista",
      "tira um levantamento dos dependentes do odonto",
    ]) {
      const t = e(s);
      expect(t, s).toMatch(/\b(relacao|relatorio)\b/);
      expect(t, s).toMatch(/\bdependentes\b/);
      expect(t, s).toMatch(/\bodonto\b/);
    }
  });
  it("sinônimos e abreviações", () => {
    expect(e("relaçao dos funcionarios demitidos")).toMatch(/colaboradores desligados/);
    expect(e("me passa uma planilha do vale alimentacao")).toMatch(/relatorio .*vr/);
    expect(e("qnts func tem convenio medico")).toMatch(/quantos colaboradores tem plano de saude/);
    expect(e("quero no excell os aniversarios de dezembro")).toMatch(/relatorio excel/);
  });
  it("erros de digitação em palavras-chave", () => {
    expect(corrigirPalavra("dependetes")).toBe("dependentes");
    expect(corrigirPalavra("colaboradroes")).toBe("colaboradores");
    expect(corrigirPalavra("aniversariates")).toBe("aniversariantes");
    expect(corrigirPalavra("movimentaçao".normalize("NFD").replace(/[\u0300-\u036f]/g, ""))).toBe("movimentacao");
  });
  it("não mexe em nomes, palavras comuns nem em pedidos que já funcionavam", () => {
    expect(e("plano do Wellington Wanderley")).toBe("plano do Wellington Wanderley");
    expect(e("mostra o plano do Igor Santos")).not.toMatch(/relacao/);
    expect(e("como funciona a folha do mês")).toBe("como funciona a folha do mês");
    expect(e("criar setor Fábrica Lauro na Sudoeste")).toBe("criar setor Fábrica Lauro na Sudoeste");
    expect(e("alterar VR do Igor Santos para 42,50")).toBe("alterar VR do Igor Santos para 42,50");
    expect(e("ficha do Dijalma em word")).toBe("ficha do Dijalma em word");
  });
});
