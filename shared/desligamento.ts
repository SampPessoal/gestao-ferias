// Checklist de desligamento: motivo da saída + tarefas que o RH precisa fazer depois de inativar.
// Benefícios (plano, odonto, seguro, VR/VT, auxílios) já saem sozinhos ao inativar.

export const MOTIVOS_DESLIGAMENTO = [
  { valor: "pedido", rotulo: "Pedido de demissão", quem: "colaborador" },
  { valor: "sem_justa_causa", rotulo: "Dispensa sem justa causa", quem: "empresa" },
  { valor: "justa_causa", rotulo: "Dispensa por justa causa", quem: "empresa" },
  { valor: "fim_experiencia", rotulo: "Fim do contrato de experiência", quem: "empresa" },
  { valor: "acordo", rotulo: "Acordo entre as partes", quem: "ambos" },
  { valor: "fim_estagio", rotulo: "Fim do estágio", quem: "empresa" },
  { valor: "outro", rotulo: "Outro motivo", quem: "ambos" },
] as const;
export type MotivoDesligamento = (typeof MOTIVOS_DESLIGAMENTO)[number]["valor"];
export const rotuloMotivo = (v: string | null | undefined) => MOTIVOS_DESLIGAMENTO.find((m) => m.valor === v)?.rotulo ?? "Motivo não informado";
export const quemPediu = (v: string | null | undefined) => MOTIVOS_DESLIGAMENTO.find((m) => m.valor === v)?.quem ?? null;

export const TAREFAS_DESLIGAMENTO = [
  { chave: "beneficios", rotulo: "Tirar dos benefícios (plano, odonto, seguro, VR/VT, auxílios)", automatica: true },
  { chave: "notebook", rotulo: "Devolver notebook / equipamentos" },
  { chave: "celular", rotulo: "Devolver celular / chip" },
  { chave: "cracha", rotulo: "Devolver crachá, chaves e uniforme" },
  { chave: "acessos", rotulo: "Tirar acesso a e-mail, sistemas e Zorya" },
  { chave: "exame", rotulo: "Exame demissional" },
  { chave: "entrevista", rotulo: "Entrevista de saída" },
  { chave: "rescisao", rotulo: "Rescisão paga e assinada" },
] as const;
export type ChaveTarefa = (typeof TAREFAS_DESLIGAMENTO)[number]["chave"];

export type Desligamento = {
  colaboradorId: number;
  data: string | null;
  motivo: MotivoDesligamento | null;
  obs: string | null;
  /** Entrevista de saída: anotações e nota (0–10) para "indicaria a empresa?" */
  entrevista: { texto: string | null; nota: number | null } | null;
  tarefas: Partial<Record<ChaveTarefa, { feito: boolean; naoSeAplica?: boolean; por: string | null; em: string }>>;
  criadoEm: string;
  criadoPor: string | null;
};

export function novoDesligamento(colaboradorId: number, data: string | null, motivo: MotivoDesligamento | null, obs: string | null, por: string | null, agora: string): Desligamento {
  return { colaboradorId, data, motivo, obs, entrevista: null, criadoEm: agora, criadoPor: por, tarefas: { beneficios: { feito: true, por, em: agora } } };
}

/** Tarefas ainda abertas (nem feitas, nem "não se aplica"). */
export function tarefasAbertas(d: Desligamento): (typeof TAREFAS_DESLIGAMENTO)[number][] {
  return TAREFAS_DESLIGAMENTO.filter((t) => { const x = d.tarefas[t.chave]; return !x || (!x.feito && !x.naoSeAplica); });
}
