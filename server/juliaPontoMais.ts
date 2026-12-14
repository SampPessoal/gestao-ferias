// Júlia — tudo o que as telas de ponto e de pendências fazem, também pela conversa:
//  • Ponto ao vivo (aba Hoje): atrasados, quem não bateu, trabalhando, intervalo, já saiu, batida faltando, resumo.
//  • Jornadas e pontualidade: atrasos de uma pessoa ou ranking no mês, jornada cadastrada e alterar jornada (prévia + Confirmar).
//  • Pontos a corrigir de uma pessoa num período.
//  • Pendências do sistema.
//  • Vigia da jornada: hora extra acima de 2h, descanso menor que 11h, sem almoço, banco de horas alto.
//  • Contrato de experiência (45/90 dias ou 1 ano): quem está em experiência e quem vence.
//  • Folha do Zorya: atualizar agora e ver quando foi a última atualização.
// Usa as mesmas rotinas das telas (chamadas com o usuário logado), então os números são os mesmos.
import { acharPorNome, type Colab, mesNaPergunta, nomeBonito, palavrasDoNome, type RespostaJulia } from "./julia";
import { hojeBahia, somarDias } from "./juliaDia";

type R = RespostaJulia;
const norm = (s: string) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9/: ]/g, " ").replace(/\s+/g, " ").trim();
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const hm = (m: number | null | undefined) => (m == null ? "—" : `${String(Math.floor(Math.abs(m) / 60)).padStart(2, "0")}:${String(Math.abs(m) % 60).padStart(2, "0")}`);
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

async function chamador(ctx: unknown) {
  const { appRouter } = await import("./routers");
  return appRouter.createCaller(ctx as never);
}

/** Dia citado: hoje (padrão), ontem ou dd/mm. */
export function diaCitado(t: string): string {
  const hoje = hojeBahia();
  if (/\bontem\b/.test(t)) return somarDias(hoje, -1);
  const m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/.exec(t);
  return m ? `${m[3] ?? hoje.slice(0, 4)}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : hoje;
}

/** Período citado: "de 01/11 a 15/11", mês ("novembro", "mês passado", "este mês"), "desde 2023"; padrão: mês atual. */
export function periodoCitado(t: string): { inicio: string; fim: string; rotulo: string } {
  const hoje = hojeBahia();
  const datas = Array.from(t.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g)).map((m) => `${m[3] ?? hoje.slice(0, 4)}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`);
  if (datas.length >= 2) return { inicio: datas[0], fim: datas[1], rotulo: `${br(datas[0])} a ${br(datas[1])}` };
  const desde = /\bdesde (?:o comeco|o inicio|sempre|(\d{4}))\b/.exec(t);
  if (desde) { const ini = desde[1] ? `${desde[1]}-01-01` : "2017-10-01"; return { inicio: ini, fim: hoje, rotulo: `desde ${br(ini)}` }; }
  const ano = /\bem (\d{4})\b|\bano de (\d{4})\b/.exec(t);
  if (ano && !mesNaPergunta(t)) { const a = ano[1] ?? ano[2]; return { inicio: `${a}-01-01`, fim: `${a}-12-31` > hoje ? hoje : `${a}-12-31`, rotulo: a }; }
  let a = Number(hoje.slice(0, 4)), m = Number(hoje.slice(5, 7));
  if (/\bmes (passado|anterior)\b/.test(t)) { m--; if (!m) { m = 12; a--; } }
  else { const mm = mesNaPergunta(t); if (mm) { if (mm > m) a--; m = mm; } }
  const anoExplicito = /\b(20\d{2})\b/.exec(t);
  if (anoExplicito) a = Number(anoExplicito[1]);
  const ini = `${a}-${String(m).padStart(2, "0")}-01`;
  const fim = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  return { inicio: ini, fim: fim > hoje ? hoje : fim, rotulo: `${MESES[m - 1]}/${a}` };
}

function pessoa(t: string, tirar: RegExp, cs: Colab[]): { c?: Colab; erro?: R } {
  const pal = palavrasDoNome(t.replace(tirar, " ").replace(/\d{1,2}\/\d{1,2}(\/\d{4})?/g, " "));
  if (!pal.length) return {};
  const a = acharPorNome(pal, cs);
  if (!a.length) return { erro: { texto: `Não encontrei ninguém com "${pal.join(" ")}".` } };
  if (a.length > 1) return { erro: { texto: `Encontrei ${a.length} pessoas. Qual delas?`, sugestoes: a.slice(0, 6).map((c) => nomeBonito(c.nome)) } };
  return { c: a[0] };
}

export async function tentarPontoMais(pergunta: string, cs: Colab[], ctx: unknown): Promise<R | null> {
  const t = norm(pergunta);
  // Férias atrasadas/vencidas, relatórios e comandos de folga seguem para os outros blocos da Júlia
  const deFerias = /\bferias\b|\bvencid\w*\b|\brelatorio\b|\bplanilha\b|\bexcel\b/.test(t);
  if (deFerias) return (await pendencias(t, ctx)) ?? (await folhaZorya(t, ctx));
  return (await experiencia(t)) ?? (await vigia(t, cs)) ?? (await pendencias(t, ctx)) ?? (await folhaZorya(t, ctx)) ?? (await pontosACorrigir(t, cs, ctx)) ?? (await jornadaCmd(t, cs, ctx)) ?? (await atrasos(t, cs, ctx)) ?? (await aoVivo(t, ctx));
}

// ── Vigia da jornada ──
export const PEDE_VIGIA = /\bvigia\b|\brisco(s)? trabalhist\w*\b|\bhoras? extras? (acima|mais) de (2|duas) ?h\w*\b|\binterjornada\b|\b(descanso|intervalo) (menor|abaixo) (que|de) 11\b|\bsem (intervalo de )?almoco\b|\bnao (tirou|fez) (o )?almoco\b|\bbanco de horas (alto|estourad\w*|muito)\b/;
async function vigia(t: string, cs: Colab[]): Promise<R | null> {
  if (!PEDE_VIGIA.test(t) || /\bcomo (faco|fazer|funciona)\b/.test(t)) return null;
  const { vigiarJornadas, detalheVigia, textoBanco } = await import("./vigiaJornada");
  const r = await vigiarJornadas();
  const p = pessoa(t, /\b(vigia|da|de|do|jornada|riscos?|trabalhist\w*|horas?|extras?|acima|mais|2|duas|h\w*|interjornada|descanso|intervalo|menor|abaixo|que|11|sem|almoco|nao|tirou|fez|o|banco|alto|estourad\w*|muito|quem|tem|teve|mostra|mostre|me|ver|lista\w*)\b/g, cs);
  if (p.erro?.sugestoes) return p.erro;
  if (p.c) {
    const x = r.pessoas.find((y) => y.id === p.c!.id);
    if (!x) return { titulo: "Vigia da jornada", texto: `${nomeBonito(p.c.nome)} não teve nenhum risco nos últimos 30 dias (${br(r.inicio)} a ${br(r.fim)}). ✓` };
    return {
      titulo: `Vigia da jornada — ${x.nome}`,
      texto: `${br(r.inicio)} a ${br(r.fim)}: ${detalheVigia(x)}.`,
      tabela: { colunas: ["Dia", "O que aconteceu"], linhas: [...x.riscos.map((y) => [y.data.split("-").reverse().join("/"), y.texto.replace(/^\d{2}\/\d{2}: /, "")]), ...(x.banco != null ? [["Hoje", textoBanco(x.banco)]] : [])] },
    };
  }
  if (!r.pessoas.length) return { titulo: "Vigia da jornada", texto: `Nenhum risco trabalhista nos últimos 30 dias (${br(r.inicio)} a ${br(r.fim)}). ✓` };
  return {
    titulo: `Vigia da jornada — ${r.pessoas.length} pessoa(s)`,
    texto: `${br(r.inicio)} a ${br(r.fim)}. Para ver os dias de alguém: "vigia da jornada do Fulano".${r.bancoErro ? ` (Banco de horas do Zorya indisponível agora: ${r.bancoErro})` : ""}`,
    tabela: { colunas: ["Nome", "Riscos"], linhas: r.pessoas.map((x) => [x.nome, detalheVigia(x)]) },
  };
}

// ── Contrato de experiência ──
export const PEDE_EXPERIENCIA = /\b(contratos? de |periodo de |em )?experiencia\b|\b45 (e|\+) 45\b|\b(efetivar|efetivacao)\b/;
async function experiencia(t: string): Promise<R | null> {
  if (!PEDE_EXPERIENCIA.test(t) || /\bcomo (faco|fazer|funciona)\b/.test(t)) return null;
  const { getDb } = await import("./db");
  const { colaboradores } = await import("../drizzle/schema");
  const { eq } = await import("drizzle-orm");
  const { situacaoExperiencia, avisarExperiencia, decisaoExperiencia } = await import("../shared/experiencia");
  const db = await getDb();
  if (!db) return { texto: "Não consegui abrir o banco agora." };
  const hoje = hojeBahia();
  const rows = await db.select({ id: colaboradores.id, nome: colaboradores.nome, admissao: colaboradores.admissao, contratoExperiencia: colaboradores.contratoExperiencia, vinculo: colaboradores.vinculo })
    .from(colaboradores).where(eq(colaboradores.status, "ativo"));
  const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d).slice(0, 10) : null);
  const lista = rows.map((c) => ({ c, f: situacaoExperiencia({ admissao: iso(c.admissao), contratoExperiencia: c.contratoExperiencia, vinculo: c.vinculo }, hoje) }))
    .filter((x): x is { c: typeof x.c; f: NonNullable<typeof x.f> } => !!x.f).sort((a, b) => a.f.fim.localeCompare(b.f.fim));
  if (!lista.length) return { titulo: "Contrato de experiência", texto: "Ninguém está em contrato de experiência agora." };
  const vencendo = lista.filter((x) => avisarExperiencia(x.f));
  const quando = (n: number) => (n === 0 ? "hoje" : n === 1 ? "amanhã" : `em ${n} dias`);
  return {
    titulo: `Contrato de experiência — ${lista.length} pessoa(s)`,
    texto: (vencendo.length
      ? `${vencendo.length} vence(m) nos próximos 15 dias: ${vencendo.map((x) => `${nomeBonito(x.c.nome)} (${x.f.fase}, ${br(x.f.fim)}, ${quando(x.f.falta)} — ${decisaoExperiencia(x.f)})`).join("; ")}.`
      : "Nenhum contrato vence nos próximos 15 dias.")
      + (lista.some((x) => x.f.presumido) ? " (* contrato não informado no cadastro; considerei 45 + 45)" : ""),
    tabela: { colunas: ["Nome", "Fase", "Vence", "Falta"], linhas: lista.map((x) => [nomeBonito(x.c.nome), x.f.fase + (x.f.presumido ? " *" : ""), br(x.f.fim), quando(x.f.falta)]) },
  };
}

// ── Pendências ──
async function pendencias(t: string, ctx: unknown): Promise<R | null> {
  if (!/\bpendencias?\b|\bo que (esta|ta|tem) pendente\b|\bo que (falta|tenho que) (fazer|resolver)\b/.test(t)) return null;
  const { carregarPendencias } = await import("./pendencias");
  void ctx;
  const p = await carregarPendencias();
  const comItens = p.secoes.filter((s) => s.itens.length);
  if (!comItens.length) return { titulo: "Pendências", texto: "Nenhuma pendência agora. Tudo em dia! ✓" };
  return {
    titulo: `Pendências — ${comItens.reduce((a, s) => a + s.itens.length, 0)} no total`,
    texto: comItens.map((s) => `${s.titulo}: ${s.itens.length}`).join(" · ") + ". Detalhes na página Pendências.",
    tabela: { colunas: ["Área", "Quem / o quê", "Detalhe"], linhas: comItens.flatMap((s) => s.itens.slice(0, 8).map((i) => [s.titulo, nomeBonito(i.nome), (i.urgente ? "⚠ " : "") + i.detalhe])) },
  };
}

// ── Folha do Zorya (abonos/observações/faltas) ──
async function folhaZorya(t: string, ctx: unknown): Promise<R | null> {
  if (!/\bfolha do zorya\b|\babonos do zorya\b|\bobservacoes do zorya\b/.test(t)) return null;
  const api = await chamador(ctx);
  if (/\b(atualiz|sincroniz|puxa|puxar|busca|buscar|importa)\w*\b/.test(t)) {
    const hoje = hojeBahia();
    try {
      await api.zoryaFolha.sincronizar({ inicio: somarDias(hoje, -40), fim: hoje });
      return { titulo: "Folha do Zorya", texto: "Pronto, comecei a atualizar os últimos 40 dias (abonos, observações, atestados, faltas). Leva alguns minutos e roda por trás; pode continuar usando o sistema. Ela também se atualiza sozinha todo dia." };
    } catch (e) { return { texto: `Não consegui atualizar agora: ${(e as Error).message}` }; }
  }
  const s = await api.zoryaFolha.status();
  const quando = s.atualizadoEm ? new Date(s.atualizadoEm).toLocaleString("pt-BR", { timeZone: "America/Bahia", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "nunca";
  return { titulo: "Folha do Zorya", texto: `${s.pessoas} cadastros guardados · última atualização ${quando}${s.progresso?.rodando ? " · atualizando agora" : ""}. Atualiza sozinha todo dia; para forçar, diga "atualizar a folha do Zorya".` };
}

// ── Pontos a corrigir de uma pessoa ──
async function pontosACorrigir(t: string, cs: Colab[], ctx: unknown): Promise<R | null> {
  const periodo = /\b(mes|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|desde|20\d{2}|\d{1,2}\/\d{1,2} a)\b/.test(t);
  if (!/\bpontos? a corrigir\b|\bpontos? (incompletos?|esquecidos?)\b|\besqueceu de bater\b|\bdias? sem (nenhum )?ponto\b/.test(t)
    && !(periodo && /\bnao bateu (nenhum )?ponto\b|\bfalt\w* (de )?(bater|batida|ponto)\b|\bponto faltando\b|\bbatidas? faltando\b/.test(t))) return null;
  const p = pessoa(t, /\b(pontos?|a|corrigir|incompletos?|esquecidos?|esqueceu|bater|batidas?|dias?|sem|nenhum|nao|bateu|desde|comeco|inicio|sempre|mes|passado|anterior|este|ano|falt\w*|anda|mostra|mostre|quem|me|ver)\b/g, cs);
  if (p.erro) return p.erro;
  if (!p.c) return { titulo: "Pontos a corrigir", texto: "De quem? Ex.: \"pontos a corrigir do Davi em novembro\" ou \"pontos a corrigir do Marcos desde 2023\". Na tela: Zorya › Registros de Ponto › aba Pontos a corrigir." };
  const per = periodoCitado(t);
  const api = await chamador(ctx);
  let prep: Awaited<ReturnType<typeof api.pontosCorrigir.preparar>>;
  try { prep = await api.pontosCorrigir.preparar({ colaboradorId: p.c.id }); } catch (e) { return { texto: `Não consegui preparar: ${(e as Error).message}` }; }
  const inicio = per.inicio < prep.desde ? prep.desde : per.inicio;
  const fim = per.fim > prep.ate ? prep.ate : per.fim;
  if (fim < inicio) return { texto: `${nomeBonito(p.c.nome)} não tem dias para conferir nesse período.` };
  if (somarDias(inicio, 400) < fim) return { texto: "Esse período é grande demais para a conversa (mais de 1 ano). Peça por ano (ex.: \"em 2024\") ou use a aba Pontos a corrigir, que mostra tudo e gera PDF/Excel." };
  const emp = prep.empregador ? [prep.empregador.id] : prep.empregadores.map((e) => e.id);
  const dias: { data: string; horas: string[]; itens: { tipo: string; texto: string }[] }[] = [];
  const just: { data: string; motivo: string }[] = [];
  try {
    for (let a = inicio; a <= fim; a = somarDias(a, 61)) {
      const b = somarDias(a, 60) > fim ? fim : somarDias(a, 60);
      const r = await api.pontosCorrigir.trecho({ colaboradorId: p.c.id, inicio: a, fim: b, empregadores: emp, jornada: prep.jornada });
      dias.push(...(r.dias as typeof dias)); just.push(...(r.justificados as typeof just));
    }
  } catch (e) { return { texto: `Não consegui buscar os pontos: ${(e as Error).message}` }; }
  const semPonto = dias.filter((d) => d.itens.some((i) => i.tipo === "semPonto")).length;
  return {
    titulo: `Pontos a corrigir — ${nomeBonito(p.c.nome)} · ${per.rotulo}`,
    texto: dias.length ? `${dias.length} dia(s) para corrigir${semPonto ? ` (${semPonto} sem nenhuma batida)` : ""}${just.length ? ` · ${just.length} justificado(s) no Zorya` : ""}. Na aba Pontos a corrigir tem PDF e Excel.` : `Nenhum dia para corrigir${just.length ? ` (${just.length} justificado(s) no Zorya)` : ""}. ✓`,
    tabela: dias.length ? { colunas: ["Dia", "Batidas", "O que falta"], linhas: dias.sort((x, y) => x.data.localeCompare(y.data)).slice(0, 120).map((d) => [br(d.data), d.horas.join(" · ") || "nenhuma", d.itens.map((i) => i.texto).join("; ")]) } : undefined,
  };
}

// ── Jornada: consultar e alterar ──
async function jornadaCmd(t: string, cs: Colab[], ctx: unknown): Promise<R | null> {
  if (!/\bjornadas?\b|\bhorario de trabalho\b|\bcarga horaria\b|\bescala\b/.test(t) || /\bfolha de ponto\b/.test(t)) return null;
  const alterar = /\b(alter|mud|troc|coloc|defin|ajust|atualiz|pass)\w*\b/.test(t);
  const horas = Array.from(t.matchAll(/\b(\d{1,2})(?:[:h](\d{2}))?\s*h?\b/g)).filter((m) => !/\//.test(m[0])).map((m) => `${m[1].padStart(2, "0")}:${(m[2] ?? "00").padStart(2, "0")}`).filter((h) => Number(h.slice(0, 2)) < 24);
  const p = pessoa(t, /\b(jornadas?|horario|trabalho|carga|horaria|escala|alter\w*|mud\w*|troc\w*|coloc\w*|defin\w*|ajust\w*|atualiz\w*|pass\w*|para|pra|das?|as|ate|intervalo|almoco|de|h|hora|horas|minutos?|min|\d+)\b/g, cs);
  if (p.erro) return p.erro;
  if (!p.c) return null;
  const { jornadasDosAtivos } = await import("./jornada");
  const { mapa, info } = await jornadasDosAtivos();
  const j = mapa.get(p.c.id) ?? null;
  const a = info.get(p.c.id);
  const txtJ = j ? `${j.entrada} às ${j.saida}${j.intervalo ? `, intervalo de ${hm(j.intervalo)}` : ", sem intervalo"}` : "sem jornada cadastrada";
  if (!alterar) {
    return { titulo: `Jornada — ${nomeBonito(p.c.nome)}`, texto: `${txtJ}${a?.jornadaEntrada ? "" : j ? " (estimada pelos pontos; não está no cadastro)" : ""}.`, sugestoes: [`Atrasos do ${nomeBonito(p.c.nome).split(" ")[0]} este mês`, `Pontos a corrigir do ${nomeBonito(p.c.nome).split(" ")[0]} este mês`] };
  }
  if (horas.length < 2) return { texto: `Para qual horário? Ex.: "alterar a jornada do ${nomeBonito(p.c.nome).split(" ")[0]} para 08:00 às 17:00 com intervalo de 1h". Hoje: ${txtJ}.` };
  const [entrada, saida] = horas;
  const iv = /\bintervalo (?:de )?(\d{1,2})(?:[:h](\d{2}))?\s*(h|hora|horas|min|minutos)?\b/.exec(t);
  const intervalo = iv ? (iv[3]?.startsWith("min") ? `00:${iv[1].padStart(2, "0")}` : `${iv[1].padStart(2, "0")}:${(iv[2] ?? "00").padStart(2, "0")}`) : /\bsem intervalo\b/.test(t) ? null : "01:00";
  return {
    titulo: `Alterar jornada de ${nomeBonito(p.c.nome)}`, texto: `Hoje: ${txtJ}. Fica no Histórico (com desfazer). Nada foi gravado ainda.`,
    acao: { tipo: "jornada", titulo: "Nova jornada", colunas: ["Colaborador", "Era", "Passa a ser"],
      itens: [{ id: p.c.id, nome: nomeBonito(p.c.nome), cols: [nomeBonito(p.c.nome), txtJ, `${entrada} às ${saida}${intervalo ? `, intervalo ${intervalo}` : ", sem intervalo"}`], dados: { entrada, saida, intervalo } }] },
  };
}

// ── Atrasos / pontualidade no período ──
async function atrasos(t: string, cs: Colab[], ctx: unknown): Promise<R | null> {
  if (!/\batras(os?|ou|aram|ados?|adas?)\b|\bpontualidade\b|\bchegou tarde\b|\bsaiu (mais )?cedo\b|\bsaidas? antes\b/.test(t)) return null;
  // "quem chegou atrasado hoje/ontem/dd/mm" é do dia (ao vivo)
  if (/\bquem\b/.test(t) && !/\bmes\b|\bmais\b|\branking\b|\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/.test(t)) return null;
  const per = periodoCitado(t);
  const p = pessoa(t, /\b(atras\w*|pontualidade|chegou|tarde|saiu|mais|cedo|saidas?|antes|quem|ranking|mes|passado|anterior|este|ano|de|do|da|em|no)\b/g, cs);
  if (p.erro) return p.erro;
  const api = await chamador(ctx);
  const hoje = hojeBahia();
  const fim = per.fim >= hoje ? somarDias(hoje, -1) : per.fim;
  if (fim < per.inicio) return { texto: "O mês ainda não tem dias fechados. Para hoje, pergunte \"quem chegou atrasado hoje\"." };
  const r = await api.jornada.listar({ inicio: per.inicio, fim });
  if (p.c) {
    const l = r.linhas.find((x) => x.id === p.c!.id);
    if (!l) return { texto: `${nomeBonito(p.c.nome)} não está entre os colaboradores que batem ponto.` };
    return {
      titulo: `Pontualidade — ${nomeBonito(p.c.nome)} · ${per.rotulo}`,
      texto: l.jornada ? `Jornada ${l.jornada.entrada} às ${l.jornada.saida} · tolerância ${r.tolerancia} min. Dia a dia em Zorya › Registros de Ponto › Jornadas e pontualidade.` : "Sem jornada definida: não dá para medir atraso.",
      linhas: [
        { rotulo: "Dias com ponto", valor: String(l.dias) }, { rotulo: "Atrasos", valor: `${l.atrasos} (total ${hm(l.minAtraso)})` },
        { rotulo: "Saídas antes", valor: `${l.saidasAntes} (total ${hm(l.minSaidaAntes)})` }, { rotulo: "Saídas depois", valor: `${l.saidasDepois} (total ${hm(l.minSaidaDepois)})` },
        { rotulo: "Dias incompletos", valor: String(l.incompletos) }, { rotulo: "Intervalo longo", valor: String(l.intervaloLongo) },
      ],
    };
  }
  const top = r.linhas.filter((x) => x.atrasos > 0).sort((a, b) => b.atrasos - a.atrasos || b.minAtraso - a.minAtraso).slice(0, 25);
  return {
    titulo: `Atrasos — ${per.rotulo}`, texto: top.length ? `${r.linhas.filter((x) => x.atrasos > 0).length} pessoa(s) com atraso (tolerância ${r.tolerancia} min). Os 25 que mais atrasaram:` : "Ninguém atrasou no período. ✓",
    tabela: top.length ? { colunas: ["Colaborador", "Empresa", "Atrasos", "Total", "Jornada"], linhas: top.map((x) => [nomeBonito(x.nome), x.empresa ?? "—", String(x.atrasos), hm(x.minAtraso), x.jornada ? `${x.jornada.entrada}–${x.jornada.saida}` : "—"]) } : undefined,
  };
}

// ── Ponto ao vivo (aba Hoje) ──
const SITUACAO: Record<string, string> = { trabalhando: "Trabalhando", intervalo: "Em intervalo", saiu: "Já saiu", nao_bateu: "Ainda não bateu", ausente: "Férias/atestado/folga", nao_bate_ponto: "Não bate ponto", entra_depois: "Entra mais tarde" };
async function aoVivo(t: string, ctx: unknown): Promise<R | null> {
  const qual =
    /\b(chegou|chegaram|esta|estao|entrou|entraram)? ?atrasad\w*\b/.test(t) ? "atrasado"
    : /\b(ainda )?nao bat(eu|eram)( o)? ponto\b|\bfaltou bater\b|\bquem faltou\b/.test(t) ? "nao_bateu"
    : /\b(quem esta|quem ta|quantos estao) trabalhando\b|\btrabalhando agora\b/.test(t) ? "trabalhando"
    : /\b(em|no) (intervalo|almoco)\b/.test(t) ? "intervalo"
    : /\bquem (ja )?saiu\b|\bja sairam\b/.test(t) ? "saiu"
    : /\bbatidas? faltando\b|\bponto incompleto\b|\besqueceu de bater\b/.test(t) ? "faltando"
    : /\b(resumo|situacao|como esta|como ta|panorama) do ponto\b|\bponto ao vivo\b/.test(t) ? "resumo"
    : null;
  if (!qual) return null;
  const dia = diaCitado(t);
  const api = await chamador(ctx);
  let h: Awaited<ReturnType<typeof api.zoryaHoje.hoje>>;
  try { h = await api.zoryaHoje.hoje({ dia }); } catch (e) { return { texto: `Não consegui buscar o ponto agora: ${(e as Error).message}` }; }
  const quando = dia === hojeBahia() ? "hoje" : `em ${br(dia)}`;
  const ps = h.pessoas.filter((p) => p.noRH);
  const linha = (p: (typeof ps)[number], extra: string) => [nomeBonito(p.nome), p.empresa ?? "—", p.batidas.filter((b) => b.status).map((b) => b.hora).join(" · ") || "—", extra];
  if (qual === "resumo") {
    const cont = new Map<string, number>();
    for (const p of ps) cont.set(p.situacao, (cont.get(p.situacao) ?? 0) + 1);
    const atr = ps.filter((p) => p.avaliacao?.entrada?.status === "atrasado").length;
    return { titulo: `Ponto ${quando}`, texto: `Atrasados: ${atr}.`, linhas: Array.from(cont.entries()).map(([k, v]) => ({ rotulo: SITUACAO[k] ?? k, valor: String(v) })) };
  }
  let sel: typeof ps; let extra: (p: (typeof ps)[number]) => string; let titulo: string;
  if (qual === "atrasado") { sel = ps.filter((p) => p.avaliacao?.entrada?.status === "atrasado"); extra = (p) => `${p.avaliacao!.entrada!.min} min (jornada ${p.jornada?.entrada ?? "—"})`; titulo = `Chegaram atrasados ${quando}`; }
  else if (qual === "faltando") { sel = ps.filter((p) => (p.avaliacao?.faltas?.length ?? 0) > 0); extra = (p) => p.avaliacao!.faltas.join(", "); titulo = `Batida faltando ${quando}`; }
  else { sel = ps.filter((p) => p.situacao === qual); extra = () => SITUACAO[qual]; titulo = `${SITUACAO[qual]} — ${quando}`; }
  return {
    titulo, texto: sel.length ? `${sel.length} pessoa(s).` : "Ninguém. ✓",
    tabela: sel.length ? { colunas: ["Colaborador", "Empresa", "Batidas", qual === "atrasado" ? "Atraso" : qual === "faltando" ? "Falta" : "Situação"], linhas: sel.map((p) => linha(p, extra(p))) } : undefined,
    sugestoes: ["Resumo do ponto de hoje", "Quem ainda não bateu ponto?", "Quem chegou atrasado hoje?"],
  };
}

/** Executa a alteração de jornada pedida à Júlia (mesma rotina da tela, com histórico). */
export async function executarJornada(itens: { id: number; dados: Record<string, string | number | null> }[], ctx: unknown) {
  const api = await chamador(ctx);
  let ok = 0; const erros: string[] = [];
  for (const it of itens) {
    try {
      await api.jornada.salvar({ ids: [it.id], entrada: String(it.dados.entrada), saida: String(it.dados.saida), intervalo: it.dados.intervalo ? String(it.dados.intervalo) : null });
      ok++;
    } catch (e) { erros.push(`${it.id}: ${(e as Error).message.slice(0, 80)}`); }
  }
  return { ok, erros };
}
