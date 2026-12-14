// Avaliação de desempenho (ciclo simples: autoavaliação + gestor + feedback) e pesquisa de clima anônima (eNPS).

export const COMPETENCIAS_PADRAO = [
  { chave: "qualidade", rotulo: "Qualidade do trabalho", dica: "Entrega bem feita, com atenção aos detalhes" },
  { chave: "produtividade", rotulo: "Produtividade e prazos", dica: "Cumpre o combinado no tempo certo" },
  { chave: "comprometimento", rotulo: "Comprometimento", dica: "Assiduidade, pontualidade e responsabilidade" },
  { chave: "equipe", rotulo: "Trabalho em equipe", dica: "Colabora, ajuda e se relaciona bem" },
  { chave: "comunicacao", rotulo: "Comunicação", dica: "Se expressa com clareza e escuta" },
  { chave: "iniciativa", rotulo: "Iniciativa e solução de problemas", dica: "Propõe melhorias e resolve sem esperar" },
  { chave: "aprendizado", rotulo: "Aprendizado", dica: "Busca aprender e aceita feedback" },
] as const;
export type Competencia = { chave: string; rotulo: string; dica?: string };

export const ESCALA = [
  { valor: 1, rotulo: "Precisa melhorar muito" },
  { valor: 2, rotulo: "Abaixo do esperado" },
  { valor: 3, rotulo: "Dentro do esperado" },
  { valor: 4, rotulo: "Acima do esperado" },
  { valor: 5, rotulo: "Excelente" },
] as const;

export type Notas = Record<string, number>;
export type RespostaAvaliacao = { notas: Notas; comentario: string | null; em: string; por?: string | null };

export const media = (n: Notas | null | undefined): number | null => {
  const v = Object.values(n ?? {}).filter((x) => typeof x === "number" && x >= 1 && x <= 5);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};

/** Nota final: a do gestor (a autoavaliação serve para comparar e conversar no feedback). */
export function conceito(m: number | null): string {
  if (m == null) return "—";
  if (m >= 4.5) return "Excelente";
  if (m >= 3.5) return "Acima do esperado";
  if (m >= 2.5) return "Dentro do esperado";
  if (m >= 1.5) return "Abaixo do esperado";
  return "Precisa melhorar muito";
}

/** Maiores diferenças entre o que a pessoa acha e o que o gestor acha (assunto para o feedback). */
export function diferencas(auto: Notas | undefined, gestor: Notas | undefined, comps: Competencia[]): { rotulo: string; auto: number; gestor: number; dif: number }[] {
  if (!auto || !gestor) return [];
  return comps.filter((c) => auto[c.chave] && gestor[c.chave]).map((c) => ({ rotulo: c.rotulo, auto: auto[c.chave], gestor: gestor[c.chave], dif: auto[c.chave] - gestor[c.chave] }))
    .filter((x) => Math.abs(x.dif) >= 2).sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif));
}

// ── Clima ──
export const PERGUNTAS_CLIMA = [
  { chave: "lideranca", rotulo: "Meu gestor me apoia e me dá retorno sobre o meu trabalho" },
  { chave: "ambiente", rotulo: "O ambiente de trabalho é respeitoso e colaborativo" },
  { chave: "reconhecimento", rotulo: "Me sinto reconhecido(a) pelo que faço" },
  { chave: "desenvolvimento", rotulo: "Tenho oportunidade de aprender e crescer aqui" },
  { chave: "carga", rotulo: "Minha carga de trabalho é adequada" },
  { chave: "beneficios", rotulo: "Estou satisfeito(a) com salário e benefícios" },
] as const;
export const PERGUNTA_ENPS = "De 0 a 10, quanto você indicaria a empresa como um bom lugar para trabalhar?";
/** Grupos com menos respostas que isso não aparecem separados (protege o anonimato). */
export const MIN_ANONIMATO = 3;

export type RespostaClima = { enps: number; notas: Notas; comentario: string | null; empresa: string | null; setor: string | null; em: string };

/** eNPS = % promotores (9–10) − % detratores (0–6). */
export function enps(notas: number[]): { valor: number | null; promotores: number; neutros: number; detratores: number; total: number } {
  const total = notas.length;
  const promotores = notas.filter((n) => n >= 9).length, detratores = notas.filter((n) => n <= 6).length;
  return { valor: total ? Math.round(((promotores - detratores) / total) * 100) : null, promotores, neutros: total - promotores - detratores, detratores, total };
}
export const zonaEnps = (v: number | null) => (v == null ? "—" : v >= 75 ? "Excelência" : v >= 50 ? "Qualidade" : v >= 0 ? "Aperfeiçoamento" : "Crítica");

/** Resultado da pesquisa: geral, por pergunta e por grupo (só grupos com o mínimo de respostas). */
export function resultadoClima(rs: RespostaClima[], grupo: "empresa" | "setor" = "empresa") {
  const porPergunta = PERGUNTAS_CLIMA.map((p) => ({ ...p, media: media(Object.fromEntries(rs.map((r, i) => [String(i), r.notas[p.chave]]).filter(([, v]) => v != null))) }));
  const grupos = new Map<string, RespostaClima[]>();
  for (const r of rs) { const k = r[grupo] ?? "Não informado"; grupos.set(k, [...(grupos.get(k) ?? []), r]); }
  const porGrupo = Array.from(grupos.entries()).filter(([, l]) => l.length >= MIN_ANONIMATO)
    .map(([nome, l]) => ({ nome, respostas: l.length, enps: enps(l.map((r) => r.enps)).valor })).sort((a, b) => (b.enps ?? -999) - (a.enps ?? -999));
  const escondidos = Array.from(grupos.values()).filter((l) => l.length < MIN_ANONIMATO).reduce((t, l) => t + l.length, 0);
  return { geral: enps(rs.map((r) => r.enps)), porPergunta, porGrupo, escondidos, comentarios: rs.map((r) => r.comentario).filter((c): c is string => !!c && c.trim().length > 0) };
}
