// Tipos de documento guardados na ficha do colaborador (aba Documentos).
// Os mesmos da admissão digital (vêm prontos quando o RH efetiva a admissão) + alguns do dia a dia do RH.
import { DOCS_ADMISSAO } from "./admissaoDigital";

export type TipoDocColab = { tipo: string; rotulo: string; grupo: "pessoais" | "admissao" | "familia" | "rh" };

const GRUPO: Record<string, TipoDocColab["grupo"]> = {
  foto3x4: "pessoais", rgFrente: "pessoais", rgVerso: "pessoais", cpfDoc: "pessoais", tituloEleitor: "pessoais", cnh: "pessoais",
  reservista: "pessoais", comprovanteResidencia: "pessoais", escolaridade: "pessoais", comprovanteMatricula: "pessoais",
  ctps: "admissao", comprovanteBancario: "admissao",
  certidaoCasamento: "familia", certidaoFilhos: "familia", vacinaFilhos: "familia",
};

export const TIPOS_DOC_COLAB: TipoDocColab[] = [
  ...DOCS_ADMISSAO.map((d) => ({ tipo: d.tipo, rotulo: d.rotulo.replace(/\s*\(.*\)$/, ""), grupo: GRUPO[d.tipo] ?? "pessoais" })),
  { tipo: "contrato", rotulo: "Contrato de trabalho", grupo: "rh" },
  { tipo: "asoAdmissional", rotulo: "ASO admissional", grupo: "rh" },
  { tipo: "outro", rotulo: "Outro documento", grupo: "rh" },
];

export const GRUPOS_DOC_COLAB: { id: TipoDocColab["grupo"]; titulo: string }[] = [
  { id: "pessoais", titulo: "Documentos pessoais" },
  { id: "admissao", titulo: "Admissão" },
  { id: "familia", titulo: "Família" },
  { id: "rh", titulo: "Do RH" },
];

export const rotuloDocColab = (tipo: string) => TIPOS_DOC_COLAB.find((t) => t.tipo === tipo)?.rotulo ?? "Documento";
