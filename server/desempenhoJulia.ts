// Júlia — avaliação de desempenho e pesquisa de clima (resumos).
import { acharPorNome, type Colab, nomeBonito, palavrasDoNome, type RespostaJulia } from "./julia";
import { conceito, resultadoClima, zonaEnps } from "../shared/desempenho";

const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const num = (n: number | null) => (n == null ? "—" : n.toFixed(1).replace(".", ","));

export async function lerUltimoClima(): Promise<RespostaJulia> {
  const { listarClimas, respostasClima } = await import("./desempenho");
  const climas = await listarClimas();
  if (!climas.length) return { titulo: "Pesquisa de clima", texto: "Ainda não há pesquisa de clima. Para criar: Gestão › Desempenho e clima › Pesquisa de clima." };
  const c = climas[0];
  const r = resultadoClima(await respostasClima(c.id));
  return {
    titulo: `${c.nome} — ${r.geral.total} resposta(s)`,
    texto: r.geral.total ? `eNPS ${r.geral.valor} (${zonaEnps(r.geral.valor)}): ${r.geral.promotores} promotores, ${r.geral.neutros} neutros, ${r.geral.detratores} detratores. ${c.status === "aberta" ? `Aberta até ${br(c.prazo)}.` : "Encerrada."}` : `Ainda sem respostas. ${c.status === "aberta" ? `Aberta até ${br(c.prazo)}.` : ""}`,
    tabela: r.geral.total ? { colunas: ["Pergunta", "Média (1 a 5)"], linhas: r.porPergunta.map((p) => [p.rotulo, num(p.media)]) } : undefined,
  };
}

export async function resumoAvaliacoes(t: string, cs: Colab[]): Promise<RespostaJulia> {
  const { listarCiclos, situacaoCiclo } = await import("./desempenho");
  const ciclos = await listarCiclos();
  if (!ciclos.length) return { titulo: "Avaliação de desempenho", texto: "Ainda não há ciclo de avaliação. Para criar: Gestão › Desempenho e clima › Novo ciclo." };
  const pal = palavrasDoNome(t.replace(/\b(avaliac\w*|de|do|da|desempenho|ciclos?|como|foi|esta|a|o|ultima|ultimo)\b/g, " "));
  const pessoa = pal.length ? acharPorNome(pal, cs) : [];
  if (pessoa.length === 1) {
    const linhas: string[][] = [];
    for (const c of ciclos) {
      const s = await situacaoCiclo(c);
      const l = s.linhas.find((x) => x.colaboradorId === pessoa[0].id);
      if (l) linhas.push([c.nome, num(l.mediaAuto), num(l.mediaGestor), conceito(l.mediaGestor), l.feedback ? "sim" : "não"]);
    }
    return linhas.length
      ? { titulo: `Avaliações — ${nomeBonito(pessoa[0].nome)}`, texto: `${linhas.length} ciclo(s). Média do gestor no último: ${linhas[0][2]} (${linhas[0][3]}).`, tabela: { colunas: ["Ciclo", "Auto", "Gestor", "Conceito", "Feedback"], linhas } }
      : { texto: `${nomeBonito(pessoa[0].nome)} não participou de nenhum ciclo de avaliação.` };
  }
  const c = ciclos[0];
  const s = await situacaoCiclo(c);
  return {
    titulo: `${c.nome} — ${s.totais.participantes} pessoa(s)`,
    texto: `Prazo ${br(c.prazo)} (${c.status}). Autoavaliações: ${s.totais.auto}. Do gestor: ${s.totais.gestor}. Feedbacks: ${s.totais.feedback}. Para ver alguém: "avaliação do Fulano".`,
    tabela: { colunas: ["Competência", "Média (gestor)"], linhas: s.porComp.map((p) => [p.rotulo, num(p.media)]) },
  };
}
