import * as z from "zod";

const LIBRAS_POR_KILO = 2.2046226218;
export const aLibras = (kilos: number) => kilos * LIBRAS_POR_KILO;
export const aKilos = (libras: number) => libras / LIBRAS_POR_KILO;

/** Los límites solo atrapan errores al escribir, como una talla en metros. No dicen si un valor es normal. */
const medida = (nombre: string, minimo: number, maximo: number, ayuda = "") =>
  z
    .number({ invalid_type_error: `${nombre}: escribe solo un número.` })
    .min(minimo, `${nombre}: revisa el número.${ayuda}`)
    .max(maximo, `${nombre}: revisa el número.${ayuda}`)
    .nullable()
    .optional();
const entera = (nombre: string, minimo: number, maximo: number) =>
  z
    .number({ invalid_type_error: `${nombre}: escribe solo un número.` })
    .int(`${nombre}: va sin decimales.`)
    .min(minimo, `${nombre}: revisa el número.`)
    .max(maximo, `${nombre}: revisa el número.`)
    .nullable()
    .optional();

export const signosVitalesCampos = {
  presionSistolica: entera("Presión", 30, 320),
  presionDiastolica: entera("Presión", 10, 220),
  frecuenciaCardiaca: entera("Pulso", 10, 350),
  frecuenciaRespiratoria: entera("Respiraciones", 3, 150),
  temperatura: medida("Temperatura", 25, 46, " Va en grados centígrados."),
  saturacion: entera("Oxígeno", 20, 100),
  pesoKg: medida("Peso", 0.2, 600),
  tallaCm: medida("Talla", 20, 260, " Va en centímetros, por ejemplo 170."),
  perimetroCefalicoCm: medida("Perímetro cefálico", 20, 70, " Va en centímetros."),
};

export const SIGNOS = Object.keys(signosVitalesCampos) as (keyof SignosVitales)[];

export type SignosVitales = {
  presionSistolica: number | null;
  presionDiastolica: number | null;
  frecuenciaCardiaca: number | null;
  frecuenciaRespiratoria: number | null;
  temperatura: number | null;
  saturacion: number | null;
  pesoKg: number | null;
  tallaCm: number | null;
  perimetroCefalicoCm: number | null;
};

/** De la base de datos, donde los decimales no son números, a números normales. */
export const leerSignos = (fila: { [K in keyof SignosVitales]: unknown }): SignosVitales =>
  Object.fromEntries(SIGNOS.map((campo) => [campo, fila[campo] === null || fila[campo] === undefined ? null : Number(fila[campo])])) as SignosVitales;

export const tieneSignos = (signos: Partial<SignosVitales> | null | undefined) => SIGNOS.some((campo) => signos?.[campo] !== null && signos?.[campo] !== undefined);

export const unDecimal = (valor: number) => String(Math.round(valor * 10) / 10);

export function masaCorporal(pesoKg?: number | null, tallaCm?: number | null) {
  return pesoKg && tallaCm ? unDecimal(pesoKg / (tallaCm / 100) ** 2) : null;
}

/** Cada signo con su nombre y su unidad, solo los que se tomaron. */
export function describirSignos(signos: SignosVitales): [nombre: string, valor: string][] {
  const { presionSistolica: alta, presionDiastolica: baja, pesoKg, tallaCm } = signos;
  const imc = masaCorporal(pesoKg, tallaCm);
  return (
    [
      ["Presión", alta && baja ? `${alta}/${baja}` : null],
      ["Pulso", signos.frecuenciaCardiaca && `${signos.frecuenciaCardiaca} por minuto`],
      ["Respiraciones", signos.frecuenciaRespiratoria && `${signos.frecuenciaRespiratoria} por minuto`],
      ["Temperatura", signos.temperatura && `${unDecimal(signos.temperatura)} °C`],
      ["Oxígeno", signos.saturacion && `${signos.saturacion} %`],
      ["Peso", pesoKg && `${unDecimal(pesoKg)} kg (${unDecimal(aLibras(pesoKg))} lb)`],
      ["Talla", tallaCm && `${unDecimal(tallaCm)} cm`],
      ["IMC", imc],
      ["Perímetro cefálico", signos.perimetroCefalicoCm && `${unDecimal(signos.perimetroCefalicoCm)} cm`],
    ] as [string, string | null][]
  ).filter((par): par is [string, string] => Boolean(par[1]));
}
