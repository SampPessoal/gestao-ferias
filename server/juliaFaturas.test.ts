import { describe, expect, it } from "vitest";
import { lerFatura } from "../shared/faturas";

const amil = `Demonstrativo Analítico de Faturamento
Operadora: AMIL
Mensalidade - 11/2026
Contrato 2415474000 - JOANES
N° Beneficiário Beneficiário Matr Funcional CPF Plano Tp. Id. Dependência Data Limite Dt Inclusão Rubrica Valor Valor Total
094051456 ANTONIETA QUEIROZ DE SOUZA 00437826554 00437826554 PRATA QC COPART TP T 44 15/04/2025 Mens. Titular Faixa Etária Implant. 1.038,31 1.038,31
094051456 ANTONIETA QUEIROZ DE SOUZA 00437826554 00437826554 PRATA QC COPART TP T 44 15/04/2025 Mens. Titular Faixa Etária Implant. 1.038,31 1.038,31
099485938 THAIS ALVES SOUZA 02494383560 03787487506 PRATA QP COPART TP D 35 Companheiro 31/12/1990 09/10/2026 Desconto sobre a inclusão de movimento 279,41-
099485938 THAIS ALVES SOUZA 02494383560 03787487506 PRATA QP COPART TP D 35 Companheiro 31/12/1990 09/10/2026 Mens. Depend. Faixa Etária Implant. 838,22
094079999 TAMARA SOARES CARVALHO 00057 01546125531 OURO QP R COPART TP T 40 05/08/2025 Mens. Titular Faixa Etária Implant. 1.017,27 1.017,27
Total Geral 2.614,39`;
const odonto = `Relação de Associados / Alfabética
080386-JOANES CONSULTORIA E
Competência de Novembro de 2026
Nr.Odontoprev Chapa Nome Plano Data Valor
656106700 004 ANTONIETA QUEIROZ DE SOUZA IntegralDOCPME CORD 2 11/2026 41,70
656106701 004 HELOISA DE SOUZA BATISTA IntegralDOCPME CORD 0 11/2026
657391060 06041 ALAELSON DE JESUS SANTOS JUNIOR MasterPME LARD 0 11/2026 99,90
Qtd Titular: 2 Qtd Dependente: 1 Qtd Todos: 3 Total: 141,60
INATIVAÇÕES RETROATIVAS
Qtd Titular: 0 Qtd Dependente: 1 Qtd Todos: 1 Total: -199,80`;
const zurich = `ZURICH MINAS BRASIL
29 - SUCURSAL BAHIA 0697 92 JOANES CONSULTORIA E SERVICOS DE INFORMATICA 10/2026 04/11/2026
166754227 000437826554 T ANTONIETA QUEIROZ DE SOUZA 44 01/12/1981 8/2026 75.000,00 8,27 8,27 ATIVO`;

describe("leitura de faturas", () => {
  it("AMIL: soma rubricas, ignora linhas repetidas, matrícula curta e desconto negativo", () => {
    const f = lerFatura(amil)!;
    expect(f.tipo).toBe("amil");
    if (f.tipo !== "amil") return;
    expect(f.empresa).toBe("JOANES");
    expect(f.linhas.map((l) => [l.numero, l.plano, l.mensalidade, l.outros])).toEqual([["094051456", "PRATA QC", 1038.31, 0], ["099485938", "PRATA QP", 838.22, -279.41], ["094079999", "OURO QP", 1017.27, 0]]);
    expect(f.totalGeral).toBe(2614.39);
  });
  it("OdontoPrev: titular pelo valor, chapa de qualquer tamanho, retroativo separado", () => {
    const f = lerFatura(odonto)!;
    if (f.tipo !== "odonto") throw new Error("tipo");
    expect(f.linhas.map((l) => [l.tipo, l.plano])).toEqual([["T", "Integral DOC"], ["D", "Integral DOC"], ["T", "Master"]]);
    expect([f.total, f.retroativo, f.empresa]).toEqual([141.6, -199.8, "JOANES"]);
  });
  it("Zurich: CPF da matrícula e prêmio", () => {
    const f = lerFatura(zurich)!;
    if (f.tipo !== "zurich") throw new Error("tipo");
    expect(f.linhas[0]).toMatchObject({ cpf: "00437826554", premio: 8.27, nasc: "1981-12-01" });
    expect(f.empresa).toBe("JOANES");
  });
  it("PDF desconhecido", () => { expect(lerFatura("qualquer coisa")).toBeNull(); });
});
