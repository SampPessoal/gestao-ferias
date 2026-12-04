import { describe, expect, it } from "vitest";
import { hojeBahia, periodoNaPergunta, somarDias, tentarDia } from "./juliaDia";
import type { Colab } from "./julia";

const base = { cpf: null, cargo: null, admissao: null, periodoAquisitivo: null, vencimento: null, dataLimite: null, saldo: null, diasDireito: null,
  temSeguroVida: null, valorSeguroVida: null, valorVR: null, valorVT: null, auxilioVeiculo: null, celular: null, emailCorporativo: null, seguroEmpresa: null };
const cs: Colab[] = [
  { ...base, id: 1, nome: "MARIA JOSE SOUZA", status: "ativo", dataNascimento: "1990-12-04", empresa: "FREIRE", setor: "Freire Live" },
  { ...base, id: 2, nome: "JOAO VITOR PRATES", status: "ativo", dataNascimento: "1995-12-05", empresa: "SUDOESTE", setor: "Fábrica PA" },
  { ...base, id: 3, nome: "ANA PAULA LIMA", status: "ativo", dataNascimento: "1988-12-10", empresa: "SUDOESTE", setor: "Fábrica SSA" },
  { ...base, id: 4, nome: "CARLOS INATIVO", status: "inativo", dataNascimento: "1980-12-04", empresa: "SUDOESTE", setor: "Fábrica SSA" },
];
// sexta-feira, 04/12/2026, 10h em Salvador
const agora = new Date("2026-12-04T13:00:00Z");

describe("período na pergunta", () => {
  it("hoje, amanhã, esta semana e próxima semana", () => {
    expect(hojeBahia(agora)).toBe("2026-12-04");
    expect(periodoNaPergunta("quem faz aniversario hoje", "2026-12-04")).toMatchObject({ ini: "2026-12-04", fim: "2026-12-04" });
    expect(periodoNaPergunta("amanha", "2026-12-04")).toMatchObject({ ini: "2026-12-05" });
    expect(periodoNaPergunta("esta semana", "2026-12-04")).toMatchObject({ ini: "2026-11-30", fim: "2026-12-06" });
    expect(periodoNaPergunta("proxima semana", "2026-12-04")).toMatchObject({ ini: "2026-12-07", fim: "2026-12-13" });
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("Júlia: perguntas do dia", () => {
  it("aniversário hoje e amanhã (só ativos)", async () => {
    const h = await tentarDia("quem faz aniversário hoje?", cs, agora);
    expect(h?.texto).toBe("1 aniversariante(s) hoje:");
    expect(h?.tabela?.linhas[0][1]).toBe("Maria Jose Souza");
    const a = await tentarDia("quem faz aniversario amanha", cs, agora);
    expect(a?.tabela?.linhas[0][1]).toBe("Joao Vitor Prates");
    const s = await tentarDia("aniversariantes da semana", cs, agora);
    expect(s?.tabela?.linhas.length).toBe(2);
  });
  it("quantos colaboradores", async () => {
    const r = await tentarDia("quantos colaboradores ativos temos?", cs, agora);
    expect(r?.texto).toMatch(/^Hoje são 3 colaboradores ativos/);
    expect(r?.tabela?.linhas).toEqual([["SUDOESTE", "2"], ["FREIRE", "1"]]);
  });
  it("não responde quando a pergunta é sobre uma pessoa ou é de outro assunto", async () => {
    expect(await tentarDia("aniversário da Ana Paula hoje", cs, agora)).toBeNull();
    expect(await tentarDia("card de aniversário de hoje", cs, agora)).toBeNull();
    expect(await tentarDia("quantos atestados em novembro", cs, agora)).toBeNull();
  });
});
