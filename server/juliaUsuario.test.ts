import { describe, expect, it } from "vitest";
import { bloqueadoParaUsuario, paraUsuario } from "./juliaUsuario";

describe("Júlia para usuários", () => {
  it("recusa qualquer alteração (prévia de ação ou de férias)", () => {
    expect(paraUsuario({ texto: "x", acao: { tipo: "vr" } } as any, "alterar VR do Igor para 50").titulo).toBe("Só para administradores");
    expect(paraUsuario({ texto: "x", previaFerias: [{}] } as any, "lançar férias").titulo).toBe("Só para administradores");
  });
  it("esconde CPF no texto, nas linhas, na tabela e no Excel", () => {
    const r = paraUsuario({
      texto: "CPF 123.456.789-01", linhas: [{ rotulo: "CPF", valor: "123.456.789-01" }, { rotulo: "Cargo", valor: "ANALISTA" }],
      tabela: { colunas: ["Nome", "CPF"], linhas: [["Igor", "12345678901"]] },
      planilha: { arquivo: "a.xlsx", titulo: "t", colunas: ["Nome", "CPF", "Obs"], linhas: [["Igor", "123.456.789-01", "cpf 98765432100"]] },
    } as any, "dados do Igor");
    expect(r.texto).toBe("CPF ***.***.***-**");
    expect(r.linhas).toEqual([{ rotulo: "Cargo", valor: "ANALISTA" }]);
    expect(r.tabela).toEqual({ colunas: ["Nome"], linhas: [["Igor"]] });
    expect(r.planilha!.colunas).toEqual(["Nome", "Obs"]);
    expect(r.planilha!.linhas[0]).toEqual(["Igor", "cpf ***.***.***-**"]);
  });
  it("não mexe em números de beneficiário (9 dígitos)", () => {
    expect(paraUsuario({ texto: "nº 093977871" } as any, "plano").texto).toBe("nº 093977871");
  });
  it("bloqueia usuários do sistema, senhas e histórico", () => {
    for (const p of ["quais os usuários do sistema", "trocar a senha do Juaci", "o que você alterou", "desfazer a última alteração"]) expect(bloqueadoParaUsuario(p)).not.toBeNull();
    expect(bloqueadoParaUsuario("plano do Igor Santos")).toBeNull();
    expect(bloqueadoParaUsuario("histórico de férias do Igor")).toBeNull();
  });
});
