import { describe, expect, it, vi } from "vitest";

vi.mock("./db", async () => {
  const S = await import("../drizzle/schema");
  const dados = new Map<unknown, unknown[]>([
    [S.planoSaude, [{ id: 1, tipo: "T", colaboradorId: null, cpf: "11111111111", nome: "IGOR SANTOS SILVA", plano: "967077", ativo: true }]],
    [S.planoOdontologico, [{ id: 2, tipo: "T", colaboradorId: null, cpf: null, nome: "ANA CAROLINA", plano: "Master", ativo: true }]],
    [S.historicoFerias, [{ id: 5 }]], [S.atestados, [{ id: 6, dias: 2 }]],
  ]);
  const rows = (t: unknown) => dados.get(t) ?? [];
  return {
    getDb: async () => ({ select: () => ({ from: (t: unknown) => Object.assign(Promise.resolve(rows(t)), { where: async () => rows(t) }) }) }),
    getPlanilhaVRVT: async (_a: number, m: number) => ({ setores: [{ totalGeralVR: m * 1000, totalGeralVT: m * 100 }] }),
  };
});
vi.mock("./juliaHistorico", () => ({ ultimos: async () => [{ id: 9, criadoEm: "2026-11-30T15:00:00Z", usuario: "João", tipo: "vr", descricao: "Alterar VR: Igor Santos Silva", desfeito: false }] }));
import { tentarBloco6 } from "./juliaBloco6";

const C = (id: number, nome: string, o: Record<string, unknown>) => ({ id, nome, status: "ativo", empresa: "SUDOESTE", setor: "Fábrica SSA", cargo: "ANALISTA", cpf: "", dataNascimento: "1990-05-10", admissao: "2025-01-10", temSeguroVida: true, valorVR: "41.22", valorVT: "11.80", ...o }) as any;
const cs = [
  C(1, "IGOR SANTOS SILVA", { cpf: "111.111.111-11", admissao: "2026-04-15" }),
  C(2, "ANA CAROLINA", { empresa: "FREIRE", admissao: "2026-06-01", temSeguroVida: false, dataNascimento: "1960-01-01" }),
  C(3, "JOSE ANTIGO", { admissao: "2020-01-01", dataDemissao: "2026-11-10", status: "inativo" }),
];

describe("Júlia — Bloco 6", () => {
  it("pergunta combinada: admitidos depois de março com plano Ouro", async () => {
    const r = (await tentarBloco6("quem entrou depois de março e tem plano Ouro?", cs))!;
    expect(r.tabela!.linhas.map((l) => l[0])).toEqual(["Igor Santos Silva"]);
  });
  it("sem seguro, mais de 60 anos, odonto Master", async () => {
    expect((await tentarBloco6("quem está sem seguro", cs))!.tabela!.linhas.map((l) => l[0])).toEqual(["Ana Carolina"]);
    expect((await tentarBloco6("quais colaboradores com mais de 60 anos", cs))!.tabela!.linhas).toHaveLength(1);
    expect((await tentarBloco6("quem tem odonto master", cs))!.tabela!.linhas[0][0]).toBe("Ana Carolina");
  });
  it("não pega consultas simples nem relatórios normais", async () => {
    expect(await tentarBloco6("quem faz aniversário em dezembro", cs)).toBeNull();
    expect(await tentarBloco6("relatório do plano de saúde", cs)).toBeNull();
    expect(await tentarBloco6("quais os setores da Sudoeste", cs)).toBeNull();
    expect(await tentarBloco6("histórico de férias do Igor", cs)).toBeNull();
  });
  it("comparar meses", async () => {
    const r = (await tentarBloco6("comparar outubro com novembro de 2026", cs))!;
    const lin = Object.fromEntries(r.tabela!.linhas.map((l) => [l[0], l.slice(1)]));
    expect(lin["Desligamentos"]).toEqual(["0", "1", "+1"]);
    expect(lin["VR (Planilha)"][2]).toMatch(/1\.000,00/);
  });
  it("não expõe histórico, sugestões nem ações sem permissão administrativa", async () => {
    for (const pedido of ["histórico", "últimas alterações", "reverter"]) {
      const r = await tentarBloco6(pedido, cs, false);
      expect(r?.titulo).toBe("Só para administradores");
      expect(r?.tabela).toBeUndefined();
      expect(r?.acao).toBeUndefined();
      expect(r?.sugestoes).toBeUndefined();
    }
  });
  it("admin consulta o histórico, mas não pode desfazer durante a validação", async () => {
    expect((await tentarBloco6("o que você alterou", cs, true))!.tabela!.linhas[0][2]).toBe("Alterar VR: Igor Santos Silva");
    const d = (await tentarBloco6("desfazer a última alteração", cs, true))!;
    expect(d.titulo).toBe("Desfazer ainda não liberado");
    expect(d.acao).toBeUndefined();
  });
});

describe("contagem com um filtro só", () => {
  it("quantos colaboradores tem seguro / quem tem seguro", async () => {
    expect((await tentarBloco6("quantos colaboradores tem seguro", cs))!.titulo).toBe("1 colaborador(es)");
    expect((await tentarBloco6("quem tem seguro", cs))!.tabela!.linhas.map((l) => l[0])).toEqual(["Igor Santos Silva"]);
    expect(await tentarBloco6("quem faz aniversário em dezembro", cs)).toBeNull();
  });
});
