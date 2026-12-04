// Colaboradores que não comemoram aniversário (por religião): não se faz card nem homenagem.
// Para incluir outra pessoa, acrescente o id do cadastro aqui.
export const NAO_COMEMORA: Record<number, string> = {
  136: "ELTON ALMEIDA DE JESUS",
  149: "NEILTON COSTA MAIA",
};
export const naoComemora = (id: number | null | undefined) => id != null && id in NAO_COMEMORA;
export const AVISO_NAO_COMEMORA = "Não comemora aniversário (religião): não fazer card nem homenagem.";
