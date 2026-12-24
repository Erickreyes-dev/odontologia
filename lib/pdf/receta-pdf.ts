"use client";

import { jsPDF } from "jspdf";
import { textoDia } from "@/lib/fecha-clinica";
import type { RecetaGuardada } from "@/lib/recetas";
import type { Membrete } from "@/lib/recetas-datos";

type Paciente = { nombre: string; edad: string | null; identidad: string | null };

/** El logo como PNG, para que el PDF lo acepte en cualquier formato. Si no carga, la receta sale sin él. */
async function cargarLogo(ruta: string | null) {
  if (!ruta) return null;
  try {
    const imagen = new Image();
    imagen.src = ruta;
    await imagen.decode();
    const escala = Math.min(1, 400 / Math.max(imagen.naturalWidth, imagen.naturalHeight));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.max(1, Math.round(imagen.naturalWidth * escala));
    lienzo.height = Math.max(1, Math.round(imagen.naturalHeight * escala));
    lienzo.getContext("2d")!.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    return { datos: lienzo.toDataURL("image/png"), proporcion: lienzo.width / lienzo.height };
  } catch {
    return null;
  }
}

export async function crearRecetaPDF(receta: RecetaGuardada, paciente: Paciente, clinica: Membrete) {
  const doc = new jsPDF({ unit: "mm", format: "letter" });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const margen = 20;
  const util = ancho - margen * 2;
  // La firma va siempre al pie de la última hoja: el texto termina antes.
  const limite = alto - 52;
  let y = margen;

  const letra = (tamano: number, negrita = false, gris = 30) => {
    doc.setFont("helvetica", negrita ? "bold" : "normal");
    doc.setFontSize(tamano);
    doc.setTextColor(gris);
  };
  const escribir = (texto: string, { x = margen, tamano = 11, negrita = false, gris = 30, despues = 0 } = {}) => {
    letra(tamano, negrita, gris);
    const paso = tamano * 0.46;
    for (const linea of doc.splitTextToSize(texto, ancho - margen - x) as string[]) {
      if (y + paso > limite) {
        doc.addPage();
        y = margen;
        letra(tamano, negrita, gris);
      }
      y += paso;
      doc.text(linea, x, y);
    }
    y += despues;
  };

  const logo = await cargarLogo(clinica.logo);
  let inicio = margen;
  if (logo) {
    const altoLogo = Math.min(20, 38 / logo.proporcion);
    doc.addImage(logo.datos, "PNG", margen, y, altoLogo * logo.proporcion, altoLogo);
    inicio = margen + altoLogo * logo.proporcion + 6;
  }
  const arriba = y;
  escribir(clinica.nombre, { x: inicio, tamano: 16, negrita: true, despues: 1 });
  const contacto = [clinica.telefono && `Tel. ${clinica.telefono}`, clinica.correo].filter(Boolean).join("   ");
  if (contacto) escribir(contacto, { x: inicio, tamano: 10, gris: 90 });
  y = Math.max(y, logo ? arriba + 20 : y) + 5;
  doc.setDrawColor(190);
  doc.line(margen, y, ancho - margen, y);
  y += 5;

  escribir("Receta médica", { tamano: 14, negrita: true, despues: 2 });
  escribir(`Paciente: ${paciente.nombre}`);
  escribir([paciente.edad && `Edad: ${paciente.edad}`, paciente.identidad && `Identidad: ${paciente.identidad}`].filter(Boolean).join("     ") || " ");
  escribir(`Fecha: ${textoDia(receta.dia, "d 'de' MMMM 'de' yyyy")}`, { despues: 7 });

  receta.medicamentos.forEach((medicamento, indice) => {
    // El nombre y la dosis no se separan entre dos hojas.
    if (y + 22 > limite) {
      doc.addPage();
      y = margen;
    }
    escribir(`${indice + 1}. ${medicamento.nombre}`, { tamano: 12, negrita: true, despues: 0.5 });
    escribir(medicamento.dosis, { x: margen + 6 });
    const detalle = [medicamento.duracion && `Durante: ${medicamento.duracion}`, medicamento.cantidad && `Cantidad: ${medicamento.cantidad}`].filter(Boolean).join("     ");
    if (detalle) escribir(detalle, { x: margen + 6 });
    y += 4;
  });

  if (receta.indicaciones) {
    y += 2;
    escribir("Indicaciones", { negrita: true, despues: 0.5 });
    escribir(receta.indicaciones);
  }

  const firma = alto - 32;
  doc.setDrawColor(90);
  doc.line(margen, firma, margen + util * 0.45, firma);
  doc.line(ancho - margen - util * 0.45, firma, ancho - margen, firma);
  letra(10);
  const pie = [receta.medico, receta.profesion, receta.colegiado && `Colegiado No. ${receta.colegiado}`].filter(Boolean) as string[];
  pie.forEach((linea, indice) => doc.text(doc.splitTextToSize(linea, util * 0.45)[0], margen, firma + 5 + indice * 4.5));
  doc.text("Sello", ancho - margen - util * 0.45, firma + 5);

  const paginas = doc.getNumberOfPages();
  for (let pagina = 1; paginas > 1 && pagina <= paginas; pagina++) {
    doc.setPage(pagina);
    letra(9, false, 110);
    doc.text(`${paciente.nombre}, hoja ${pagina} de ${paginas}`, margen, alto - 10);
  }
  return doc;
}

export async function descargarReceta(receta: RecetaGuardada, paciente: Paciente, clinica: Membrete) {
  const doc = await crearRecetaPDF(receta, paciente, clinica);
  doc.save(`receta_${paciente.nombre.normalize("NFD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_")}_${receta.dia}.pdf`);
}
