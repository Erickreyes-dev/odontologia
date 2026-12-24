"use client";

import { textoDia } from "@/lib/fecha-clinica";
import { crearHojaMedica, MARGEN, nombreDeArchivo, type PacientePDF } from "@/lib/pdf/hoja-medica";
import type { RecetaGuardada } from "@/lib/recetas";
import type { Membrete } from "@/lib/recetas-datos";

export async function crearRecetaPDF(receta: RecetaGuardada, paciente: PacientePDF, clinica: Membrete) {
  const hoja = await crearHojaMedica(paciente, clinica);
  hoja.empezar("Receta médica", textoDia(receta.dia, "d 'de' MMMM 'de' yyyy"));
  hoja.bajar(7);

  receta.medicamentos.forEach((medicamento, indice) => {
    // El nombre y la dosis no se separan entre dos hojas.
    hoja.reservar(22);
    hoja.escribir(`${indice + 1}. ${medicamento.nombre}`, { tamano: 12, negrita: true, despues: 0.5 });
    hoja.escribir(medicamento.dosis, { x: MARGEN + 6 });
    const detalle = [medicamento.duracion && `Durante: ${medicamento.duracion}`, medicamento.cantidad && `Cantidad: ${medicamento.cantidad}`].filter(Boolean).join("     ");
    if (detalle) hoja.escribir(detalle, { x: MARGEN + 6 });
    hoja.bajar(4);
  });

  if (receta.indicaciones) {
    hoja.bajar(2);
    hoja.escribir("Indicaciones", { negrita: true, despues: 0.5 });
    hoja.escribir(receta.indicaciones);
  }

  hoja.firmar(receta);
  hoja.numerar();
  return hoja.doc;
}

export async function descargarReceta(receta: RecetaGuardada, paciente: PacientePDF, clinica: Membrete) {
  const doc = await crearRecetaPDF(receta, paciente, clinica);
  doc.save(nombreDeArchivo("receta", paciente.nombre, receta.dia));
}
