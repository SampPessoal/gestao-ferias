// Júlia — gestão de pessoas (novas telas): checklist de desligamento e motivos de saída.
import { acharPorNome, type Colab, nomeBonito, palavrasDoNome, type RespostaJulia } from "./julia";
import { hojeBahia, somarDias } from "./juliaDia";

type R = RespostaJulia;
const norm = (s: string) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9/: ]/g, " ").replace(/\s+/g, " ").trim();
const br = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");

export const PEDE_CHECKLIST = /\bchecklist (de |do )?(desligamento|saida)\b|\bdesligamentos? (pendentes?|em aberto|abertos?)\b|\btarefas (de|do) desligamento\b|\bentrevista de saida\b/;
export const PEDE_MOTIVOS = /\bmotivos? (de |do |dos )?(desligamento|saida|demissao|demissoes|desligamentos)\b|\bpor que (as pessoas )?(estao )?(saindo|sairam|pediram demissao)\b/;

export async function tentarGestao(pergunta: string, cs: Colab[]): Promise<R | null> {
  const t = norm(pergunta);
  if (/\bcomo (faco|fazer|funciona)\b/.test(t)) return null;
  if (PEDE_MOTIVOS.test(t)) return motivos();
  if (PEDE_CHECKLIST.test(t)) return checklist(t, cs);
  return null;
}

async function checklist(t: string, cs: Colab[]): Promise<R> {
  const { TAREFAS_DESLIGAMENTO, rotuloMotivo, tarefasAbertas } = await import("../shared/desligamento");
  const pal = palavrasDoNome(t.replace(/\b(checklist|de|do|da|desligamento|desligamentos|saida|pendentes?|em|aberto|abertos?|tarefas|entrevista|mostra|mostre|ver|me|o|a|como|esta|ta)\b/g, " "));
  const inativos = cs.filter((c) => c.status !== "ativo");
  if (pal.length) {
    const a = acharPorNome(pal, inativos);
    if (!a.length) return { texto: `Não encontrei ninguém desligado com "${pal.join(" ")}".` };
    if (a.length > 1) return { texto: `Encontrei ${a.length} pessoas. Qual delas?`, sugestoes: a.slice(0, 6).map((c) => `Checklist de desligamento do ${nomeBonito(c.nome)}`) };
    const c = a[0];
    const { lerDesligamento } = await import("./desligamento");
    const x = await lerDesligamento(c.id);
    if (!x) return { titulo: `Desligamento — ${nomeBonito(c.nome)}`, texto: "O checklist dele ainda não foi aberto. Abra a ficha dele (colaborador inativo) para marcar motivo e tarefas." };
    const abertas = tarefasAbertas(x);
    return {
      titulo: `Desligamento — ${nomeBonito(c.nome)}`,
      texto: `Saiu ${br(x.data)} · ${rotuloMotivo(x.motivo)}${x.obs ? ` · ${x.obs}` : ""}. ${abertas.length ? `Falta ${abertas.length}: ${abertas.map((a) => a.rotulo.toLowerCase()).join("; ")}.` : "Checklist completo ✓"}${x.entrevista?.nota != null ? ` Entrevista de saída: nota ${x.entrevista.nota}.` : ""} Para marcar, abra a ficha dele.`,
      tabela: { colunas: ["Tarefa", "Situação"], linhas: TAREFAS_DESLIGAMENTO.map((tt) => { const v = x.tarefas[tt.chave]; return [tt.rotulo, v?.feito ? "Feito" : v?.naoSeAplica ? "Não se aplica" : "Pendente"]; }) },
    };
  }
  const { checklistsAbertos } = await import("./desligamento");
  const l = await checklistsAbertos();
  if (!l.length) return { titulo: "Checklist de desligamento", texto: "Nenhum desligamento com tarefa aberta nos últimos 60 dias. ✓" };
  return {
    titulo: `Checklist de desligamento — ${l.length} em aberto`,
    texto: "Desligados nos últimos 60 dias com tarefa pendente ou sem motivo. Para ver um: \"checklist de desligamento do Fulano\".",
    tabela: { colunas: ["Nome", "Saiu", "Motivo", "Falta"], linhas: l.map((x) => [nomeBonito(x.nome), br(x.data), x.motivo ? rotuloMotivo(x.motivo) : "—", String(x.abertas.length)]) },
  };
}

async function motivos(): Promise<R> {
  const { lerTodosDesligamentos } = await import("./desligamento");
  const { rotuloMotivo } = await import("../shared/desligamento");
  const desde = somarDias(hojeBahia(), -365);
  const todos = Array.from((await lerTodosDesligamentos()).values()).filter((x) => (x.data ?? "") >= desde);
  if (!todos.length) return { titulo: "Motivos de desligamento", texto: "Ainda não há motivos registrados nos últimos 12 meses. O motivo passou a ser pedido ao inativar (ou na ficha do inativo)." };
  const cont = new Map<string, number>();
  for (const x of todos) cont.set(rotuloMotivo(x.motivo), (cont.get(rotuloMotivo(x.motivo)) ?? 0) + 1);
  const linhas = Array.from(cont.entries()).sort((a, b) => b[1] - a[1]);
  const notas = todos.map((x) => x.entrevista?.nota).filter((n): n is number => n != null);
  return {
    titulo: `Motivos de desligamento — ${todos.length} nos últimos 12 meses`,
    texto: linhas.map(([m, n]) => `${m}: ${n}`).join(" · ") + (notas.length ? `. Nota média na entrevista de saída: ${(notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1)} (${notas.length} resposta(s)).` : "."),
    tabela: { colunas: ["Motivo", "Pessoas"], linhas: linhas.map(([m, n]) => [m, String(n)]) },
  };
}
