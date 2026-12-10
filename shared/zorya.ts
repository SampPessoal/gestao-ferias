// Utilidades da integração com o Zorya (controle de ponto) — usadas pelo servidor e pelas telas.

export const ORIGENS_ZORYA: Record<number, string> = {
  1: "Sistema web",
  2: "App (online)",
  3: "App (offline)",
  4: "Lançamento manual",
  5: "Registro rápido (online)",
  6: "Registro rápido (offline)",
  7: "Importação AFD",
  8: "Importação AFDT",
  9: "Biometria facial (online)",
  10: "Biometria facial (offline)",
  11: "Desktop (online)",
  12: "Desktop (offline)",
};
export const rotuloOrigem = (o: number) => ORIGENS_ZORYA[o] ?? `Origem ${o}`;

/**
 * Separa "datahora" do Zorya em data (YYYY-MM-DD) e hora (HH:MM).
 * Aceita "2024-01-15 08:01:23", "2024-01-15T08:01:23(Z|-03:00)" e "15/01/2024 08:01".
 * ATENÇÃO: o Zorya manda a hora LOCAL de Salvador com um "Z" no fim (ex.: batida às 08:49 vem "…T08:49:34Z").
 * Por isso o "Z" é ignorado e a hora é lida como está. Só um fuso numérico explícito (ex.: "+00:00") é convertido.
 */
export function separarDataHora(datahora: string): { data: string; hora: string } {
  const s = String(datahora ?? "").trim();
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})[ T]?(\d{2}):(\d{2})/);
  if (br) return { data: `${br[3]}-${br[2]}-${br[1]}`, hora: `${br[4]}:${br[5]}` };
  const fusoNumerico = /[+-]\d{2}:?\d{2}$/.test(s) && /T\d{2}:\d{2}/.test(s);
  if (fusoNumerico) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      const data = d.toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
      const hora = d.toLocaleTimeString("pt-BR", { timeZone: "America/Bahia", hour: "2-digit", minute: "2-digit" });
      return { data, hora };
    }
  }
  const iso = s.match(/^(\d{4})-?(\d{2})-?(\d{2})[ T]?(\d{2}):?(\d{2})?/);
  if (iso) return { data: `${iso[1]}-${iso[2]}-${iso[3]}`, hora: `${iso[4]}:${iso[5] ?? "00"}` };
  return { data: s.slice(0, 10), hora: s.slice(11, 16) };
}

/** Nome para comparar com o cadastro: sem acentos, maiúsculo, espaços simples. */
export function normalizarNome(nome: string | null | undefined): string {
  return String(nome ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’`´]/g, "")
    .toUpperCase().replace(/[^A-Z ]/g, " ").replace(/\s+/g, " ").trim();
}

/** Nome sem as partículas (de, da, do, dos, das, e): "SHEILA MACEDO DA SILVA" → "SHEILA MACEDO SILVA". */
export const nomeSemParticulas = (nome: string | null | undefined) =>
  normalizarNome(nome).split(" ").filter((p) => !["DE", "DA", "DO", "DOS", "DAS", "E"].includes(p)).join(" ");

/** Distância de edição (quantas letras trocar/incluir/tirar), para nomes com grafia um pouco diferente. */
export function distancia(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  let ant = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = cur;
  }
  return ant[n];
}

/**
 * Acha o cadastro de um nome do Zorya, sempre pelo nome:
 * 1) igual (sem acentos/maiúsculas); 2) igual sem as partículas (de/da/do…);
 * 3) grafia parecida: primeiro e último nome iguais (ou 1 letra diferente) e no máximo 2 letras de diferença — só se houver UM candidato.
 */
export function acharPorNome<T extends { nome: string }>(nomeZorya: string, cadastro: T[]): T | null {
  const k = normalizarNome(nomeZorya);
  if (!k) return null;
  const iguais = cadastro.filter((c) => normalizarNome(c.nome) === k);
  if (iguais.length) return iguais[0];
  const sp = nomeSemParticulas(nomeZorya);
  const semPart = cadastro.filter((c) => nomeSemParticulas(c.nome) === sp);
  if (semPart.length === 1) return semPart[0];
  const partes = sp.split(" ");
  const parecidos = cadastro.filter((c) => {
    const o = nomeSemParticulas(c.nome);
    const op = o.split(" ");
    if (op[0] !== partes[0] && distancia(op[0], partes[0]) > 1) return false; // primeiro nome igual (ou 1 letra: GABRIELL/GABRIEL)
    const ultimoOk = op[op.length - 1] === partes[partes.length - 1] || distancia(op[op.length - 1], partes[partes.length - 1]) <= 1;
    return ultimoOk && distancia(o, sp) <= 2;
  });
  return parecidos.length === 1 ? parecidos[0] : null;
}

export const dataBR = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const diaSemana = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? "" : DIAS[d.getDay()];
};

/** Minutos trabalhados no dia somando pares entrada/saída (1ª–2ª, 3ª–4ª...). Null se o número de marcações for ímpar. */
export function minutosTrabalhados(horas: string[]): number | null {
  if (horas.length === 0 || horas.length % 2 !== 0) return null;
  const min = horas.map((h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)));
  let total = 0;
  for (let i = 0; i < min.length; i += 2) total += Math.max(0, min[i + 1] - min[i]);
  return total;
}
export const formatarMinutos = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// ── Batidas que valem no dia (regra única para todas as telas) ──
// 1) Só as consideradas pelo Zorya (status = true) — quem chama já filtra.
// 2) A mesma batida repetida no mesmo minuto conta uma vez só (ex.: ajuste manual das 17:30 lançado 15 vezes).
// 3) Se a pessoa tem DOIS cadastros no Zorya com batidas no mesmo dia (recadastro), vale um só:
//    o que tem o dia completo (número par de batidas); senão, o que tem mais batidas; empate, o cadastro mais novo.
//    Se nenhum fecha sozinho, mas juntando os dois (e tirando batidas a menos de 10 min uma da outra) fecha, usa a junção.
/** Horários únicos do dia ("HH:MM"), em ordem. Aceita "HH:MM:SS". */
export function horasUnicas(horas: string[]): string[] {
  return Array.from(new Set(horas.map((h) => h.slice(0, 5)).filter((h) => /^\d{2}:\d{2}$/.test(h)))).sort();
}
const minDe = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
/** Junta horários tirando os que ficam a menos de `janela` minutos do anterior (o mesmo ponto batido de novo). */
export function juntarProximas(horas: string[], janela = 10): string[] {
  const out: string[] = [];
  for (const h of horasUnicas(horas)) if (!out.length || minDe(h) - minDe(out[out.length - 1]) >= janela) out.push(h);
  return out;
}
/** Escolhe as batidas que valem no dia quando há mais de um cadastro do Zorya. `cadastro` = idfuncionario. */
export function batidasDoDia(porCadastro: { cadastro: string; horas: string[] }[]): { horas: string[]; cadastro: string | null; juntou: boolean } {
  const regs = porCadastro.map((r) => ({ cadastro: r.cadastro, horas: horasUnicas(r.horas) })).filter((r) => r.horas.length);
  if (!regs.length) return { horas: [], cadastro: null, juntou: false };
  if (regs.length === 1) return { horas: regs[0].horas, cadastro: regs[0].cadastro, juntou: false };
  const maisNovo = (a: string, b: string) => (a.length !== b.length ? a.length - b.length : a.localeCompare(b));
  const ordem = [...regs].sort((a, b) => (b.horas.length % 2 === 0 ? 1 : 0) - (a.horas.length % 2 === 0 ? 1 : 0) || b.horas.length - a.horas.length || maisNovo(b.cadastro, a.cadastro));
  const melhor = ordem[0];
  if (melhor.horas.length % 2 === 0 && melhor.horas.length >= 4) return { horas: melhor.horas, cadastro: melhor.cadastro, juntou: false };
  const uniao = juntarProximas(regs.flatMap((r) => r.horas));
  if (uniao.length % 2 === 0 && uniao.length > melhor.horas.length) return { horas: uniao, cadastro: null, juntou: true };
  return { horas: melhor.horas, cadastro: melhor.cadastro, juntou: false };
}

/**
 * Batidas que o Zorya CONSIDERA mas vieram repetidas no mesmo minuto (ex.: 08:30 duas vezes).
 * O Zorya pode parear a cópia (08:30 → 08:30) e errar o banco de horas: o RH deve desconsiderar a cópia no Zorya.
 * Recebe só as consideradas (status = true) de UM cadastro.
 */
export function repetidas(horas: string[]): { hora: string; vezes: number }[] {
  const c = new Map<string, number>();
  for (const h of horas) { const k = h.slice(0, 5); if (/^\d{2}:\d{2}$/.test(k)) c.set(k, (c.get(k) ?? 0) + 1); }
  return Array.from(c.entries()).filter(([, n]) => n > 1).map(([hora, vezes]) => ({ hora, vezes })).sort((a, b) => a.hora.localeCompare(b.hora));
}
export const textoRepetida = (r: { hora: string; vezes: number }) => `Desconsiderar no Zorya a batida repetida das ${r.hora} (veio ${r.vezes} vezes)`;
