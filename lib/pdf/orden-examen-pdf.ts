"use client";

import { esDeImagen, porGrupo, sugerirIndicaciones, type Examen, type OrdenExamenGuardada } from "@/lib/examenes";
import { textoDia } from "@/lib/fecha-clinica";
import { crearHojaMedica, MARGEN, nombreDeArchivo, type PacientePDF } from "@/lib/pdf/hoja-medica";
import type { Membrete } from "@/lib/recetas-datos";

type Hoja = Awaited<ReturnType<typeof crearHojaMedica>>;

/** Los exámenes de un grupo en dos columnas, cada uno con su casilla marcada. */
function escribirGrupo(hoja: Hoja, grupo: string, examenes: Examen[]) {
  const { doc } = hoja;
  const columna = hoja.util / 2;
  hoja.reservar(14);
  hoja.escribir(grupo, { tamano: 11, negrita: true, despues: 1.5 });
  for (let indice = 0; indice < examenes.length; indice += 2) {
    hoja.letra(11);
    const celdas = examenes.slice(indice, indice + 2).map(({ nombre }) => doc.splitTextToSize(nombre, columna - 10) as string[]);
    const altura = Math.max(...celdas.map((lineas) => lineas.length)) * 5;
    hoja.reservar(altura + 1);
    hoja.letra(11);
    celdas.forEach((lineas, lugar) => {
      const x = MARGEN + lugar * columna;
      const base = hoja.altura() + 4;
      doc.setDrawColor(60);
      doc.setLineWidth(0.3);
      doc.rect(x, base - 3.1, 3.4, 3.4);
      doc.line(x + 0.7, base - 1.4, x + 1.5, base - 0.5);
      doc.line(x + 1.5, base - 0.5, x + 2.9, base - 2.6);
      doc.setLineWidth(0.2);
      lineas.forEach((linea, renglon) => doc.text(linea, x + 6, base + renglon * 5));
    });
    hoja.bajar(altura + 1);
  }
  hoja.bajar(3);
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
    hoja.empezar(titulo, textoDia(orden.dia, "d 'de' MMMM 'de' yyyy"));
    if (orden.motivo) hoja.escribir(`Motivo: ${orden.motivo}`);
    hoja.bajar(6);
    for (const [grupo, suyos] of porGrupo(examenes)) escribirGrupo(hoja, grupo, suyos);
    if (suyas) {
      hoja.reservar(14);
      hoja.escribir("Indicaciones", { negrita: true, despues: 0.5 });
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
