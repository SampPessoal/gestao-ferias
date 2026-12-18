import { describe, expect, it } from "vitest";
import { ehPedidoDeEnvio, prepararEnvio, resolverReferencias, trocarPessoa } from "./juliaConversa";
import type { Colab } from "./julia";

const c = (id: number, nome: string, email: string | null = null, cel: string | null = null): Colab => ({
  id, nome, status: "ativo", cpf: null, cargo: null, admissao: null, dataNascimento: null, periodoAquisitivo: null, vencimento: null, dataLimite: null,
  saldo: 30, diasDireito: 30, temSeguroVida: null, valorSeguroVida: null, valorVR: null, valorVT: null, auxilioVeiculo: null,
  celular: cel, emailCorporativo: email, empresa: "SUDOESTE", setor: "Sudoeste Live", seguroEmpresa: null,
});
const cs = [c(1, "IGOR SANTOS DA SILVA", "igor@empresa.com", "(71) 99999-1234"), c(2, "LORENA LINDSEY SOUZA", null, null), c(3, "DAVI COSTA LIMA")];
const ultima = { titulo: "Aniversariantes de janeiro", texto: "3 pessoas", tabela: { colunas: ["Nome", "Dia"], linhas: [["Igor", "05"], ["Lorena", "10"]] } };

describe("Júlia lembra da conversa", () => {
  it("troca dele/dela pela última pessoa", () => {
    expect(resolverReferencias("qual o plano dele?", { pessoa: { id: 1, nome: "Igor Santos da Silva" } }, cs)).toBe("qual o plano de Igor Santos da Silva?");
    expect(resolverReferencias("quando ela faz aniversário", { pessoa: { id: 2, nome: "Lorena Lindsey Souza" } }, cs)).toBe("quando Lorena Lindsey Souza faz aniversário");
  });
  it("não mexe quando já tem nome ou não tem contexto", () => {
    expect(resolverReferencias("plano do Davi Costa", { pessoa: { id: 1, nome: "Igor Santos da Silva" } }, cs)).toBe("plano do Davi Costa");
    expect(resolverReferencias("qual o plano dele?", undefined, cs)).toBe("qual o plano dele?");
  });
  it("\"e a Lorena?\" repete a pergunta anterior", () => {
    expect(resolverReferencias("e a Lorena?", { ultimaPergunta: "qual o plano do Igor Santos?", pessoa: { id: 1, nome: "Igor Santos da Silva" } }, cs)).toBe("qual o plano do Lorena Lindsey Souza");
    expect(trocarPessoa("férias do Igor Santos em janeiro", "Igor Santos da Silva", "Davi")).toBe("férias do Davi em janeiro");
  });
});

describe("Júlia manda o resultado", () => {
  it("reconhece o pedido", () => {
    expect(ehPedidoDeEnvio("manda isso para a Lorena")).toBe(true);
    expect(ehPedidoDeEnvio("envia essa lista por e-mail para fulano@x.com")).toBe(true);
    expect(ehPedidoDeEnvio("entrega isso aqui para o Igor")).toBe(true);
    expect(ehPedidoDeEnvio("plano do Igor")).toBe(false);
  });
  it("e-mail do cadastro com prévia", () => {
    const r = prepararEnvio("manda isso para o Igor", { ultima }, cs, "João");
    expect(r.acao?.tipo).toBe("enviarEmail");
    expect(r.acao?.itens[0].dados.para).toBe("igor@empresa.com");
    expect(String(r.acao?.itens[0].dados.html)).toContain("Lorena");
  });
  it("e-mail escrito na frase", () => {
    expect(prepararEnvio("envia isso para rh@empresa.com", { ultima }, cs, null).acao?.itens[0].dados.para).toBe("rh@empresa.com");
  });
  it("WhatsApp abre com o texto", () => {
    const r = prepararEnvio("manda isso pelo whatsapp para o Igor", { ultima }, cs, null);
    expect(r.link?.url).toMatch(/^https:\/\/wa\.me\/5571999991234\?text=/);
  });
  it("sem e-mail / sem resultado", () => {
    expect(prepararEnvio("manda isso para a Lorena", { ultima }, cs, null).texto).toContain("sem e-mail");
    expect(prepararEnvio("manda isso para o Igor", {}, cs, null).texto).toContain("Enviar o quê");
  });
});
