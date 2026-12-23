// Conferência: férias lançadas no Registro de Férias × férias que aparecem no Zorya.
// A API do Zorya não deixa CADASTRAR férias (só ler), então o sistema aponta quem falta lançar lá.
// Para cada período, olha a "Jornada diária" do Zorya num dia do período (a saída, ou hoje se já começou)
// e vê se a situação da pessoa é "vacation" (férias).
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import { configZorya, ZORYA_API, paraYYYYMMDD } from "./zorya";
import { acharPorNome } from "../shared/zorya";

type Jornada = { employeeId: number; name: string; employerId: string; employerName: string; situation: string };
export type ItemConferencia = {
  id: number; colaboradorId: number; nome: string; empresa: string | null; setor: string | null;
  saida: string; fim: string; dias: number; diaConferido: string;
  status: "ok" | "falta" | "naoAchado" | "outro"; situacaoZorya: string | null; nomeZorya: string | null;
};

const SITUACAO: Record<string, string> = {
  present: "Presente / jornada normal", absent: "Ausente (sem justificativa)", justifiedAbsent: "Ausente com abono",
  notStartJourney: "Jornada não iniciada", dayOff: "Folga", vacation: "Férias", certificate: "Atestado",
};
export const textoSituacao = (s: string | null) => (s == null ? "—" : SITUACAO[s] ?? (/^[1-7]$/.test(s) ? `Licença (tipo ${s})` : s));

async function jornadaDoDia(token: string, empregadores: string[], dia: string): Promise<Jornada[]> {
  const todos: Jornada[] = [];
  for (const emp of empregadores.length ? empregadores : [""]) {
    const q = new URLSearchParams({ date: paraYYYYMMDD(dia) });
    if (emp) q.append("employerId", emp);
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30_000);
    try {
      const r = await fetch(`${ZORYA_API}/daily-journey?${q.toString()}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: ctl.signal });
      if (r.status === 404) continue;
      const corpo = await r.json().catch(() => null);
      if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? "Token do Zorya inválido ou sem permissão." : (corpo as any)?.message || `O Zorya respondeu com erro ${r.status}.`);
      if (Array.isArray(corpo)) todos.push(...(corpo as Jornada[]));
    } finally { clearTimeout(t); }
  }
  return todos;
}

export async function conferirFeriasZorya(inicio: string, fim: string): Promise<{ itens: ItemConferencia[]; consultadoEm: string }> {
  const cfg = await configZorya();
  if (!cfg.token) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O Zorya ainda não está ligado (falta o token)." });
  const d = await getDb(); if (!d) throw new Error("Banco indisponível");
  const linhas = (await d.execute(sql`
    SELECT h."id", h."colaboradorId", c."nome", e."nome" AS empresa, s."nome" AS setor,
      to_char(h."dataSaida", 'YYYY-MM-DD') AS saida,
      to_char(COALESCE(h."dataFim", h."dataSaida" + (h."diasGozados" - 1)), 'YYYY-MM-DD') AS fim, h."diasGozados" AS dias
    FROM "historicoFerias" h JOIN "colaboradores" c ON c."id" = h."colaboradorId"
    LEFT JOIN "empresas" e ON e."id" = c."empresaId" LEFT JOIN "setores" s ON s."id" = c."setorId"
    WHERE c."status" = 'ativo' AND h."diasGozados" > 0
      AND h."dataSaida" <= ${fim}::date AND COALESCE(h."dataFim", h."dataSaida" + (h."diasGozados" - 1)) >= ${inicio}::date
    ORDER BY h."dataSaida", c."nome"`)) as unknown as { id: number; colaboradorId: number; nome: string; empresa: string | null; setor: string | null; saida: string; fim: string; dias: number }[];

  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
  const diaDe = (l: { saida: string; fim: string }) => (l.saida >= hoje ? l.saida : hoje <= l.fim ? hoje : l.saida);
  const dias = Array.from(new Set(linhas.map(diaDe)));
  const porDia = new Map<string, Jornada[]>();
  for (const dia of dias) porDia.set(dia, await jornadaDoDia(cfg.token, cfg.empregadores.map((e) => e.id), dia));

  const itens: ItemConferencia[] = linhas.map((l) => {
    const dia = diaDe(l);
    const lista = (porDia.get(dia) ?? []).map((j) => ({ ...j, nome: j.name }));
    const achado = acharPorNome(l.nome, lista);
    const sit = achado ? String(achado.situation) : null;
    const status: ItemConferencia["status"] = !achado ? "naoAchado" : sit === "vacation" ? "ok" : /^[1-7]$/.test(sit!) || sit === "certificate" ? "outro" : "falta";
    return { id: l.id, colaboradorId: l.colaboradorId, nome: l.nome, empresa: l.empresa, setor: l.setor, saida: l.saida, fim: l.fim, dias: Number(l.dias),
      diaConferido: dia, status, situacaoZorya: sit, nomeZorya: achado?.name ?? null };
  });
  return { itens, consultadoEm: new Date().toISOString() };
}
