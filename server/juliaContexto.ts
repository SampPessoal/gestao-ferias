// Contexto da conversa que o chat manda junto com cada pergunta (última pessoa, última pergunta e último resultado).
import { z } from "zod/v4";

const LINHA = z.object({ rotulo: z.string().max(200), valor: z.string().max(2000) });
export const contextoSchema = z.object({
  ultimaPergunta: z.string().max(500).optional(),
  pessoa: z.object({ id: z.number().int(), nome: z.string().max(200) }).optional(),
  ultima: z.object({
    titulo: z.string().max(300).optional(),
    texto: z.string().max(4000).optional(),
    linhas: z.array(LINHA).max(80).optional(),
    tabela: z.object({ colunas: z.array(z.string().max(120)).max(30), linhas: z.array(z.array(z.string().max(300)).max(30)).max(400) }).optional(),
  }).optional(),
}).optional();
export type ContextoJulia = z.infer<typeof contextoSchema>;
