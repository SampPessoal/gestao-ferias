// Admissão digital: o RH manda um link e o novo colaborador preenche os dados e manda as fotos dos documentos
// pelo celular. Depois o RH confere e cria o cadastro (com a ficha de registro pronta para imprimir).

export type CampoAdmissao = { chave: string; rotulo: string; tipo: "texto" | "data" | "cpf" | "email" | "telefone" | "cep" | "opcao"; obrigatorio?: boolean; opcoes?: { valor: string; rotulo: string }[]; dica?: string; max?: number };
export type EtapaAdmissao = { id: string; titulo: string; campos: CampoAdmissao[] };

const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"].map((u) => ({ valor: u, rotulo: u }));

export const ETAPAS_ADMISSAO: EtapaAdmissao[] = [
  { id: "pessoal", titulo: "Seus dados", campos: [
    { chave: "nome", rotulo: "Nome completo", tipo: "texto", obrigatorio: true, max: 150 },
    { chave: "cpf", rotulo: "CPF", tipo: "cpf", obrigatorio: true },
    { chave: "dataNascimento", rotulo: "Data de nascimento", tipo: "data", obrigatorio: true },
    { chave: "sexo", rotulo: "Sexo", tipo: "opcao", obrigatorio: true, opcoes: [{ valor: "masculino", rotulo: "Masculino" }, { valor: "feminino", rotulo: "Feminino" }, { valor: "outro", rotulo: "Outro" }] },
    { chave: "estadoCivil", rotulo: "Estado civil", tipo: "opcao", obrigatorio: true, opcoes: [
      { valor: "solteiro", rotulo: "Solteiro(a)" }, { valor: "casado", rotulo: "Casado(a)" }, { valor: "uniao_estavel", rotulo: "União estável" },
      { valor: "divorciado", rotulo: "Divorciado(a)" }, { valor: "viuvo", rotulo: "Viúvo(a)" }, { valor: "outro", rotulo: "Outro" }] },
    { chave: "raca", rotulo: "Raça / cor", tipo: "opcao", opcoes: [
      { valor: "preta", rotulo: "Preta" }, { valor: "branca", rotulo: "Branca" }, { valor: "parda", rotulo: "Parda" }, { valor: "amarela", rotulo: "Amarela" }, { valor: "indigena", rotulo: "Indígena" }] },
    { chave: "nacionalidade", rotulo: "Nacionalidade", tipo: "texto", max: 100, dica: "Ex.: Brasileira" },
    { chave: "naturalidade", rotulo: "Cidade onde nasceu", tipo: "texto", obrigatorio: true, max: 100 },
    { chave: "estado", rotulo: "UF onde nasceu", tipo: "opcao", obrigatorio: true, opcoes: UFS },
    { chave: "nomeMae", rotulo: "Nome da mãe", tipo: "texto", obrigatorio: true, max: 200 },
    { chave: "nomePai", rotulo: "Nome do pai", tipo: "texto", max: 200 },
    { chave: "grauInstrucao", rotulo: "Escolaridade", tipo: "opcao", opcoes: [
      { valor: "ensino_medio", rotulo: "Ensino médio" }, { valor: "graduacao", rotulo: "Graduação" }, { valor: "pos_graduacao", rotulo: "Pós-graduação" }, { valor: "mestrado", rotulo: "Mestrado" }] },
  ] },
  { id: "contato", titulo: "Contato e endereço", campos: [
    { chave: "celular", rotulo: "Celular (WhatsApp)", tipo: "telefone", obrigatorio: true },
    { chave: "emailPessoal", rotulo: "E-mail", tipo: "email", obrigatorio: true },
    { chave: "enderecoCep", rotulo: "CEP", tipo: "cep", obrigatorio: true, dica: "Digite o CEP que o endereço se preenche sozinho" },
    { chave: "enderecoLogradouro", rotulo: "Rua / avenida", tipo: "texto", obrigatorio: true, max: 200 },
    { chave: "enderecoNumero", rotulo: "Número", tipo: "texto", obrigatorio: true, max: 20, dica: "O CEP não traz o número da casa. Sem número, escreva S/N" },
    { chave: "enderecoComplemento", rotulo: "Complemento", tipo: "texto", max: 100 },
    { chave: "enderecoBairro", rotulo: "Bairro", tipo: "texto", obrigatorio: true, max: 100 },
    { chave: "enderecoCidade", rotulo: "Cidade", tipo: "texto", obrigatorio: true, max: 100 },
    { chave: "enderecoEstado", rotulo: "UF", tipo: "opcao", obrigatorio: true, opcoes: UFS },
    { chave: "enderecoPais", rotulo: "País", tipo: "texto", max: 60 },
    { chave: "contatoEmergenciaNome", rotulo: "Contato de emergência — nome", tipo: "texto", obrigatorio: true, max: 200 },
    { chave: "contatoEmergenciaTelefone", rotulo: "Contato de emergência — telefone", tipo: "telefone", obrigatorio: true },
  ] },
  { id: "documentos", titulo: "Números dos documentos", campos: [
    { chave: "rg", rotulo: "RG", tipo: "texto", obrigatorio: true, max: 20 },
    { chave: "rgOrgaoExpedidor", rotulo: "Órgão expedidor do RG", tipo: "texto", obrigatorio: true, max: 20, dica: "Ex.: SSP/BA" },
    { chave: "rgExpedicao", rotulo: "Data de expedição do RG", tipo: "data" },
    { chave: "pis", rotulo: "PIS / NIS", tipo: "texto", max: 20, dica: "Está na carteira de trabalho digital" },
    { chave: "ctpsNumero", rotulo: "Carteira de trabalho — número", tipo: "texto", max: 20, dica: "Na CTPS digital é o número do CPF" },
    { chave: "ctpsSerie", rotulo: "Carteira de trabalho — série", tipo: "texto", max: 20 },
    { chave: "ctpsUf", rotulo: "Carteira de trabalho — UF", tipo: "opcao", opcoes: UFS },
    { chave: "tituloEleitor", rotulo: "Título de eleitor", tipo: "texto", max: 20 },
    { chave: "zonaEleitoral", rotulo: "Zona", tipo: "texto", max: 10 },
    { chave: "secaoEleitoral", rotulo: "Seção", tipo: "texto", max: 10 },
  ] },
  { id: "banco", titulo: "Conta para pagamento", campos: [
    { chave: "bancoNome", rotulo: "Banco", tipo: "texto", obrigatorio: true, max: 100, dica: "Ex.: Bradesco, Caixa, Nubank" },
    { chave: "bancoAgencia", rotulo: "Agência", tipo: "texto", obrigatorio: true, max: 20 },
    { chave: "bancoConta", rotulo: "Conta (com dígito)", tipo: "texto", obrigatorio: true, max: 30 },
    { chave: "bancoTipoConta", rotulo: "Tipo de conta", tipo: "opcao", obrigatorio: true, opcoes: [{ valor: "corrente", rotulo: "Corrente" }, { valor: "poupanca", rotulo: "Poupança" }] },
    { chave: "bancoTipoChavePix", rotulo: "Tipo da chave PIX", tipo: "opcao", opcoes: [
      { valor: "cpf", rotulo: "CPF" }, { valor: "email", rotulo: "E-mail" }, { valor: "telefone", rotulo: "Telefone" }, { valor: "aleatoria", rotulo: "Aleatória" }, { valor: "nao_tem", rotulo: "Não tenho" }] },
    { chave: "bancoChavePix", rotulo: "Chave PIX", tipo: "texto", max: 150 },
  ] },
];
export const CAMPOS_ADMISSAO = ETAPAS_ADMISSAO.flatMap((e) => e.campos);

export type DocAdmissao = { tipo: string; rotulo: string; obrigatorio?: boolean | ((d: Record<string, string>) => boolean); dica?: string; camera?: boolean };
export const DOCS_ADMISSAO: DocAdmissao[] = [
  { tipo: "foto3x4", rotulo: "Foto 3x4 do rosto (tirada agora pela câmera)", obrigatorio: true, camera: true, dica: "De frente, sem óculos escuros e sem boné, num lugar claro" },
  { tipo: "rgFrente", rotulo: "RG — frente", obrigatorio: true },
  { tipo: "rgVerso", rotulo: "RG — verso", obrigatorio: true },
  { tipo: "cpfDoc", rotulo: "CPF", dica: "Só se o número do CPF não estiver no RG" },
  { tipo: "comprovanteResidencia", rotulo: "Comprovante de residência (últimos 3 meses)", obrigatorio: true },
  { tipo: "ctps", rotulo: "Carteira de trabalho (print da CTPS digital com seus dados)", obrigatorio: true },
  { tipo: "tituloEleitor", rotulo: "Título de eleitor", dica: "Pode ser o print do e-Título" },
  { tipo: "reservista", rotulo: "Certificado de reservista", obrigatorio: (d) => d.sexo === "masculino", dica: "Homens de 18 a 45 anos" },
  { tipo: "escolaridade", rotulo: "Comprovante de escolaridade (diploma ou declaração)" },
  { tipo: "comprovanteMatricula", rotulo: "Comprovante de matrícula", dica: "Se você estiver estudando (faculdade, curso técnico, escola)" },
  { tipo: "certidaoCasamento", rotulo: "Certidão de casamento ou declaração de união estável", obrigatorio: (d) => d.estadoCivil === "casado" || d.estadoCivil === "uniao_estavel" },
  { tipo: "certidaoFilhos", rotulo: "Certidão de nascimento dos filhos menores de 14 anos" },
  { tipo: "vacinaFilhos", rotulo: "Cartão de vacina dos filhos menores de 7 anos" },
  { tipo: "comprovanteBancario", rotulo: "Comprovante da conta bancária (print do app com agência e conta)" },
  { tipo: "cnh", rotulo: "CNH (se tiver)" },
];
export const docObrigatorio = (d: DocAdmissao, dados: Record<string, string>) => (typeof d.obrigatorio === "function" ? d.obrigatorio(dados) : !!d.obrigatorio);

export type DependenteAdmissao = { nome: string; parentesco: "conjuge" | "filho" | "filha" | "enteado" | "outro"; dataNascimento: string | null; cpf: string | null };

export const so = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
export function cpfValido(c: string | null | undefined): boolean {
  const d = so(c);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/** O que ainda falta para o candidato enviar (campos obrigatórios, CPF válido e documentos obrigatórios). */
export function pendenciasAdmissao(dados: Record<string, string>, docs: Record<string, unknown>): string[] {
  const falta: string[] = [];
  for (const c of CAMPOS_ADMISSAO) if (c.obrigatorio && !(dados[c.chave] ?? "").trim()) falta.push(c.rotulo);
  if ((dados.cpf ?? "").trim() && !cpfValido(dados.cpf)) falta.push("CPF válido");
  for (const d of DOCS_ADMISSAO) if (docObrigatorio(d, dados) && !docs[d.tipo]) falta.push(`Foto: ${d.rotulo.replace(/\s*\(.*\)$/, "")}`);
  return falta;
}

export const STATUS_ADMISSAO = {
  aguardando: "Link enviado",
  preenchendo: "Preenchendo",
  enviado: "Enviado — conferir",
  concluido: "Cadastrado",
  cancelado: "Cancelado",
} as const;
export type StatusAdmissao = keyof typeof STATUS_ADMISSAO;
