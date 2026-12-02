import { describe, expect, it, vi } from "vitest";

vi.mock("./db", async (orig) => {
  const S = await import("../drizzle/schema");
  const tit = [
    { nome: "RAINE ANDRADE DOS SANTOS", cpf: "11111111111", empresa: "SUDOESTE" },
    { nome: "ALEXANDRE SILVA SOUZA", cpf: "22222222222", empresa: "SUDOESTE" },
    { nome: "MARIA RAIMUNDA FONTES DA HORA", cpf: "33333333333", empresa: "SUDOESTE" },
    { nome: "PAMELA TAIANE AMORIM REGO", cpf: "44444444444", empresa: "SUDOESTE" },
  ];
  return {
    ...(await orig<typeof import("./db")>()),
    getDb: async () => ({ select: () => ({ from: (t: unknown) => ({ where: async () => (t === S.planoSaude ? tit : []) }) }) }),
  };
});
import { tentarComando } from "./juliaComandos";

describe("conferência: titulares do plano dispensados pelo RH", () => {
  it("Raine, Alexandre e Maria Raimunda não aparecem; Pamela continua", async () => {
    const r = (await tentarComando("confere o sistema", []))!;
    const plano = (r.tabela?.linhas ?? []).filter((l) => l[0] === "Plano de saúde").map((l) => l[1]);
    expect(plano).toEqual(["Pamela Taiane Amorim Rego"]);
  });
});
