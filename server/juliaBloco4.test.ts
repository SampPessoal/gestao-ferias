import { describe, expect, it, vi } from "vitest";

vi.mock("./db", async () => {
  const S = await import("../drizzle/schema");
  const dados = new Map<unknown, unknown[]>([
    [S.folgas, [{ id: 7, colaboradorId: 1, tipo: "compensatoria", titulo: null, dataInicio: "2026-12-05", dataFim: "2026-12-05", dias: 1 }]],
    [S.dependentes, [{ id: 3, colaboradorId: 1, nome: "MARIA SILVA", parentesco: "filha", dataNascimento: "2015-05-10", dependenteIR: true }]],
    [S.empresas, [{ id: 4, nome: "SUDOESTE" }, { id: 1, nome: "FREIRE" }]],
    [S.setores, [{ id: 20, nome: "Fábrica SSA", empresaId: 4 }, { id: 21, nome: "Fábrica FSA", empresaId: 4 }]],
    [S.feriados, [{ id: 9, data: "2026-12-08", nome: "Nossa Senhora da Conceição", tipo: "municipal", recorrente: true, ativo: true }]],
    [S.systemUsers, [{ id: 1, nome: "João Cerqueira", email: "joao@x.com", role: "admin", ativo: true }, { id: 2, nome: "Juaci Sampaio", email: "juaci@x.com", role: "usuario", ativo: true }]],
  ]);
  const rows = (t: unknown) => dados.get(t) ?? [];
  return {
    getDb: async () => ({ select: () => ({ from: (t: unknown) => Object.assign(Promise.resolve(rows(t)), { where: async () => rows(t) }) }) }),
    countSystemAdmins: async () => 1, createFeriado: async () => ({}), createSetor: async () => ({}), deleteFeriado: async () => {},
    getSystemUserById: async () => null, updateSetor: async () => {}, updateSystemUser: async () => {},
  };
});
import { tentarBloco4 } from "./juliaBloco4";

const cs = [{ id: 1, nome: "IGOR SANTOS SILVA", status: "ativo", empresa: "SUDOESTE" }] as any;
const ctx = { systemUser: { id: 1 } };

describe("Júlia — Bloco 4", () => {
  it("folgas: remarcar e excluir", async () => {
    const e = (await tentarBloco4("mudar a folga do Igor Santos de 05/12/2026 para 06/12/2026", cs))!;
    expect(e.acao!.itens[0]).toMatchObject({ id: 7, dados: { inicio: "2026-12-06", fim: "2026-12-06" } });
    expect((await tentarBloco4("excluir a folga do Igor Santos do dia 05/12/2026", cs))!.acao!.tipo).toBe("folgaExcluir");
  });
  it("dependentes da ficha", async () => {
    expect((await tentarBloco4("dependentes do Igor Santos", cs))!.tabela!.linhas[0]).toEqual(["Maria Silva", "Filha", "10/05/2015", "Ficha · IR"]);
    const n = (await tentarBloco4("cadastrar dependente Pedro Silva, filho do Igor Santos, nascido em 01/02/2020, CPF 123.456.789-01", cs))!;
    expect(n.acao!.itens[0].dados).toMatchObject({ nome: "PEDRO SILVA", parentesco: "filho", nasc: "2020-02-01", cpf: "12345678901" });
    expect((await tentarBloco4("excluir dependente Maria Silva do Igor Santos", cs))!.acao!.itens[0].id).toBe(3);
  });
  it("setores", async () => {
    expect((await tentarBloco4("quais os setores da Sudoeste", cs))!.tabela!.linhas).toHaveLength(2);
    expect((await tentarBloco4("criar setor Fábrica Lauro na Sudoeste", cs))!.acao!.itens[0].dados.nome).toBe("Fábrica Lauro");
    expect((await tentarBloco4("renomear setor Fábrica SSA para Fábrica Salvador", cs))!.acao!.itens[0]).toMatchObject({ id: 20, dados: { nome: "Fábrica Salvador" } });
    expect(await tentarBloco4("alterar o setor do Igor Santos para Fábrica FSA", cs)).toBeNull();
    expect(await tentarBloco4("alterar VT do setor Fábrica FSA para 10,00", cs)).toBeNull();
  });
  it("feriados", async () => {
    expect((await tentarBloco4("feriados de dezembro", cs))!.tabela!.linhas[0][1]).toBe("Nossa Senhora da Conceição");
    const c = (await tentarBloco4("cadastrar feriado municipal dia 02/07 Independência da Bahia", cs))!;
    expect(c.acao!.itens[0].dados).toMatchObject({ nome: "Independência da Bahia", tipo: "municipal", recorrente: 1 });
    expect((await tentarBloco4("excluir feriado 08/12", cs))!.acao!.itens[0].id).toBe(9);
  });
  it("usuários: lista, permissão, proteção e senha", async () => {
    expect((await tentarBloco4("quais os usuários do sistema", cs, ctx))!.tabela!.linhas).toHaveLength(2);
    expect((await tentarBloco4("tornar o Juaci administrador", cs, ctx))!.acao!.itens[0].dados).toEqual({ role: "admin" });
    expect((await tentarBloco4("desativar o usuário João Cerqueira", cs, ctx))!.texto).toMatch(/próprio/);
    expect((await tentarBloco4("trocar a senha do Juaci", cs, ctx))!.texto).toMatch(/Cadastros/);
  });
  it("não pega outros pedidos", async () => {
    expect(await tentarBloco4("registrar folga compensatória do Igor Santos dia 05/12", cs)).toBeNull();
    expect(await tentarBloco4("incluir dependente Ana, filha do Igor Santos, no plano de saúde", cs)).toBeNull();
  });
});
