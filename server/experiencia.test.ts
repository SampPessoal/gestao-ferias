import { describe, expect, it } from "vitest";
import { avisarExperiencia, fimExperiencia, situacaoExperiencia } from "../shared/experiencia";
import { montarSecoes } from "./pendencias";

describe("Contrato de experiência", () => {
  it("45 + 45: fim no 45º e no 90º dia contando a admissão", () => {
    expect(fimExperiencia("2026-11-01", "45_45")).toEqual({ fim1: "2026-12-15", fim2: "2027-01-29" });
  });
  it("fases e aviso de 15 dias", () => {
    const f1 = situacaoExperiencia({ admissao: "2026-11-01", contratoExperiencia: "45_45", vinculo: "clt" }, "2026-12-14")!;
    expect(f1).toMatchObject({ fase: "1º período", fim: "2026-12-15", falta: 1, presumido: false });
    expect(avisarExperiencia(f1)).toBe(true);
    const f2 = situacaoExperiencia({ admissao: "2026-11-01", contratoExperiencia: null }, "2026-12-20")!;
    expect(f2).toMatchObject({ fase: "2º período", fim: "2027-01-29", presumido: true });
    expect(avisarExperiencia(f2)).toBe(false);
    expect(situacaoExperiencia({ admissao: "2026-01-01" }, "2026-12-14")).toBeNull();
    expect(situacaoExperiencia({ admissao: "2026-12-01", vinculo: "estagio" }, "2026-12-14")).toBeNull();
    expect(situacaoExperiencia({ admissao: "2026-12-01", contratoExperiencia: "nao_se_aplica" }, "2026-12-14")).toBeNull();
  });
  it("contrato de 1 ano avisa 30 dias antes", () => {
    const f = situacaoExperiencia({ admissao: "2026-01-10", contratoExperiencia: "01_ano" }, "2026-12-14")!;
    expect(f).toMatchObject({ fase: "1 ano", fim: "2027-01-09", falta: 26 });
    expect(avisarExperiencia(f)).toBe(true);
  });
  it("aparece em Pendências", () => {
    const base = { id: 1, nome: "ANA LIMA", status: "ativo", cpf: "52998224725", dataNascimento: "1990-01-01", admissao: "2026-11-01", contratoExperiencia: "45_45", vinculo: "clt", setorId: 1, dataLimite: null, saldo: 0, temSeguroVida: false };
    const s = montarSecoes({ hoje: "2026-12-14", colabs: [base] as any, fotos: new Set(), exames: [], bonus: [], atestados: [], planos: [], auxilios: [] });
    const e = s.find((x) => x.chave === "experiencia")!;
    expect(e.itens[0]).toMatchObject({ nome: "Ana Lima", urgente: true });
    expect(e.itens[0].detalhe).toContain("1º período vence 15/12/2026 (amanhã)");
  });
});
