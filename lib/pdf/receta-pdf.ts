"use client";

import { textoDia } from "@/lib/fecha-clinica";
import { crearHojaMedica, MARCA, MARGEN, nombreDeArchivo, type PacientePDF } from "@/lib/pdf/hoja-medica";
import type { RecetaGuardada } from "@/lib/recetas";
import type { Membrete } from "@/lib/recetas-datos";

export async function crearRecetaPDF(receta: RecetaGuardada, paciente: PacientePDF, clinica: Membrete) {
  const hoja = await crearHojaMedica(paciente, clinica);
  hoja.empezar("Receta médica", textoDia(receta.dia, "d 'de' MMMM 'de' yyyy"));
  hoja.seccion("Medicamentos");
  hoja.bajar(2);

  receta.medicamentos.forEach((medicamento, indice) => {
    // El nombre y la dosis no se separan entre dos hojas.
    hoja.reservar(22);
    // Al empezar una hoja no hay nada arriba que separar.
    if (indice > 0 && hoja.altura() > MARGEN) {
      hoja.linea(MARGEN + 8, hoja.altura(), MARGEN + hoja.util, hoja.altura());
      hoja.bajar(2.5);
    }
    // El número va en su columna, a la altura del primer renglón del nombre.
    hoja.letra(12, true, MARCA);
    hoja.doc.text(String(indice + 1), MARGEN + 1, hoja.altura() + 12 * 0.46);
    hoja.escribir(medicamento.nombre, { x: MARGEN + 8, tamano: 12, negrita: true, despues: 0.8 });
    hoja.escribir(medicamento.dosis, { x: MARGEN + 8 });
    const detalle = [medicamento.duracion && `Durante: ${medicamento.duracion}`, medicamento.cantidad && `Cantidad: ${medicamento.cantidad}`].filter(Boolean).join("     ");
    if (detalle) hoja.escribir(detalle, { x: MARGEN + 8, despues: 0.5 });
    hoja.bajar(3.5);
  });

  if (receta.indicaciones) {
    hoja.bajar(3);
    hoja.seccion("Indicaciones");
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
