"use client";

import { textoDia } from "@/lib/fecha-clinica";
import { crearHojaMedica, nombreDeArchivo, type PacientePDF } from "@/lib/pdf/hoja-medica";
import type { Membrete } from "@/lib/recetas-datos";
import type { ReferenciaGuardada } from "@/lib/referencias";

export async function crearReferenciaPDF(referencia: ReferenciaGuardada, paciente: PacientePDF, clinica: Membrete) {
  const hoja = await crearHojaMedica(paciente, clinica);
  hoja.empezar(referencia.urgente ? "Referencia médica: URGENTE" : "Referencia médica", textoDia(referencia.dia, "d 'de' MMMM 'de' yyyy"));
  hoja.escribir(`Se refiere a: ${referencia.especialidad}`);
  if (referencia.dirigidaA) hoja.escribir(`Dirigida a: ${referencia.dirigidaA}`);
  hoja.bajar(6);
  hoja.reservar(14);
  hoja.escribir("Motivo de la referencia", { negrita: true, despues: 0.5 });
  hoja.escribir(referencia.motivo, { despues: 5 });
  if (referencia.resumen) {
    hoja.reservar(14);
    hoja.escribir("Resumen del caso", { negrita: true, despues: 0.5 });
    for (const parrafo of referencia.resumen.split("\n")) hoja.escribir(parrafo || " ", { despues: 1 });
  }
  hoja.firmar(referencia);
  hoja.numerar();
  return hoja.doc;
}

export async function descargarReferenciaPDF(referencia: ReferenciaGuardada, paciente: PacientePDF, clinica: Membrete) {
  const doc = await crearReferenciaPDF(referencia, paciente, clinica);
  doc.save(nombreDeArchivo("referencia", paciente.nombre, referencia.dia));
}
