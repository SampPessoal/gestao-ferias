import { describe, expect, it } from "vitest";
import { cpfValido, pendenciasAdmissao } from "../shared/admissaoDigital";
import { montarCadastro, type Admissao } from "./admissaoDigital";
import { PEDE_ADMISSAO } from "./juliaGestao";

const base = (dados: Record<string, string>, docs: string[] = []): Admissao => ({
  token: "t".repeat(24), status: "preenchendo", criadoEm: "2026-12-14T12:00:00Z", criadoPor: "João", validoAte: "2026-12-29",
  convite: { nome: "Ana Lima", celular: null, email: null, empresaId: 1, setorId: 2, cargo: "Analista", admissaoPrevista: "2027-01-04" },
  dados, dependentes: [{ nome: "Bia Lima", parentesco: "filha", dataNascimento: "2020-05-01", cpf: "529.982.247-25" }],
  docs: Object.fromEntries(docs.map((d) => [d, { nome: `${d}.jpg`, mime: "image/jpeg", tamanho: 1, em: "" }])), enviadoEm: null, colaboradorId: null, obsRH: null,
});

describe("Admissão digital", () => {
  it("CPF", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cpfValido("529.982.247-24")).toBe(false);
  });
  it("o que falta: campos, CPF e documentos (reservista só para homens)", () => {
    const f = pendenciasAdmissao({ nome: "Ana", cpf: "123" }, {});
    expect(f).toContain("Data de nascimento");
    expect(f).toContain("CPF válido");
    expect(f).toContain("Foto: RG — frente");
    expect(f.some((x) => x.includes("reservista"))).toBe(false);
    expect(pendenciasAdmissao({ sexo: "masculino" }, {}).some((x) => x.includes("reservista"))).toBe(true);
  });
  it("monta o cadastro com registro, banco e dependentes", () => {
    const a = base({ nome: "Ana Lima", cpf: "529.982.247-25", dataNascimento: "2000-01-10", sexo: "feminino", estado: "BA", raca: "parda", bancoNome: "Caixa", bancoTipoConta: "corrente", emailPessoal: "ana@x.com" });
    const c = montarCadastro(a, { admissao: "2027-01-04", empresaId: 1, setorId: 2, cargo: "Analista" });
    expect(c).toMatchObject({ nome: "ANA LIMA", cpf: "52998224725", sexo: "feminino", temFilhos: true, qtdFilhos: 1, idadeAdmissao: 26, nacionalidade: "Brasileira" });
    expect(c.registro.campos).toEqual({ raca: "parda", emailPessoal: "ana@x.com" });
    expect(c.registro.complementos).toEqual({ estado: "BA", bancoNome: "Caixa", bancoTipoConta: "corrente" });
    expect(c.registro.dependentes[0]).toMatchObject({ nome: "Bia Lima", parentesco: "filha", cpf: "52998224725", dependenteIR: false });
  });
  it("Júlia", () => {
    for (const q of ["admissoes em andamento", "admissao digital", "convites de admissao"]) expect(PEDE_ADMISSAO.test(q)).toBe(true);
  });
});
