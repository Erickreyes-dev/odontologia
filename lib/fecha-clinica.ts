import { addDays, addMonths, differenceInCalendarDays, differenceInMonths, differenceInYears, format, isValid, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

/**
 * Fechas de la clínica como texto: el día es "2026-12-23" y la hora "14:30", siempre en la zona de la clínica.
 * Así el servidor y el navegador muestran lo mismo aunque estén en zonas distintas.
 */
export const diaEnZona = (fecha: Date | string, zona: string) => formatInTimeZone(fecha, zona, "yyyy-MM-dd");
export const horaEnZona = (fecha: Date | string, zona: string) => formatInTimeZone(fecha, zona, "HH:mm");
export const instante = (dia: string, hora: string, zona: string) => fromZonedTime(`${dia}T${hora}`, zona);
export const rangoDeDias = (desde: string, hasta: string, zona: string) => ({
  gte: instante(desde, "00:00:00.000", zona),
  lte: instante(hasta, "23:59:59.999", zona),
});

export const esDia = (valor: unknown): valor is string =>
  typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor) && isValid(parseISO(valor));

export const sumarDias = (dia: string, dias: number) => format(addDays(parseISO(dia), dias), "yyyy-MM-dd");
export const sumarMeses = (dia: string, meses: number) => format(addMonths(parseISO(dia), meses), "yyyy-MM-dd");
/** Días que pasaron desde `desde` hasta `hasta`. Negativo si todavía falta. */
export const diasEntre = (desde: string, hasta: string) => differenceInCalendarDays(parseISO(hasta), parseISO(desde));

/** Edad en un día dado. Antes de los 2 años se dice en meses, y en el primer mes, en días. */
export function edadTexto(nacimiento: string, dia: string) {
  const anios = differenceInYears(parseISO(dia), parseISO(nacimiento));
  const meses = differenceInMonths(parseISO(dia), parseISO(nacimiento));
  const [cantidad, uno, varios] = anios >= 2 ? [anios, "año", "años"] : meses >= 1 ? [meses, "mes", "meses"] : [Math.max(0, diasEntre(nacimiento, dia)), "día", "días"];
  return `${cantidad} ${cantidad === 1 ? uno : varios}`;
}

/** Día en palabras: `textoDia("2026-12-23", "EEEE d 'de' MMMM")` → "miércoles 23 de diciembre". */
export const textoDia = (dia: string, patron: string) => format(parseISO(dia), patron, { locale: es });
export const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

export const aMinutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
export const aHora = (minutos: number) =>
  `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;

/** "14:30" → "2:30 p. m." */
export function hora12(hora: string) {
  const horas = Number(hora.slice(0, 2));
  return `${horas % 12 || 12}:${hora.slice(3, 5)} ${horas < 12 ? "a. m." : "p. m."}`;
}
