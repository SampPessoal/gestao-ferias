// Júlia — consultas das telas Planilha VR/VT, Custos, Folha do Mês e Calendário (só leitura).
// Usa as mesmas rotinas das telas, então os números batem com o que aparece lá.
import { acharPorNome, type Colab, mesNaPergunta, nomeBonito, palavrasDoNome, type RespostaJulia } from "./julia";
import { hojeBahia, somarDias } from "./juliaDia";

type R = RespostaJulia;
const norm = (s: string) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9/ ]/g, " ").replace(/\s+/g, " ").trim();
const reais = (n: number | null | undefined) => (n == null || !isFinite(n) ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const EMPRESAS = ["FREIRE", "JOANES", "SOLAR", "SUDOESTE"];
const num = (v: unknown) => { const n = Number(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };

/** Mês/ano citado: "dezembro", "mês passado", "próximo mês"; padrão: mês atual. Ano explícito vale. */
export function mesCitado(t: string, hoje = hojeBahia(), olhaParaFrente = false): { ano: number; mes: number; rotulo: string } {
  let a = Number(hoje.slice(0, 4)), m = Number(hoje.slice(5, 7));
  if (/\bmes (passado|anterior)\b/.test(t)) { m--; if (!m) { m = 12; a--; } }
  else if (/\bproximo mes\b|\bmes que vem\b/.test(t)) { m++; if (m > 12) { m = 1; a++; } }
  else {
    const mm = mesNaPergunta(t);
    // Planilha VR/VT é feita no mês anterior: em dezembro, "janeiro" é o janeiro que vem
    if (mm) { if (olhaParaFrente && mm < m - 6) a++; m = mm; }
  }
  const ano = /\b(20\d{2})\b/.exec(t);
  if (ano) a = Number(ano[1]);
  return { ano: a, mes: m, rotulo: `${MESES[m - 1]}/${a}` };
}
const empresaCitada = (t: string) => EMPRESAS.find((e) => new RegExp(`\\b${e.toLowerCase()}\\b`).test(t)) ?? null;
const naoEhConsulta = (t: string) => /\b(relatorio|excel|planilha em excel|alter\w*|mud\w*|troc\w*|descont\w*|regras?|como funciona|o que e|para que serve|explica\w*|lanc\w*|registr\w*|cri\w*|exclu\w*)\b/.test(t);

function pessoa(t: string, tirar: RegExp, cs: Colab[]): { c?: Colab; erro?: R } {
  const pal = palavrasDoNome(t.replace(tirar, " ")).filter((w) => !EMPRESAS.includes(w.toUpperCase()));
  if (!pal.length) return {};
  const a = acharPorNome(pal, cs);
  if (!a.length) return {};
  if (a.length > 1) return { erro: { texto: `Encontrei ${a.length} pessoas. Qual delas?`, sugestoes: a.slice(0, 6).map((c) => nomeBonito(c.nome)) } };
  return { c: a[0] };
}

export async function tentarTelas(pergunta: string, cs: Colab[]): Promise<R | null> {
  const t = norm(pergunta);
  return (await planilhaVRVT(t, cs)) ?? (await custos(t)) ?? (await folhaDoMes(t, cs)) ?? (await calendario(t));
}

// ── Planilha VR/VT ──
async function planilhaVRVT(t: string, cs: Colab[]): Promise<R | null> {
  const temPlanilha = /\bplanilha( (de |do )?(vr|vt|vr ?vt|vr e vt))?\b/.test(t);
  const pedeValor = /\b(vr|vt|vale refeicao|vale transporte)\b/.test(t) && /\b(quanto|total|recebe|receber|vai (receber|ganhar)|dias|valor)\b/.test(t) && (!!mesNaPergunta(t) || /\bmes\b/.test(t));
  if ((!temPlanilha && !pedeValor) || naoEhConsulta(t.replace(/\bplanilha\b/g, ""))) return null;
  const { ano, mes, rotulo } = mesCitado(t, undefined, true);
  const { getPlanilhaVRVT } = await import("./db");
  const p = await getPlanilhaVRVT(ano, mes);
  const p1 = pessoa(t, /\b(planilha|vr|vt|vale|refeicao|transporte|quanto|total|recebe|receber|vai|ganhar|dias|valor|mes|passado|anterior|proximo|que|vem|de|do|da|e|em|no|na|o|a)\b/g, cs);
  if (p1.erro) return p1.erro;
  if (p1.c) {
    const linha = p.setores.flatMap((s) => s.colaboradores.map((c) => ({ s, c }))).find((x) => x.c.id === p1.c!.id);
    if (!linha) return { titulo: `Planilha VR/VT — ${rotulo}`, texto: `${nomeBonito(p1.c.nome)} não está na Planilha VR/VT de ${rotulo} (não recebe VR/VT, está fora da planilha ou inativo).` };
    const c = linha.c;
    const aus = c.ausenciaDetalhe;
    return {
      titulo: `Planilha VR/VT — ${nomeBonito(c.nome)} · ${rotulo}`,
      texto: `Setor ${c.setorNome} · ${c.empresaNome}. Dias úteis do mês: ${p.diasUteis} (1ª quinzena ${p.diasQ1}, 2ª ${p.diasQ2}).`,
      linhas: [
        { rotulo: "VR", valor: `${reais(c.geralVR)} (1ª quinzena ${c.diasVrQ1} dia(s) = ${reais(c.totalVrQ1)} · 2ª ${c.diasVrQ2} dia(s) = ${reais(c.totalVrQ2)}) · valor ${reais(c.valorVR)}` },
        { rotulo: "VT", valor: `${reais(c.geralVT)} (1ª quinzena ${c.diasVtQ1} dia(s) = ${reais(c.totalVtQ1)} · 2ª ${c.diasVtQ2} dia(s) = ${reais(c.totalVtQ2)})` },
        { rotulo: "Total", valor: reais(c.totalGeral) },
        { rotulo: "Desconto do VR (na folha)", valor: reais(c.descontoVR) },
        { rotulo: "Ausências descontadas", valor: c.diasAusencia ? `${c.diasAusencia} dia(s): férias ${aus.ferias}, atestado ${aus.atestado}, manual ${aus.manual}` : "nenhuma" },
      ],
    };
  }
  const emp = empresaCitada(t);
  const setores = p.setores.filter((s) => !emp || s.empresaNome.toUpperCase().includes(emp));
  const porEmp = new Map<string, { vr: number; vt: number; tot: number; n: number }>();
  for (const s of setores) {
    const k = s.empresaNome;
    const x = porEmp.get(k) ?? { vr: 0, vt: 0, tot: 0, n: 0 };
    x.vr += s.totalVrQ1 + s.totalVrQ2; x.vt += s.totalVtQ1 + s.totalVtQ2; x.tot += s.totalGeral; x.n += s.colaboradores.length;
    porEmp.set(k, x);
  }
  const tot = Array.from(porEmp.values()).reduce((a, x) => ({ vr: a.vr + x.vr, vt: a.vt + x.vt, tot: a.tot + x.tot, n: a.n + x.n }), { vr: 0, vt: 0, tot: 0, n: 0 });
  return {
    titulo: `Planilha VR/VT — ${rotulo}${emp ? ` · ${emp}` : ""}`,
    texto: `${tot.n} colaborador(es) · VR ${reais(tot.vr)} · VT ${reais(tot.vt)} · total ${reais(tot.tot)}. Dias úteis: ${p.diasUteis} (${p.diasQ1} + ${p.diasQ2})${p.feriadosDescontados.length ? ` · feriados: ${p.feriadosDescontados.map((f) => `${f.data.slice(8, 10)}/${f.data.slice(5, 7)} ${f.nome}`).join(", ")}` : ""}.`,
    tabela: { colunas: emp ? ["Setor", "Pessoas", "VR", "VT", "Total"] : ["Empresa", "Pessoas", "VR", "VT", "Total"],
      linhas: emp ? setores.map((s) => [s.setorNome, String(s.colaboradores.length), reais(s.totalVrQ1 + s.totalVrQ2), reais(s.totalVtQ1 + s.totalVtQ2), reais(s.totalGeral)])
        : Array.from(porEmp.entries()).map(([e, x]) => [e, String(x.n), reais(x.vr), reais(x.vt), reais(x.tot)]) },
    sugestoes: ["Custos do mês", "Folha do mês"],
  };
}

// ── Painel de custos ──
async function custos(t: string): Promise<R | null> {
  if (!/\b(painel de )?custos\b|\bcusto (total|geral|por empresa|de cada empresa|do mes|mensal)\b|\bquanto (custa|gasta|gastamos com) cada empresa\b|\bgasto (por|de cada) empresa\b/.test(t) || /\bcomo funciona|o que e|para que serve\b/.test(t)) return null;
  const { ano, mes, rotulo } = mesCitado(t);
  const { fixos, vrvt, bonusPagos } = await import("./custos");
  const ant = mes === 1 ? { ano: ano - 1, mes: 12 } : { ano, mes: mes - 1 };
  const [fx, atual, anterior, bo] = await Promise.all([fixos(), vrvt(ano, mes), vrvt(ant.ano, ant.mes), bonusPagos(ano, mes)]);
  const vv = { atual, anterior };
  const linhasEmp = EMPRESAS.map((e) => {
    const g = (m: Record<string, number>) => m?.[e] ?? 0;
    const vr = g(vv.atual.vr), vt = g(vv.atual.vt), saude = g(fx.planoSaude), odonto = g(fx.odonto), seg = g(fx.seguro);
    const aux = g(fx.notebook) + g(fx.creche) + g(fx.auxVeiculoFolha) + g(fx.auxCelularFolha) + g(vv.atual.auxVeiculoCaju);
    const bonus = g(bo);
    return { e, vr, vt, saude, odonto, seg, aux, bonus, total: vr + vt + saude + odonto + seg + aux + bonus };
  });
  const tot = linhasEmp.reduce((a, x) => a + x.total, 0);
  const totAnt = EMPRESAS.reduce((a, e) => a + (vv.anterior.vr?.[e] ?? 0) + (vv.anterior.vt?.[e] ?? 0), 0);
  const totVRVT = EMPRESAS.reduce((a, e) => a + (vv.atual.vr?.[e] ?? 0) + (vv.atual.vt?.[e] ?? 0), 0);
  return {
    titulo: `Custos — ${rotulo}`,
    texto: `Total ${reais(tot)} no mês. VR+VT ${reais(totVRVT)} (mês anterior ${reais(totAnt)}). Planos, seguro e auxílios são os valores atuais do cadastro.`,
    tabela: { colunas: ["Empresa", "VR", "VT", "Plano saúde", "Odonto", "Seguro", "Auxílios", "Bônus", "Total"],
      linhas: linhasEmp.map((x) => [x.e, reais(x.vr), reais(x.vt), reais(x.saude), reais(x.odonto), reais(x.seg), reais(x.aux), reais(x.bonus), reais(x.total)]) },
  };
}

// ── Folha do Mês (descontos) ──
async function folhaDoMes(t: string, cs: Colab[]): Promise<R | null> {
  if (!/\bfolha do mes\b|\bfolha de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b|\bdescontos? (da|na|de) folha\b|\bfechamento (da folha|do mes)\b/.test(t) || /\bponto\b|\bzorya\b/.test(t) || /\b(como funciona|o que e|para que serve|ger(ar|a|e)|calcul\w*)\b/.test(t)) return null;
  const { ano, mes, rotulo } = mesCitado(t.replace(/\bfolha do mes\b/, "folha"));
  const { getResumoFolhaMes, getFolhaMes } = await import("./db");
  const p1 = pessoa(t, /\b(folha|do|da|de|na|mes|descontos?|fechamento|passado|anterior|quanto|o|a|em|no)\b/g, cs);
  if (p1.erro) return p1.erro;
  if (p1.c) {
    const rows = (await getFolhaMes(mes, ano)) as unknown as Record<string, unknown>[];
    const r = rows.find((x) => Number(x.colaboradorId) === p1.c!.id);
    if (!r) return { titulo: `Folha do Mês — ${rotulo}`, texto: `${nomeBonito(p1.c.nome)} não está na Folha do Mês de ${rotulo} (a folha desse mês pode ainda não ter sido gerada).` };
    return {
      titulo: `Folha do Mês — ${nomeBonito(p1.c.nome)} · ${rotulo}`, texto: "Descontos na folha:",
      linhas: [
        { rotulo: "Desconto do VR", valor: reais(num(r.descontoVR)) },
        { rotulo: "Desconto do plano de saúde", valor: reais(num(r.descontoPlanoSaude)) },
        { rotulo: "Desconto do seguro de vida", valor: reais(num(r.descontoSeguroVida)) },
        { rotulo: "Total de descontos", valor: reais(num(r.totalDescontos)) },
      ],
    };
  }
  const res = await getResumoFolhaMes(mes, ano);
  if (!res.length) return { titulo: `Folha do Mês — ${rotulo}`, texto: `A Folha do Mês de ${rotulo} ainda não foi gerada. Gere em Financeiro › Folha do Mês.` };
  const tot = res.reduce((a, x) => a + x.totalDescontos, 0);
  return {
    titulo: `Folha do Mês — ${rotulo}`, texto: `Total de descontos ${reais(tot)} em ${res.reduce((a, x) => a + x.qtdColaboradores, 0)} colaborador(es).`,
    tabela: { colunas: ["Empresa", "Pessoas", "Desc. VR", "Desc. plano", "Desc. seguro", "Total"],
      linhas: res.map((x) => [String(x.empresa), String(x.qtdColaboradores), reais(x.totalDescontoVR), reais(x.totalDescontoPS), reais(x.totalDescontoSV), reais(x.totalDescontos)]) },
  };
}

// ── Calendário (eventos) ──
async function calendario(t: string): Promise<R | null> {
  if (!/\bcalendario\b|\beventos?\b|\breunio(es|ao)\b|\bcompromissos?\b|\bagenda\b/.test(t) || /\b(como funciona|o que e|para que serve|cri\w*|marc\w*|agend(ar|e|ou|ei)|cadastr\w*)\b/.test(t)) return null;
  const hoje = hojeBahia();
  let ini: string, fim: string, rotulo: string;
  if (/\bhoje\b/.test(t)) { ini = fim = hoje; rotulo = "hoje"; }
  else if (/\bamanha\b/.test(t)) { ini = fim = somarDias(hoje, 1); rotulo = "amanhã"; }
  else if (/\b(esta|essa|nesta|nessa|desta|dessa) semana\b|\bda semana\b|\bsemana atual\b/.test(t)) { ini = hoje; fim = somarDias(hoje, 6); rotulo = "nos próximos 7 dias"; }
  else if (/\b(proxima|semana que vem)\b/.test(t) && /\bsemana\b/.test(t)) { ini = somarDias(hoje, 7); fim = somarDias(hoje, 13); rotulo = "na próxima semana"; }
  else { const m = mesCitado(t); ini = `${m.ano}-${String(m.mes).padStart(2, "0")}-01`; fim = new Date(Date.UTC(m.ano, m.mes, 0)).toISOString().slice(0, 10); rotulo = `em ${m.rotulo}`; }
  const { getEventos } = await import("./db");
  const meses = new Set([ini.slice(0, 7), fim.slice(0, 7)]);
  const evs = (await Promise.all(Array.from(meses).map((am) => getEventos({ ano: Number(am.slice(0, 4)), mes: Number(am.slice(5, 7)) })))).flat();
  const dia = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
  const l = evs.filter((e) => { const d = dia(new Date(e.dataHora)); return d >= ini && d <= fim; });
  return {
    titulo: `Calendário — ${rotulo}`, texto: l.length ? `${l.length} evento(s):` : `Nenhum evento ${rotulo}.`,
    tabela: l.length ? { colunas: ["Dia", "Hora", "Evento", "Descrição"], linhas: l.map((e) => { const d = new Date(e.dataHora); const s = dia(d); return [`${s.slice(8, 10)}/${s.slice(5, 7)}`, e.diaInteiro ? "dia inteiro" : d.toLocaleTimeString("pt-BR", { timeZone: "America/Bahia", hour: "2-digit", minute: "2-digit" }), e.titulo, (e.descricao ?? "").slice(0, 120)]; }) } : undefined,
  };
}
