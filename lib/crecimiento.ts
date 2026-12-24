import { PATRONES } from "@/lib/crecimiento-oms";
import { diasEntre } from "@/lib/fecha-clinica";
import type { SignosVitales } from "@/lib/signos-vitales";

export type Medida = keyof typeof PATRONES;
export type Sexo = "Masculino" | "Femenino";
export type PuntoCrecimiento = { dia: string; mes: number; valor: number; percentil: number };

export const MEDIDAS: Record<Medida, { nombre: string; unidad: string; hasta: number; leer: (signos: SignosVitales) => number | null }> = {
  peso: { nombre: "Peso", unidad: "kg", hasta: 120, leer: (signos) => signos.pesoKg },
  talla: { nombre: "Talla", unidad: "cm", hasta: 228, leer: (signos) => signos.tallaCm },
  imc: { nombre: "Masa corporal", unidad: "", hasta: 228, leer: ({ pesoKg, tallaCm }) => (pesoKg && tallaCm ? pesoKg / (tallaCm / 100) ** 2 : null) },
  cabeza: { nombre: "Perímetro cefálico", unidad: "cm", hasta: 60, leer: (signos) => signos.perimetroCefalicoCm },
};

/** Las curvas que se dibujan. El número es el percentil y `z`, su distancia de la mediana. */
export const CURVAS = [
  { percentil: 97, z: 1.8808 },
  { percentil: 85, z: 1.0364 },
  { percentil: 50, z: 0 },
  { percentil: 15, z: -1.0364 },
  { percentil: 3, z: -1.8808 },
];

export const edadEnMeses = (nacimiento: string, dia: string) => diasEntre(nacimiento, dia) / 30.4375;

/** L, M y S a una edad, entre los dos meses de la tabla que la rodean. */
function patron(medida: Medida, sexo: Sexo, mes: number) {
  const tabla = PATRONES[medida][sexo];
  const siguiente = tabla.findIndex((fila) => fila[0] >= mes);
  if (siguiente < 0 || mes < 0) return null;
  const b = tabla[siguiente];
  const a = tabla[Math.max(0, siguiente - 1)];
  const parte = b[0] === a[0] ? 0 : (mes - a[0]) / (b[0] - a[0]);
  const [l, m, s] = [1, 2, 3].map((campo) => a[campo] + (b[campo] - a[campo]) * parte);
  return { l, m, s };
}

const valorEn = ({ l, m, s }: { l: number; m: number; s: number }, z: number) => (Math.abs(l) < 1e-6 ? m * Math.exp(s * z) : m * (1 + l * s * z) ** (1 / l));

/** Área bajo la curva normal hasta `z` (Abramowitz y Stegun 26.2.17). */
function normal(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const cola = (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - cola : cola;
}

export function percentilDe(medida: Medida, sexo: Sexo, mes: number, valor: number) {
  const fila = patron(medida, sexo, mes);
  if (!fila) return null;
  const { l, m, s } = fila;
  return normal(Math.abs(l) < 1e-6 ? Math.log(valor / m) / s : ((valor / m) ** l - 1) / (l * s)) * 100;
}

export const textoPercentil = (percentil: number) => (percentil < 1 ? "menos de 1" : percentil > 99 ? "más de 99" : String(Math.round(percentil)));

export function curva(medida: Medida, sexo: Sexo, z: number, desde: number, hasta: number): [mes: number, valor: number][] {
  const meses = [desde, ...PATRONES[medida][sexo].map((fila) => fila[0]).filter((mes) => mes > desde && mes < hasta), hasta];
  return meses.flatMap((mes): [number, number][] => {
    const fila = patron(medida, sexo, mes);
    return fila ? [[mes, valorEn(fila, z)]] : [];
  });
}

/** Lo medido en cada visita, del más antiguo al más reciente. */
export function puntosDe(medida: Medida, sexo: Sexo, nacimiento: string, visitas: { dia: string; signos: SignosVitales }[]): PuntoCrecimiento[] {
  return visitas
    .flatMap(({ dia, signos }) => {
      const valor = MEDIDAS[medida].leer(signos);
      const mes = edadEnMeses(nacimiento, dia);
      const percentil = valor === null ? null : percentilDe(medida, sexo, mes, valor);
      return valor === null || percentil === null ? [] : [{ dia, mes, valor, percentil }];
    })
    .sort((a, b) => a.mes - b.mes);
}
