import { describe, expect, it } from "vitest";
import { acharPorNome, palavrasDoNome, pessoaCitada } from "./julia";
import { entenderPedido } from "./juliaVocabulario";
import { tentarRelatorio } from "./juliaRelatorios";

const cs = [
  { id: 1, nome: "JOAO VITOR PRATES CERQUEIRA", status: "ativo", empresa: "SOLAR" },
  { id: 2, nome: "WELLINGTON ANDRADE FREIRE", status: "ativo", empresa: "SUDOESTE" },
  { id: 3, nome: "IGOR SANTOS SILVA", status: "ativo", empresa: "SUDOESTE" },
  { id: 4, nome: "SABRINA COSTA", status: "ativo", empresa: "FREIRE" },
] as any;

describe("pergunta sobre UMA pessoa", () => {
  const frase = "quero sabe qual e o plano odontologico do colaborador joao vitor prates";
  it("acha o colaborador mesmo com palavras a mais", () => {
    expect(acharPorNome(palavrasDoNome(frase), cs).map((c: any) => c.id)).toEqual([1]);
    expect(pessoaCitada(frase, cs)?.id).toBe(1);
  });
  it("não vira relação geral", async () => {
    const t = entenderPedido(frase, cs);
    expect(t).not.toMatch(/^relacao/);
    expect(await tentarRelatorio(t, cs)).toBeNull();
    expect(await tentarRelatorio("relacao do odonto do Igor Santos", cs)).toBeNull();
  });
  it("relações gerais continuam (empresa e mês não contam como pessoa)", () => {
    expect(pessoaCitada("relacao dos dependentes do odonto da freire", cs)).toBeNull();
    expect(entenderPedido("puxa os dependentes do odonto da freire", cs)).toMatch(/^relacao/);
    expect(pessoaCitada("relatorio de aniversariantes de dezembro", cs)).toBeNull();
    expect(pessoaCitada("relatorio de colaboradores ativos", cs)).toBeNull();
    expect(pessoaCitada("relatorio do seguro da sudoeste", cs)).toBeNull();
  });
});

describe("nomes parecidos com palavras do sistema", () => {
  it("'relatório dos desligados' não vira pergunta sobre alguém chamado Desligado", () => {
    expect(pessoaCitada("relatorio dos desligados", [{ id: 9, nome: "EDSON DESLIGADO", status: "inativo" }] as any)).toBeNull();
  });
});
