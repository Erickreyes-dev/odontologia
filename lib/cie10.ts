import * as z from "zod";
import { LISTA_CIE10 } from "@/lib/cie10-lista";
import { simple } from "@/lib/examenes";

export type Diagnostico = { codigo: string; nombre: string };

export const MAXIMO_DIAGNOSTICOS = 10;

const CIE10: Diagnostico[] = LISTA_CIE10.trim().split("\n").map((linea) => {
  const [codigo, nombre] = linea.trim().split("|");
  return { codigo, nombre };
});
const NOMBRES = new Map(CIE10.map(({ codigo, nombre }) => [codigo, nombre]));

/** Como se dice en la consulta, cuando el nombre de la lista es otro. */
const TAMBIEN: Record<string, string> = {
  A09: "diarrea",
  "B82.9": "parasitos lombrices",
  "E11.9": "dm2 azucar",
  E11: "dm2 azucar",
  "E78.5": "dislipidemia",
  "F32.9": "depresion",
  "G51.0": "paralisis facial",
  I10: "hta presion alta",
  "I21.9": "iam ataque corazon",
  I64: "acv derrame",
  J00: "gripe catarro",
  "J06.9": "ira gripe",
  "J11.1": "gripe",
  "K64.9": "almorranas",
  "M54.5": "lumbalgia",
  "N39.0": "itu ivu infeccion urinaria orina",
};

const BUSCABLES = CIE10.map((diagnostico) => ({
  diagnostico,
  // También sin el punto: "e119" encuentra E11.9.
  texto: simple(`${diagnostico.codigo} ${diagnostico.codigo.replace(".", "")} ${diagnostico.nombre} ${TAMBIEN[diagnostico.codigo] ?? ""}`),
  nombre: simple(diagnostico.nombre),
}));

export function buscarDiagnosticos(busqueda: string, maximo = 8): Diagnostico[] {
  const palabras = simple(busqueda).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return [];
  // Primero lo que empieza como se escribió, y entre iguales el nombre más corto, que es el más general.
  const lugar = ({ texto, nombre }: (typeof BUSCABLES)[number]) => (texto.startsWith(palabras[0]) || nombre.startsWith(palabras.join(" ")) ? 0 : ` ${texto}`.includes(` ${palabras[0]}`) ? 1 : 2);
  return BUSCABLES.filter(({ texto }) => palabras.every((palabra) => texto.includes(palabra)))
    .sort((a, b) => lugar(a) - lugar(b) || a.nombre.length - b.nombre.length)
    .slice(0, maximo)
    .map(({ diagnostico }) => diagnostico);
}

/** E11.9 y E11.2 son la misma enfermedad: E11. */
export const categoriaDe = (codigo: string) => codigo.slice(0, 3);
export const nombreDeCodigo = (codigo: string) => NOMBRES.get(codigo) ?? null;

/** Un código de la lista lleva siempre su nombre. Uno que no está, el que escribió el médico. */
export const diagnosticoSchema = z
  .object({
    codigo: z.string().trim().toUpperCase().regex(/^[A-Z]\d{2}(\.\d{1,2})?$/, "Escribe el código como en la CIE-10, por ejemplo E11.9."),
    nombre: z.string().trim().min(2, "Escribe el nombre del diagnóstico.").max(160, "El nombre del diagnóstico es muy largo."),
  })
  .transform(({ codigo, nombre }): Diagnostico => ({ codigo, nombre: NOMBRES.get(codigo) ?? nombre }));
