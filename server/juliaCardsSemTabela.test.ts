import { describe, expect, it, vi } from "vitest";

// Banco ainda sem a tabela das fotos: as fotos ficam no navegador e quem confere é a tela
vi.mock("./aniversarioFotos", () => ({ idsComFoto: async () => { throw new Error("tabela ausente"); } }));
import { tentarCards } from "./juliaCards";

const base = { cpf: null, admissao: null, empresa: "SUDOESTE", setor: "Live" };
const cs = [
  { ...base, id: 1, nome: "SILVIA UCHOA LINS", status: "ativo", dataNascimento: "1980-12-02" },
  { ...base, id: 2, nome: "JOAO VITOR PRATES", status: "ativo", dataNascimento: "1995-12-15" },
  { ...base, id: 4, nome: "CARLOS MENDES", status: "inativo", dataNascimento: "1988-12-05" },
] as any;

describe("Júlia: cards sem a tabela das fotos no sistema", () => {
  it("manda todos os aniversariantes ativos para a tela conferir as fotos", async () => {
    const r = (await tentarCards("cards de dezembro", cs))!;
    expect(r.cards?.map((c) => c.colaboradorId)).toEqual([1, 2]);
    expect(r.texto).not.toMatch(/Falta a foto/);
  });
  it("card de uma pessoa também segue para a tela", async () => {
    const r = (await tentarCards("card de aniversário do João Vitor", cs))!;
    expect(r.cards).toEqual([{ colaboradorId: 2, nome: "JOAO VITOR PRATES", dia: 15, mes: 12 }]);
  });
});
