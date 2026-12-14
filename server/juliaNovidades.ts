// Júlia — novidades de dezembro/2026:
//  • Folgas a tirar (Relação de Folgas): criar lista, incluir pessoas, "já tirou", tirar da lista e consultar.
//  • Folha de ponto (igual ao Ajustes da folha do Zorya): totais e dias do colaborador no mês.
// Toda alteração passa por prévia + Confirmar (como os outros comandos).
import { acharPorNome, type Colab, mesNaPergunta, nomeBonito, palavrasDoNome, type RespostaJulia } from "./julia";
import { hojeBahia, somarDias } from "./juliaDia";

type Acao = NonNullable<RespostaJulia["acao"]>;
type R = RespostaJulia & { acao?: Acao };

/** Normaliza sem perder vírgula e dois-pontos (separam os nomes). */
const norm = (s: string) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9/,:" ]/g, " ").replace(/\s+/g, " ").trim();
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const VERBO_INCLUIR = /\b(registr|lanc|coloc|inclu|adicion|cri|bot|ponh|insir|inser|cadastr|acrescent|anot|mont)\w*\b/;
const VERBO_REMOVER = /\b(tirar|tira|tire|remov\w*|exclu\w*|retir\w*|apag\w*)\b/;
const JA_TIROU = /\bja tir(ou|aram|ei)\b|\btirou (a |sua )?folga\b|\btiraram (a |as )?folgas?\b|\b(ja )?folg(ou|aram)\b|\b(dar|da|de|deu|dando) baixa\b/;
const DOMINIO = /\bfolgas? a tirar\b|\blistas? de folgas?\b|\b(precisa\w*|falta\w*|tem que|tera que|devem?|deve) tirar (a |as |uma )?folgas?\b|\bainda nao tir\w*\b/;
// Palavras do próprio comando (não são nome de pessoa nem de lista)
const PALAVRAS_CMD = /\b(meia folga|meio periodo|meio turno|manha|tarde|inteiras?|meias?)\b|\b(registr|lanc|coloc|inclu|adicion|cri|bot|ponh|insir|inser|cadastr|acrescent|anot|mont|tirar|tira|tire|remov|exclu|retir|apag|julia|por favor|pf|favor|marc|confirm)\w*\b|\b(folgas? a tirar|listas? de folgas?|lista|folgas?|ja|tirou|tiraram|precisa\w*|falta\w*|tem que|devem?|deve|na|no|nas|nos|da|do|das|dos|de|a|o|as|os|em|para|pra|com|que|quem|e|uma|um|colaborador\w*|pessoas?|seguintes?|abaixo|dia|hoje|ontem|nova|novo)\b/g;

function dataDoTexto(t: string): string {
  const hoje = hojeBahia();
  if (/\bontem\b/.test(t)) return somarDias(hoje, -1);
  const m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/.exec(t);
  return m ? `${m[3] ?? hoje.slice(0, 4)}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : hoje;
}

/** Meia folga no pedido: período (manhã/tarde) e horário ("das 13h às 18h", "13:00 às 18:00"). */
export function meiaDoTexto(t: string, forcar = false): { periodo: "manha" | "tarde"; inicio: string; fim: string } | null {
  if (!forcar && !/\bmeia folga\b|\bmeio periodo\b|\bmeio turno\b/.test(t)) return null;
  const periodo: "manha" | "tarde" = /\b(de |pela |na |a )?manha\b/.test(t) && !/\b(trabalh\w* (de |pela |na )manha|veio (de |pela )manha)\b/.test(t) ? "manha" : "tarde";
  const hh = (h: string, m?: string) => `${h.padStart(2, "0")}:${(m ?? "00").padStart(2, "0")}`;
  const m = /\b(?:das?\s+)?(\d{1,2})(?:[:h](\d{2}))?\s*h?\s*(?:as|a|ate)\s+(\d{1,2})(?:[:h](\d{2}))?\s*h?\b/.exec(t.replace(/\d{1,2}\/\d{1,2}(\/\d{4})?/g, " "));
  const padrao = periodo === "manha" ? ["08:00", "12:00"] : ["13:00", "18:00"];
  return { periodo, inicio: m ? hh(m[1], m[2]) : padrao[0], fim: m ? hh(m[3], m[4]) : padrao[1] };
}
const textoMeiaCurto = (m: { periodo: string; inicio: string; fim: string }) => `meia folga (${m.periodo === "manha" ? "manhã" : "tarde"} ${m.inicio}–${m.fim})`;

/** Acha várias pessoas citadas, separadas por vírgula ou "e". */
export function acharVarias(trecho: string, cs: Colab[]): { achados: Colab[]; naoAchei: string[]; duvida: string[] } {
  const ativos = cs.filter((c) => c.status === "ativo");
  const partes = trecho.replace(/\d{1,2}\/\d{1,2}(\/\d{4})?/g, " ").split(/,|;|\n|\s+e\s+/).map((p) => p.trim()).filter(Boolean);
  const achados: Colab[] = []; const naoAchei: string[] = []; const duvida: string[] = [];
  for (const parte of partes) {
    const pal = palavrasDoNome(parte.replace(PALAVRAS_CMD, " "));
    if (!pal.length) continue;
    const a = acharPorNome(pal, ativos);
    if (!a.length) naoAchei.push(pal.join(" "));
    else if (a.length > 1) duvida.push(`${pal.join(" ")} (${a.slice(0, 4).map((c) => nomeBonito(c.nome)).join(", ")})`);
    else if (!achados.some((c) => c.id === a[0].id)) achados.push(a[0]);
  }
  return { achados, naoAchei, duvida };
}

/** Nome da lista num pedido de criação: entre aspas, ou o que vem depois de "lista/folgas a tirar" até os nomes. */
export function nomeDaNovaLista(t: string): string | null {
  const aspas = /"([^"]{2,100})"/.exec(t);
  if (aspas) return aspas[1].trim();
  const m = /\b(?:folgas? a tirar|listas? de folgas?(?: a tirar)?|lista)\s+(?:d[oae]s?\s+|chamada\s+|com (?:o )?nome (?:de )?)?([a-z0-9 ]+?)\s*(?::|,|\bcom\b|\bpara\b|\bpra\b|\bos? colaborador\w*|\bas? colaborador\w*|\bpessoas\b|$)/.exec(t);
  const nome = m?.[1]?.replace(/\b(nova|novo|uma|um)\b/g, " ").replace(/\s+/g, " ").trim();
  return nome && nome.length >= 2 ? nome : null;
}
const titulo = (s: string) => s.replace(/(^|\s)\S/g, (l) => l.toUpperCase());

export async function tentarNovidades(pergunta: string, cs: Colab[]): Promise<R | null> {
  const t = norm(pergunta);
  return feriasAtrasadas(t, cs) ?? (await folgasATirar(t, cs)) ?? (await folhaDePonto(t, cs));
}

// ── Férias atrasadas / vencidas / perto da data limite (mesmo critério do Dashboard: data limite da CLT) ──
export function feriasAtrasadas(t: string, cs: Colab[], hoje = hojeBahia()): R | null {
  if (!/\bferias\b/.test(t) || !/\b(atrasad\w*|vencid\w*|vencend\w*|urgent\w*|estourad\w*|passou|passaram|limite|critic\w*)\b/.test(t)) return null;
  if (/\b(relatorio|excel|planilha)\b/.test(t)) return null;
  const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : null);
  const ate = somarDias(hoje, 60);
  const l = cs.filter((c) => c.status === "ativo" && (c.saldo ?? 0) > 0 && iso(c.dataLimite) && iso(c.dataLimite)! <= ate)
    .map((c) => ({ c, lim: iso(c.dataLimite)! })).sort((a, b) => a.lim.localeCompare(b.lim));
  const passou = l.filter((x) => x.lim < hoje);
  return {
    titulo: "Férias atrasadas ou perto da data limite",
    texto: l.length ? `${passou.length} já passaram da data limite e ${l.length - passou.length} vencem nos próximos 60 dias (com saldo para tirar).` : "Ninguém com férias atrasadas nem vencendo nos próximos 60 dias. ✓",
    tabela: l.length ? { colunas: ["Colaborador", "Empresa", "Saldo", "Data limite", "Situação"], linhas: l.map(({ c, lim }) => [nomeBonito(c.nome), c.empresa ?? "—", `${c.saldo} dia(s)`, br(lim), lim < hoje ? "⚠ passou da data limite" : "vence em breve"]) } : undefined,
  };
}

// ── Folgas a tirar ──
async function folgasATirar(t: string, cs: Colab[]): Promise<R | null> {
  if (!/\bfolg\w*\b|\blistas?\b|\btir(ou|aram)\b|\bbaixa\b/.test(t)) return null;
  const { lerTodas } = await import("./folgasListas");
  const listas = await lerTodas().catch(() => []);
  const citada = [...listas].sort((a, b) => b.nome.length - a.nome.length).find((l) => new RegExp(`\\b${escapar(norm(l.nome))}\\b`).test(t));
  const doDominio = DOMINIO.test(t) || (!!citada && /\bfolg\w*\b|\blista\b|\btir(ou|aram)\b|\bbaixa\b/.test(t));
  if (!doDominio) return null;
  // "registrar folga Novembro Azul do Fulano dia 31/12" é folga comum (aba Folgas registradas), não a lista
  if (!DOMINIO.test(t) && !/\blista\b/.test(t) && !JA_TIROU.test(t) && /\b\d{1,2}\/\d{1,2}\b/.test(t)) return null;
  const porId = new Map(cs.map((c) => [c.id, c]));
  const ativo = (id: number) => porId.get(id)?.status === "ativo";
  const pendentesDe = (l: typeof listas[number]) => l.pessoas.filter((p) => p.status === "pendente" && ativo(p.colaboradorId));
  const semLista = t.replace(citada ? new RegExp(`\\b${escapar(norm(citada.nome))}\\b`, "g") : /$^/, " ");

  // "Fulano já tirou (a folga do Novembro Azul) dia 28/11"
  if (JA_TIROU.test(t) && !/\bquem\b/.test(t)) {
    const { achados, naoAchei, duvida } = acharVarias(semLista, cs);
    if (!achados.length) return { texto: naoAchei.length ? `Não encontrei colaborador ativo com "${naoAchei.join('", "')}".` : "Quem já tirou? Ex.: \"o Gledson já tirou a folga do Novembro Azul dia 28/11\"." };
    const data = dataDoTexto(t);
    const meiaPedida = meiaDoTexto(t);
    const itens: Acao["itens"] = []; const fora: string[] = [];
    for (const c of achados) {
      const candidatas = (citada ? [citada] : listas).filter((l) => pendentesDe(l).some((p) => p.colaboradorId === c.id));
      if (candidatas.length !== 1) { fora.push(candidatas.length ? `${nomeBonito(c.nome)}: está em mais de uma lista (${candidatas.map((l) => l.nome).join(", ")}) — diga qual` : `${nomeBonito(c.nome)}: não está pendente em ${citada ? `"${citada.nome}"` : "nenhuma lista"}`); continue; }
      const l = candidatas[0];
      const era = l.pessoas.find((p) => p.colaboradorId === c.id);
      const meia = meiaPedida ?? (era?.meia ? meiaDoTexto(t, true) : null);
      itens.push({ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), l.nome, br(data), meia ? textoMeiaCurto(meia) : "folga inteira"],
        dados: { lista: l.id, nomeLista: l.nome, data, registrar: 1, ...(meia ? { meia: 1, periodo: meia.periodo, horaInicio: meia.inicio, horaFim: meia.fim } : {}) } });
    }
    fora.push(...naoAchei.map((n) => `${n}: não encontrei`), ...duvida.map((d) => `${d}: mais de uma pessoa, use o nome completo`));
    if (!itens.length) return { texto: fora.join(" · ") };
    return {
      titulo: "Folgas a tirar — já tirou", texto: `Ao confirmar, ${itens.length === 1 ? "a pessoa sai" : "as pessoas saem"} da lista e a folga entra também em Folgas registradas. Nada foi gravado ainda.`,
      acao: { tipo: "folgaListaTirou", titulo: "Marcar como já tirou", colunas: ["Colaborador", "Lista", "Dia da folga", "Folga"], itens, foraDoAlcance: fora.length ? fora : undefined },
    };
  }

  // "tirar o Fulano da lista Novembro Azul" (entrou por engano)
  if (VERBO_REMOVER.test(t) && /\b(da|na|das) (lista|folgas? a tirar)\b/.test(t)) {
    if (!citada) return { texto: `De qual lista? ${listas.length ? `Listas: ${listas.map((l) => l.nome).join(", ")}.` : "Ainda não há listas."}` };
    const { achados, naoAchei } = acharVarias(semLista, cs);
    const itens = achados.filter((c) => pendentesDe(citada).some((p) => p.colaboradorId === c.id))
      .map((c) => ({ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), citada.nome], dados: { lista: citada.id } }));
    const fora = [...achados.filter((c) => !itens.some((i) => i.id === c.id)).map((c) => `${nomeBonito(c.nome)}: não está pendente nessa lista`), ...naoAchei.map((n) => `${n}: não encontrei`)];
    if (!itens.length) return { texto: fora.length ? fora.join(" · ") : "Quem eu tiro da lista? Ex.: \"tirar o Davi da lista Novembro Azul\"." };
    return {
      titulo: `Tirar da lista ${citada.nome}`, texto: "Para quem entrou por engano (não conta como folga tirada). Nada foi gravado ainda.",
      acao: { tipo: "folgaListaRemover", titulo: "Tirar da lista", colunas: ["Colaborador", "Lista"], itens, foraDoAlcance: fora.length ? fora : undefined },
    };
  }

  // "registra nas folgas a tirar do Novembro Azul: Gledson, Ramon e Davi" / "cria a lista Outubro Rosa com a Daniela e a Nadja"
  if (VERBO_INCLUIR.test(t)) {
    const nome = citada?.nome ?? (nomeDaNovaLista(t) ? titulo(nomeDaNovaLista(t)!) : null);
    if (!nome) return { texto: "Qual o nome da lista? Ex.: \"registrar nas folgas a tirar do Novembro Azul: Gledson, Ramon e Davi\"." };
    const resto = citada ? semLista : t.replace(new RegExp(`\\b${escapar(norm(nome))}\\b`), " ");
    const { achados, naoAchei, duvida } = acharVarias(resto.includes(":") ? resto.slice(resto.indexOf(":") + 1) : resto, cs);
    const jaPendentes = new Set(citada ? pendentesDe(citada).map((p) => p.colaboradorId) : []);
    const novos = achados.filter((c) => !jaPendentes.has(c.id));
    const fora = [
      ...achados.filter((c) => jaPendentes.has(c.id)).map((c) => `${nomeBonito(c.nome)}: já está na lista`),
      ...naoAchei.map((n) => `${n}: não encontrei colaborador ativo`),
      ...duvida.map((d) => `${d}: mais de uma pessoa, use o nome completo`),
    ];
    const meiaTodos = /\bmeia folga\b|\bmeias folgas\b/.test(t);
    if (!novos.length) return { texto: fora.length ? fora.join(" · ") : `Quem eu coloco na lista ${nome}? Ex.: "registrar nas folgas a tirar do ${nome}: Gledson, Ramon e Davi".` };
    return {
      titulo: citada ? `Incluir na lista ${nome}` : `Criar a lista ${nome}`,
      texto: `${citada ? `A lista "${nome}" já existe; vou incluir` : `Vou criar a lista "${nome}" em Relação de Folgas › Folgas a tirar com`} ${novos.length} pessoa(s). Nada foi gravado ainda.`,
      acao: {
        tipo: "folgaListaIncluir", titulo: citada ? "Incluir na lista" : "Nova lista de folgas", colunas: ["Colaborador", "Empresa", "Setor", "Lista", "Folga"],
        itens: novos.map((c) => ({ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), c.empresa ?? "—", c.setor ?? "—", nome, meiaTodos ? "Meia folga" : "Folga inteira"], dados: { nomeLista: nome, meia: meiaTodos ? 1 : 0 } })),
        foraDoAlcance: fora.length ? fora : undefined,
      },
    };
  }

  // Consulta: "quem falta tirar folga do Novembro Azul?", "folgas a tirar"
  const abertas = (citada ? [citada] : listas).map((l) => ({ l, pend: pendentesDe(l), tiraram: l.pessoas.filter((p) => p.status === "tirou").length })).filter((x) => citada || x.pend.length);
  if (!abertas.length) return { titulo: "Folgas a tirar", texto: citada ? `Ninguém falta tirar folga da lista "${citada.nome}".` : "Não há ninguém pendente nas listas de folgas a tirar.", sugestoes: ["Como registrar folgas a tirar?"] };
  const linhas = abertas.flatMap(({ l, pend }) => pend.map((p) => { const c = porId.get(p.colaboradorId); return [l.nome, nomeBonito(c?.nome ?? "—"), p.meia ? "Meia folga" : "Folga inteira", c?.empresa ?? "—", c?.setor ?? "—", l.prazo ? br(l.prazo) : "—"]; }));
  return {
    titulo: citada ? `Folgas a tirar — ${citada.nome}` : "Folgas a tirar",
    texto: abertas.map(({ l, pend, tiraram }) => `${l.nome}: faltam ${pend.length} (${pend.filter((p) => !p.meia).length} inteira(s), ${pend.filter((p) => p.meia).length} meia(s)) · já tiraram ${tiraram}`).join(" · "),
    tabela: linhas.length ? { colunas: ["Lista", "Colaborador", "Folga", "Empresa", "Setor", "Tirar até"], linhas } : undefined,
    sugestoes: abertas[0]?.pend[0] ? [`${nomeBonito(porId.get(abertas[0].pend[0].colaboradorId)?.nome ?? "").split(" ")[0]} já tirou a folga do ${abertas[0].l.nome} hoje`] : undefined,
  };
}

// ── Folha de ponto (Zorya) ──
async function folhaDePonto(t: string, cs: Colab[]): Promise<R | null> {
  if (!/\bfolha de ponto\b|\bespelho( de ponto)?\b|\bbanco de horas\b|\bhoras? extras?\b|\bsaldo de horas\b|\bhoras trabalhadas\b/.test(t)) return null;
  // Riscos (hora extra acima de 2h, banco de horas alto…) são do Vigia da jornada
  const { PEDE_VIGIA } = await import("./juliaPontoMais");
  if (PEDE_VIGIA.test(t)) return null;
  const pal = palavrasDoNome(t.replace(/\b(folha|ponto|espelho|banco|horas?|extras?|saldo|trabalhadas|mes|passado|anterior|zorya)\b/g, " "));
  const a = pal.length ? acharPorNome(pal, cs) : [];
  if (!a.length) return { titulo: "Folha de ponto", texto: "De quem? Ex.: \"folha de ponto do Ramon de novembro\". Na tela: Zorya › Registros de Ponto › aba Folha de ponto." };
  if (a.length > 1) return { texto: `Encontrei ${a.length} pessoas. Qual delas?`, sugestoes: a.slice(0, 6).map((c) => `Folha de ponto do ${nomeBonito(c.nome)}`) };
  const c = a[0];
  const hoje = hojeBahia();
  let ano = Number(hoje.slice(0, 4)), mes = mesNaPergunta(t) ?? Number(hoje.slice(5, 7));
  if (/\bmes (passado|anterior)\b/.test(t)) { mes = mes === 1 ? 12 : Number(hoje.slice(5, 7)) - 1; if (mes === 12) ano--; }
  else if (mes > Number(hoje.slice(5, 7))) ano--;
  const ini = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  const { verEspelho } = await import("./zoryaEspelho");
  let f: Awaited<ReturnType<typeof verEspelho>>;
  try { f = await verEspelho({ colaboradorId: c.id, inicio: ini, fim }); } catch (e) { return { texto: `Não consegui buscar a folha no Zorya agora (${(e as Error).message}).` }; }
  if (!f.achou || !f.totais) return { texto: `Não achei ${nomeBonito(c.nome)} no Zorya.` };
  const hm = (m: number | null) => (m == null ? "—" : `${m < 0 ? "-" : ""}${String(Math.floor(Math.abs(m) / 60)).padStart(2, "0")}:${String(Math.abs(m) % 60).padStart(2, "0")}`);
  const tt = f.totais;
  const semPonto = f.dias.filter((d) => !d.batidas.length && d.jornada && !/FOLGA|DESCANSO|DSR|F[ÉE]RIAS|FERIADO|AFAST|LICEN/i.test(d.jornada) && !d.abono && !d.atestado);
  const impares = f.dias.filter((d) => d.batidas.length % 2 === 1);
  const linhas = [
    { rotulo: "Saldo do mês", valor: hm(tt.saldoPeriodo) }, { rotulo: "Horas trabalhadas", valor: hm(tt.cargaCumprida) },
    { rotulo: "Horas extras", valor: `HE1 ${hm(tt.he1)} · HE2 ${hm(tt.he2)} · HE3 ${hm(tt.he3)}` }, { rotulo: "Horas noturnas", valor: hm(tt.noturnas) },
    { rotulo: "Faltas", valor: `${tt.faltas ?? "—"} (justificadas: ${tt.faltasJustificadas ?? "—"})` }, { rotulo: "Dias trabalhados", valor: String(tt.diasTrabalhados ?? "—") },
  ];
  if (tt.usaBanco) linhas.push({ rotulo: "Banco de horas", valor: `${(tt.saldoAtual ?? "—").trim()} (antes do mês: ${(tt.saldoAnterior ?? "—").trim()})` });
  const atencao = [...semPonto.map((d) => [br(d.data), "Sem nenhuma batida", d.jornada]), ...impares.map((d) => [br(d.data), `Batidas ímpares (${d.batidas.map((b) => b.hora).join(" · ")})`, d.jornada])].sort((x, y) => x[0].split("/").reverse().join("").localeCompare(y[0].split("/").reverse().join("")));
  return {
    titulo: `Folha de ponto — ${nomeBonito(c.nome)} · ${br(ini).slice(3)}`,
    texto: "Números do Zorya (mesmos da tela Ajustes da folha). O dia a dia completo fica em Zorya › Registros de Ponto › aba Folha de ponto.",
    linhas,
    tabela: atencao.length ? { colunas: ["Dia", "Atenção", "Jornada"], linhas: atencao } : undefined,
  };
}

// ── Executar (depois do Confirmar) ──
export const TIPOS_NOVIDADES = ["folgaListaIncluir", "folgaListaTirou", "folgaListaRemover"] as const;
/** Grava; para incluir, junta todos os itens numa chamada só (uma lista). */
export async function executarNovidades(tipo: string, itens: { id: number; dados: Record<string, string | number | null> }[], ctx: unknown): Promise<{ ok: number; erros: string[] }> {
  const por = (ctx as { systemUser?: { nome?: string } })?.systemUser?.nome ?? null;
  const F = await import("./folgasListas");
  if (tipo === "folgaListaIncluir") {
    const nome = String(itens[0]?.dados.nomeLista ?? "").trim();
    if (!nome) return { ok: 0, erros: ["nome da lista vazio"] };
    await F.incluirNaLista(nome, itens.map((i) => i.id), por, itens.filter((i) => Number(i.dados.meia) === 1).map((i) => i.id));
    return { ok: itens.length, erros: [] };
  }
  let ok = 0; const erros: string[] = [];
  for (const it of itens) {
    try {
      if (tipo === "folgaListaTirou") await F.marcarTirou(String(it.dados.lista), it.id, String(it.dados.data), Number(it.dados.registrar) === 1, por,
        Number(it.dados.meia) === 1 ? { periodo: it.dados.periodo === "manha" ? "manha" : "tarde", inicio: it.dados.horaInicio ? String(it.dados.horaInicio) : null, fim: it.dados.horaFim ? String(it.dados.horaFim) : null } : null);
      else if (tipo === "folgaListaRemover") await F.removerDaLista(String(it.dados.lista), it.id, por);
      else throw new Error("tipo desconhecido");
      ok++;
    } catch (e) { erros.push(`${it.id}: ${(e as Error).message.slice(0, 80)}`); }
  }
  return { ok, erros };
}
