import { describe, expect, it, vi } from "vitest";

vi.mock("./db", async (orig) => ({
  ...(await orig<typeof import("./db")>()),
  getDb: async () => ({ select: () => ({ from: () => ({ where: async () => [] }) }) }),
}));
import { tentarComando } from "./juliaComandos";

const base = { dataNascimento: null, cpf: null, admissao: null, valorVR: "41.22", valorVT: "11.80", temSeguroVida: false, valorSeguroVida: null, seguroEmpresa: null, empresa: "SUDOESTE", setor: "Live", saldo: 30, dataLimite: null, vencimento: null };
const cs = [
  { ...base, id: 1, nome: "KAYLA DA HORA FALCAO", status: "ativo" },
  { ...base, id: 2, nome: "WEDSON ANDRADE FREIRE", status: "ativo" },
] as any;

describe("conferência: Kayla dispensada do aviso de cadastro", () => {
  it("Kayla some do cadastro; Wedson continua", async () => {
    const r = (await tentarComando("confere o sistema", cs))!;
    const cadastro = (r.tabela?.linhas ?? []).filter((l) => l[0] === "Cadastro").map((l) => l[1]);
    expect(cadastro.some((n) => /Kayla/.test(n))).toBe(false);
    expect(cadastro.filter((n) => /Wedson/.test(n)).length).toBe(3);
  });
});
