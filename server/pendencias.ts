// Página "Pendências do mês": tudo o que precisa de atenção do RH, numa tela só.
import { and, eq, gte } from "drizzle-orm";
import { naoComemora } from "../shared/naoComemora";
import { z } from "zod/v4";
import { atestados, colaboradores, planoOdontologico, planoSaude } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getAuxilioCrecheAtivos, getAuxilioNotebookAtivos, getBonusIndicacaoPanel, getDb, getExamesPeriodicos } from "./db";
import { hojeBahia, somarDias } from "./juliaDia";
import { avisarExperiencia, decisaoExperiencia, situacaoExperiencia } from "../shared/experiencia";

export type ItemPendencia = { id?: number; nome: string; detalhe: string; urgente?: boolean; quando?: string };
export type SecaoPendencia = { chave: string; titulo: string; descricao: string; link: string; itens: ItemPendencia[] };

const iso = (d: unknown): string | null => {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  const s = String(d);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};
const br = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const nomeBonito = (n: string) => n.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (m) => m.toLowerCase());
const norm = (s: string | null | undefined) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const dg = (s: string | null | undefined) => (s || "").replace(/\D/g, "");
const diasAte = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);
const emDias = (n: number) => (n < 0 ? `há ${-n} dia(s)` : n === 0 ? "hoje" : n === 1 ? "amanhã" : `em ${n} dias`);

/** Pessoas que o RH dispensou da conferência de cadastro (mesma lista da Júlia). */
const CADASTRO_DISPENSADO = ["kayla"];

/** Regras puras (testáveis) a partir dos dados já carregados. */
export function montarSecoes(d: {
  hoje: string;
  colabs: { id: number; nome: string; status: string; cpf: string | null; dataNascimento: unknown; admissao: unknown; contratoExperiencia?: string | null; vinculo?: string | null; setorId: number | null; dataLimite: unknown; saldo: number | null; temSeguroVida: boolean | null }[];
  fotos: Set<number> | null;
  exames: { colaboradorId: number; colaboradorNome: string; statusExame: string; proximoExame: unknown }[];
  bonus: { id: number; nomeIndicador: string | null; nomeIndicado: string | null; dataPagamentoPrevisto: unknown; status: string; indicadorId: number }[];
  atestados: { colaboradorId: number; dataInicio: unknown; dataFim: unknown; diasAfastamento: number }[];
  planos: { colaboradorId: number | null; cpf: string | null; tipo: string; nome: string; odonto: boolean }[];
  auxilios: { colaboradorId: number; tipo: "notebook" | "creche" }[];
}): SecaoPendencia[] {
  const { hoje } = d;
  const ativos = d.colabs.filter((c) => c.status === "ativo");
  const inativos = d.colabs.filter((c) => c.status !== "ativo");
  const porId = new Map(d.colabs.map((c) => [c.id, c]));
  const secoes: SecaoPendencia[] = [];

  // 1. Aniversariantes até o fim do próximo mês sem foto para o card
  if (d.fotos) {
    const [y, m] = hoje.split("-").map(Number);
    const fimProx = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
    const itens: ItemPendencia[] = [];
    for (const c of ativos) {
      const n = iso(c.dataNascimento);
      if (!n || d.fotos.has(c.id) || naoComemora(c.id)) continue;
      let dia = `${y}-${n.slice(5)}`;
      if (dia < hoje) dia = `${y + 1}-${n.slice(5)}`;
      if (dia > fimProx) continue;
      const falta = diasAte(hoje, dia);
      itens.push({ id: c.id, nome: nomeBonito(c.nome), detalhe: `aniversário ${br(dia).slice(0, 5)} (${emDias(falta)})`, urgente: falta <= 7, quando: dia });
    }
    itens.sort((a, b) => a.quando!.localeCompare(b.quando!));
    secoes.push({ chave: "fotos", titulo: "Aniversariantes sem foto para o card", descricao: "Até o fim do próximo mês", link: "/relacao-aniversarios", itens });
  }

  // 2. Exames periódicos vencidos ou vencendo
  {
    const itens = d.exames.filter((e) => e.statusExame === "vencido" || e.statusExame === "a_vencer").map((e) => {
      const p = iso(e.proximoExame);
      const falta = p ? diasAte(hoje, p) : 0;
      return { id: e.colaboradorId, nome: nomeBonito(e.colaboradorNome), detalhe: e.statusExame === "vencido" ? `exame vencido${p ? ` (${br(p)})` : ""}` : `vence ${p ? `${br(p)} (${emDias(falta)})` : "em breve"}`, urgente: e.statusExame === "vencido" || falta <= 7, quando: p ?? hoje };
    }).sort((a, b) => a.quando.localeCompare(b.quando));
    secoes.push({ chave: "exames", titulo: "Exames periódicos", descricao: "Vencidos ou vencendo nos próximos 30 dias", link: "/exames-periodicos", itens });
  }

  // 3. Férias perto da data limite (60 dias) com saldo
  {
    const lim60 = somarDias(hoje, 60);
    const itens = ativos.filter((c) => { const l = iso(c.dataLimite); return l && (c.saldo ?? 0) > 0 && l <= lim60; }).map((c) => {
      const l = iso(c.dataLimite)!; const falta = diasAte(hoje, l);
      return { id: c.id, nome: nomeBonito(c.nome), detalhe: `${c.saldo} dia(s) de saldo · limite ${br(l)} (${emDias(falta)})`, urgente: falta <= 30, quando: l };
    }).sort((a, b) => a.quando.localeCompare(b.quando));
    secoes.push({ chave: "ferias", titulo: "Férias perto da data limite", descricao: "Com saldo e limite nos próximos 60 dias", link: "/relacao-ferias", itens });
  }

  // 3b. Contrato de experiência vencendo (45/90 dias ou 1 ano)
  {
    const itens: ItemPendencia[] = [];
    for (const c of ativos) {
      const f = situacaoExperiencia({ admissao: iso(c.admissao), contratoExperiencia: c.contratoExperiencia, vinculo: c.vinculo }, hoje);
      if (!avisarExperiencia(f)) continue;
      itens.push({ id: c.id, nome: nomeBonito(c.nome), detalhe: `${f.fase} vence ${br(f.fim)} (${emDias(f.falta)}) · decidir: ${decisaoExperiencia(f)}${f.presumido ? " · contrato não informado, considerei 45 + 45" : ""}`, urgente: f.falta <= 5, quando: f.fim });
    }
    itens.sort((a, b) => a.quando!.localeCompare(b.quando!));
    secoes.push({ chave: "experiencia", titulo: "Contrato de experiência vencendo", descricao: "Avisa 15 dias antes do fim dos 45 e dos 90 dias (30 dias no contrato de 1 ano)", link: "/colaboradores", itens });
  }

  // 4. Bônus por indicação pendente que vence até 30 dias
  {
    const lim = somarDias(hoje, 30);
    const itens = d.bonus.filter((b) => b.status === "pendente" && iso(b.dataPagamentoPrevisto) && iso(b.dataPagamentoPrevisto)! <= lim).map((b) => {
      const p = iso(b.dataPagamentoPrevisto)!; const falta = diasAte(hoje, p);
      return { id: b.indicadorId, nome: nomeBonito(b.nomeIndicador ?? "—"), detalhe: `indicou ${nomeBonito(b.nomeIndicado ?? "—")} · pagar ${br(p)} (${emDias(falta)})`, urgente: falta <= 0, quando: p };
    }).sort((a, b) => a.quando.localeCompare(b.quando));
    secoes.push({ chave: "bonus", titulo: "Bônus por indicação a pagar", descricao: "Pendentes com pagamento previsto até 30 dias", link: "/auxilios-bonus", itens });
  }

  // 5. Desligados que ainda têm benefício
  {
    const itens: ItemPendencia[] = [];
    const cpfInativo = new Map(inativos.filter((c) => dg(c.cpf).length === 11).map((c) => [dg(c.cpf), c]));
    const ja = new Map<number, string[]>();
    const marcar = (c: { id: number }, o: string) => { const l = ja.get(c.id) ?? []; if (!l.includes(o)) l.push(o); ja.set(c.id, l); };
    for (const p of d.planos) {
      if (p.tipo !== "T") continue;
      const c = (p.colaboradorId ? porId.get(p.colaboradorId) : null) ?? cpfInativo.get(dg(p.cpf));
      if (c && c.status !== "ativo") marcar(c, p.odonto ? "plano odontológico" : "plano de saúde");
    }
    for (const c of inativos) if (c.temSeguroVida) marcar(c, "seguro de vida");
    // Auxílios de quem foi inativado já somem das listas sozinhos (não precisam de aviso)
    for (const [id, o] of Array.from(ja.entries())) itens.push({ id, nome: nomeBonito(porId.get(id)!.nome), detalhe: `ainda com ${o.join(", ")}`, urgente: true });
    itens.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    secoes.push({ chave: "desligados", titulo: "Desligados ainda com benefício", descricao: "Inativos que continuam no plano ou no seguro", link: "/colaboradores", itens });
  }

  // 6. Cadastros incompletos
  {
    const itens: ItemPendencia[] = [];
    for (const c of ativos) {
      if (CADASTRO_DISPENSADO.some((p) => norm(c.nome).startsWith(p + " "))) continue;
      const falta: string[] = [];
      if (dg(c.cpf).length !== 11) falta.push("CPF");
      if (!iso(c.dataNascimento)) falta.push("data de nascimento");
      if (!iso(c.admissao)) falta.push("data de admissão");
      if (!c.setorId) falta.push("setor");
      if (falta.length) itens.push({ id: c.id, nome: nomeBonito(c.nome), detalhe: `sem ${falta.join(", ")}` });
    }
    itens.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    secoes.push({ chave: "cadastro", titulo: "Cadastros incompletos", descricao: "Colaboradores ativos com dados faltando", link: "/colaboradores", itens });
  }

  // 7. Atestados com dias diferentes das datas (últimos 120 dias)
  {
    const desde = somarDias(hoje, -120);
    const itens = d.atestados.filter((a) => (iso(a.dataInicio) ?? "") >= desde && porId.get(a.colaboradorId)?.status === "ativo").flatMap((a) => {
      const i = iso(a.dataInicio)!, f = iso(a.dataFim);
      if (!f) return [];
      const pelasDatas = diasAte(i, f) + 1;
      if (pelasDatas === a.diasAfastamento) return [];
      return [{ id: a.colaboradorId, nome: nomeBonito(porId.get(a.colaboradorId)!.nome), detalhe: `${br(i).slice(0, 5)} a ${br(f).slice(0, 5)}: lançado ${a.diasAfastamento} dia(s), pelas datas são ${pelasDatas}`, quando: i }];
    }).sort((a, b) => b.quando.localeCompare(a.quando));
    secoes.push({ chave: "atestados", titulo: "Atestados para conferir", descricao: "Dias lançados diferentes das datas (últimos 4 meses)", link: "/relacao-atestados", itens });
  }

  return secoes;
}

/** Espera no máximo "ms"; se passar, usa o valor de reserva e anota o que falhou (a página mostra o resto). */
function comLimite<T>(nome: string, p: Promise<T>, reserva: T, falhas: string[], ms = 20_000): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<T>((ok) => { t = setTimeout(() => { falhas.push(nome); console.error(`[pendências] ${nome}: passou de ${ms / 1000}s`); ok(reserva); }, ms); });
  return Promise.race([
    p.then((v) => { clearTimeout(t); return v; }).catch((e) => { clearTimeout(t); falhas.push(nome); console.error(`[pendências] ${nome}:`, e?.message ?? e); return reserva; }),
    limite,
  ]);
}

export async function carregarPendencias(): Promise<{ hoje: string; secoes: SecaoPendencia[]; falhas: string[] }> {
  const db = await getDb();
  const falhas: string[] = [];
  if (!db) return { hoje: hojeBahia(), secoes: [], falhas: ["banco"] };
  const hoje = hojeBahia();
  const ano = Number(hoje.slice(0, 4));
  const t0 = Date.now();
  // Em duas levas, para não ocupar todas as conexões do banco de uma vez
  const [colabs, fotos, exames, bonus] = await Promise.all([
    comLimite("colaboradores", db.select({
      id: colaboradores.id, nome: colaboradores.nome, status: colaboradores.status, cpf: colaboradores.cpf, dataNascimento: colaboradores.dataNascimento,
      admissao: colaboradores.admissao, contratoExperiencia: colaboradores.contratoExperiencia, vinculo: colaboradores.vinculo, setorId: colaboradores.setorId, dataLimite: colaboradores.dataLimite, saldo: colaboradores.saldo, temSeguroVida: colaboradores.temSeguroVida,
    }).from(colaboradores).then((r) => r), [] as any[], falhas),
    comLimite("fotos", import("./aniversarioFotos").then((m) => m.idsComFoto()).then((m) => new Set(Array.from(m.keys()))), null as Set<number> | null, falhas),
    comLimite("exames", getExamesPeriodicos(ano), [] as any[], falhas),
    comLimite("bônus", getBonusIndicacaoPanel({ status: "pendente" }), [] as any[], falhas),
  ]);
  const [ats, saude, odonto, nb, cr] = await Promise.all([
    comLimite("atestados", db.select({ colaboradorId: atestados.colaboradorId, dataInicio: atestados.dataInicio, dataFim: atestados.dataFim, diasAfastamento: atestados.diasAfastamento })
      .from(atestados).where(gte(atestados.dataInicio, somarDias(hoje, -120) as any)).then((r) => r), [] as any[], falhas),
    comLimite("plano de saúde", db.select({ colaboradorId: planoSaude.colaboradorId, cpf: planoSaude.cpf, tipo: planoSaude.tipo, nome: planoSaude.nome }).from(planoSaude).where(and(eq(planoSaude.ativo, true), eq(planoSaude.tipo, "T"))).then((r) => r), [] as any[], falhas),
    comLimite("odonto", db.select({ colaboradorId: planoOdontologico.colaboradorId, cpf: planoOdontologico.cpf, tipo: planoOdontologico.tipo, nome: planoOdontologico.nome }).from(planoOdontologico).where(and(eq(planoOdontologico.ativo, true), eq(planoOdontologico.tipo, "T"))).then((r) => r), [] as any[], falhas),
    comLimite("auxílio notebook", getAuxilioNotebookAtivos({}), [] as any[], falhas),
    comLimite("auxílio creche", getAuxilioCrecheAtivos({}), [] as any[], falhas),
  ]);
  const secoes = montarSecoes({
    hoje, colabs: colabs as any, fotos, exames: exames as any, bonus: bonus as any, atestados: ats as any,
    planos: [...(saude as any[]).map((p) => ({ ...p, odonto: false })), ...(odonto as any[]).map((p) => ({ ...p, odonto: true }))],
    auxilios: [...(nb as any[]).map((r) => ({ colaboradorId: r.colaboradorId, tipo: "notebook" as const })), ...(cr as any[]).map((r) => ({ colaboradorId: r.colaboradorId, tipo: "creche" as const }))],
  });
  // Ponto do Zorya (só aparece quando a sincronização automática já guardou marcações)
  const ponto = await comLimite("ponto (Zorya)", import("./zoryaSync").then((m) => m.carregarSecaoPonto(hoje)), null, falhas, 10_000);
  if (ponto) secoes.push(ponto);
  // Checklist de desligamento aberto (inativados nos últimos 60 dias)
  const deslig = await comLimite("desligamentos", import("./desligamento").then((m) => m.checklistsAbertos()), null, falhas, 10_000);
  if (deslig) {
    const { rotuloMotivo } = await import("../shared/desligamento");
    secoes.push({
      chave: "desligamento", titulo: "Checklist de desligamento",
      descricao: "Inativados nos últimos 60 dias com tarefa aberta ou sem motivo",
      link: "/colaboradores",
      itens: deslig.map((x) => ({ id: x.id, nome: nomeBonito(x.nome), detalhe: [x.data ? `saiu ${br(x.data)}` : "", x.motivo ? rotuloMotivo(x.motivo) : "sem motivo", x.abertas.length ? `falta: ${x.abertas.join(", ")}` : ""].filter(Boolean).join(" · "), quando: x.data ?? "" })),
    });
  }
  // Feriados das cidades do interior (próximos 30 dias)
  const ferInt = await comLimite("feriados do interior", import("./feriadosInterior").then((m) => m.carregarSecaoFeriadosInterior(hoje)), null, falhas, 10_000);
  if (ferInt) secoes.push(ferInt);
  // Vigia da jornada (risco trabalhista): hora extra > 2h, descanso < 11h, sem almoço, banco de horas alto
  const vigia = await comLimite("vigia da jornada", import("./vigiaJornada").then(async (m) => ({ m, r: await m.vigiarJornadas() })), null, falhas, 25_000);
  if (vigia) {
    const { m, r } = vigia;
    secoes.push({
      chave: "jornada", titulo: "Vigia da jornada (risco trabalhista)",
      descricao: `Últimos ${m.DIAS_VIGIA} dias, quem repetiu: hora extra acima de 2h, descanso menor que 11h, almoço menor que 50 min, banco de horas acima de 40h. Dias de cada um: pergunte à Júlia "vigia da jornada do Fulano"`,
      link: "/zorya/registros-ponto",
      // Só quem repetiu (2 ou mais ocorrências) ou tem banco de horas alto; o detalhe completo fica na Júlia
      itens: r.pessoas.filter((p) => p.riscos.length >= 2 || p.banco != null).map((p) => ({ id: p.id, nome: p.nome, detalhe: m.detalheVigia(p), urgente: p.riscos.length >= 5 || p.banco != null })),
    });
  }
  console.log(`[pendências] montadas em ${Date.now() - t0} ms${falhas.length ? ` (falharam: ${falhas.join(", ")})` : ""}`);
  return { hoje, secoes, falhas };
}

export const pendenciasRouter = router({
  listar: protectedProcedure.input(z.object({}).optional()).query(() => carregarPendencias()),
});
