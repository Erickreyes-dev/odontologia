"use client";

import { esDeImagen, porGrupo, sugerirIndicaciones, type Examen, type OrdenExamenGuardada } from "@/lib/examenes";
import { textoDia } from "@/lib/fecha-clinica";
import { crearHojaMedica, MARCA, MARGEN, nombreDeArchivo, type PacientePDF } from "@/lib/pdf/hoja-medica";
import type { Membrete } from "@/lib/recetas-datos";

type Hoja = Awaited<ReturnType<typeof crearHojaMedica>>;

/** Ancho de la columna con el nombre del grupo. */
const COLUMNA_GRUPO = 46;

/** Un grupo por fila: su nombre a la izquierda y sus exámenes a la derecha en dos columnas, cada uno con su casilla marcada. */
function escribirGrupo(hoja: Hoja, grupo: string, examenes: Examen[]) {
  const { doc } = hoja;
  const inicio = MARGEN + COLUMNA_GRUPO;
  const columna = (hoja.util - COLUMNA_GRUPO) / 2;
  hoja.letra(10.5, true, MARCA);
  const nombre = doc.splitTextToSize(grupo, COLUMNA_GRUPO - 5) as string[];
  const altoNombre = nombre.length * 5;
  hoja.reservar(altoNombre + 5);
  if (hoja.altura() > MARGEN) hoja.linea(MARGEN, hoja.altura(), MARGEN + hoja.util, hoja.altura());
  hoja.bajar(2.5);
  let arriba = hoja.altura();
  let pagina = doc.getNumberOfPages();
  const escribirNombre = () => {
    hoja.letra(10.5, true, MARCA);
    nombre.forEach((linea, renglon) => doc.text(linea, MARGEN, arriba + 4 + renglon * 5));
  };
  escribirNombre();

  for (let indice = 0; indice < examenes.length; indice += 2) {
    hoja.letra(10.5);
    const celdas = examenes.slice(indice, indice + 2).map((examen) => doc.splitTextToSize(examen.nombre, columna - 9) as string[]);
    const altura = Math.max(...celdas.map((lineas) => lineas.length)) * 5;
    hoja.reservar(altura + 1);
    // Si el grupo sigue en otra hoja, su nombre se repite.
    if (doc.getNumberOfPages() !== pagina) {
      pagina = doc.getNumberOfPages();
      arriba = hoja.altura();
      escribirNombre();
    }
    hoja.letra(10.5);
    celdas.forEach((lineas, lugar) => {
      const x = inicio + lugar * columna;
      const base = hoja.altura() + 4;
      doc.setDrawColor(...MARCA);
      doc.setLineWidth(0.35);
      doc.roundedRect(x, base - 3.1, 3.4, 3.4, 0.6, 0.6);
      doc.line(x + 0.7, base - 1.4, x + 1.5, base - 0.5);
      doc.line(x + 1.5, base - 0.5, x + 2.9, base - 2.6);
      lineas.forEach((linea, renglon) => doc.text(linea, x + 5.5, base + renglon * 5));
    });
    hoja.bajar(altura + 1);
  }
  // Un nombre de grupo de dos renglones puede ser más alto que sus exámenes.
  hoja.bajar(Math.max(0, arriba + altoNombre - hoja.altura()));
  hoja.bajar(2);
}

export async function crearOrdenExamenPDF(orden: OrdenExamenGuardada, paciente: PacientePDF, clinica: Membrete) {
  const hoja = await crearHojaMedica(paciente, clinica);
  const indicaciones = orden.indicaciones ?? "";
  // El ayuno o la muestra de orina son para el laboratorio: en la hoja del ultrasonido confunden.
  const delLaboratorio = new Set(sugerirIndicaciones(orden.examenes));
  const partes: [titulo: string, examenes: Examen[], indicaciones: string][] = [
    ["Orden de exámenes de laboratorio", orden.examenes.filter((examen) => !esDeImagen(examen)), indicaciones],
    ["Orden de estudios", orden.examenes.filter(esDeImagen), indicaciones.split("\n").filter((linea) => !delLaboratorio.has(linea.trim())).join("\n").trim()],
  ];
  for (const [titulo, examenes, suyas] of partes) {
    if (examenes.length === 0) continue;
    hoja.empezar(titulo, textoDia(orden.dia, "d 'de' MMMM 'de' yyyy"), { datos: orden.motivo ? [{ etiqueta: "Motivo", valor: orden.motivo }] : [] });
    for (const [grupo, suyos] of porGrupo(examenes)) escribirGrupo(hoja, grupo, suyos);
    if (suyas) {
      hoja.bajar(4);
      hoja.seccion("Indicaciones");
      hoja.escribir(suyas);
    }
    hoja.firmar(orden);
  }
  hoja.numerar();
  return hoja.doc;
}

export async function descargarOrdenExamen(orden: OrdenExamenGuardada, paciente: PacientePDF, clinica: Membrete) {
  const doc = await crearOrdenExamenPDF(orden, paciente, clinica);
  doc.save(nombreDeArchivo("examenes", paciente.nombre, orden.dia));
}
