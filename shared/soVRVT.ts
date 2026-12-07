// Pessoas que só recebem VR/VT: aparecem na Planilha VR/VT, em Benefícios (valores de VR/VT) e no cadastro,
// mas não entram em Exames Periódicos, Seguro de Vida, Férias nem na conferência de cadastro.
// Para incluir outra pessoa, acrescente o id do cadastro aqui.
export const SO_VRVT: Record<number, string> = {
  180001: "KAYLA DA HORA FALCÃO",
};
export const soVRVT = (id: number | null | undefined) => id != null && id in SO_VRVT;
export const AVISO_SO_VRVT = "Só recebe VR/VT: fica fora de exames, seguro de vida e férias.";
