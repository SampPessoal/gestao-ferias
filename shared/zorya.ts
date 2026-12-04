// Utilidades da integração com o Zorya (controle de ponto) — usadas pelo servidor e pelas telas.

export const ORIGENS_ZORYA: Record<number, string> = {
  1: "Sistema web",
  2: "App (online)",
  3: "App (offline)",
  4: "Lançamento manual",
  5: "Registro rápido (online)",
  6: "Registro rápido (offline)",
  7: "Importação AFD",
  8: "Importação AFDT",
  9: "Biometria facial (online)",
  10: "Biometria facial (offline)",
  11: "Desktop (online)",
  12: "Desktop (offline)",
};
export const rotuloOrigem = (o: number) => ORIGENS_ZORYA[o] ?? `Origem ${o}`;

/**
 * Separa "datahora" do Zorya em data (YYYY-MM-DD) e hora (HH:MM).
 * Aceita "2024-01-15 08:01:23", "2024-01-15T08:01:23(-03:00|Z)" e "15/01/2024 08:01".
 * Quando vem fuso explícito, converte para o horário da Bahia.
 */
export function separarDataHora(datahora: string): { data: string; hora: string } {
  const s = String(datahora ?? "").trim();
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})[ T]?(\d{2}):(\d{2})/);
  if (br) return { data: `${br[3]}-${br[2]}-${br[1]}`, hora: `${br[4]}:${br[5]}` };
  const temFuso = /([+-]\d{2}:?\d{2}|Z)$/.test(s);
  if (temFuso) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      const data = d.toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
      const hora = d.toLocaleTimeString("pt-BR", { timeZone: "America/Bahia", hour: "2-digit", minute: "2-digit" });
      return { data, hora };
    }
  }
  const iso = s.match(/^(\d{4})-?(\d{2})-?(\d{2})[ T]?(\d{2}):?(\d{2})?/);
  if (iso) return { data: `${iso[1]}-${iso[2]}-${iso[3]}`, hora: `${iso[4]}:${iso[5] ?? "00"}` };
  return { data: s.slice(0, 10), hora: s.slice(11, 16) };
}

export const dataBR = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const diaSemana = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? "" : DIAS[d.getDay()];
};

/** Minutos trabalhados no dia somando pares entrada/saída (1ª–2ª, 3ª–4ª...). Null se o número de marcações for ímpar. */
export function minutosTrabalhados(horas: string[]): number | null {
  if (horas.length === 0 || horas.length % 2 !== 0) return null;
  const min = horas.map((h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)));
  let total = 0;
  for (let i = 0; i < min.length; i += 2) total += Math.max(0, min[i + 1] - min[i]);
  return total;
}
export const formatarMinutos = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
