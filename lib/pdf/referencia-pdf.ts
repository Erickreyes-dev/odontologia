"use client";

import { textoDia } from "@/lib/fecha-clinica";
import { crearHojaMedica, nombreDeArchivo, type PacientePDF } from "@/lib/pdf/hoja-medica";
import type { Membrete } from "@/lib/recetas-datos";
import type { ReferenciaGuardada } from "@/lib/referencias";

export async function crearReferenciaPDF(referencia: ReferenciaGuardada, paciente: PacientePDF, clinica: Membrete) {
  const hoja = await crearHojaMedica(paciente, clinica);
  hoja.empezar("Referencia médica", textoDia(referencia.dia, "d 'de' MMMM 'de' yyyy"), {
    datos: [{ etiqueta: "Se refiere a", valor: referencia.especialidad }, ...(referencia.dirigidaA ? [{ etiqueta: "Dirigida a", valor: referencia.dirigidaA }] : [])],
    urgente: referencia.urgente,
  });
  hoja.seccion("Motivo de la referencia");
  hoja.escribir(referencia.motivo, { despues: 6 });
  if (referencia.resumen) {
    hoja.seccion("Resumen del caso");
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
