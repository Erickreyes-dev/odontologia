"use client";

import { jsPDF } from "jspdf";
import type { Membrete } from "@/lib/recetas-datos";

export type PacientePDF = { nombre: string; edad: string | null; identidad: string | null };

export const MARGEN = 20;

/** El logo como PNG, para que el PDF lo acepte en cualquier formato. Si no carga, el documento sale sin él. */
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

/**
 * Un documento médico tamaño carta: membrete arriba, y firma y sello al pie de la última hoja de cada parte.
 * Las partes son hojas aparte, por ejemplo una para el laboratorio y otra para los rayos X.
 */
export async function crearHojaMedica(paciente: PacientePDF, clinica: Membrete) {
  const doc = new jsPDF({ unit: "mm", format: "letter" });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const util = ancho - MARGEN * 2;
  // La firma va siempre al pie: el texto termina antes.
  const limite = alto - 52;
  const logo = await cargarLogo(clinica.logo);
  let y = MARGEN;
  let empezada = false;

  const letra = (tamano: number, negrita = false, gris = 30) => {
    doc.setFont("helvetica", negrita ? "bold" : "normal");
    doc.setFontSize(tamano);
    doc.setTextColor(gris);
  };
  /** Pasa a otra hoja si no quedan `espacio` milímetros. */
  const reservar = (espacio: number) => {
    if (y + espacio <= limite) return;
    doc.addPage();
    y = MARGEN;
  };
  const escribir = (texto: string, { x = MARGEN, tamano = 11, negrita = false, gris = 30, despues = 0 } = {}) => {
    letra(tamano, negrita, gris);
    const paso = tamano * 0.46;
    for (const linea of doc.splitTextToSize(texto, ancho - MARGEN - x) as string[]) {
      reservar(paso);
      letra(tamano, negrita, gris);
      y += paso;
      doc.text(linea, x, y);
    }
    y += despues;
  };

  return {
    doc,
    util,
    escribir,
    reservar,
    letra,
    /** Altura actual, para lo que se dibuja en columnas. */
    altura: () => y,
    bajar: (milimetros: number) => {
      y += milimetros;
    },
    /** Empieza una parte en hoja nueva, con el membrete y los datos del paciente. */
    empezar(titulo: string, fecha: string) {
      if (empezada) {
        doc.addPage();
        y = MARGEN;
      }
      empezada = true;
      let inicio = MARGEN;
      if (logo) {
        const altoLogo = Math.min(20, 38 / logo.proporcion);
        doc.addImage(logo.datos, "PNG", MARGEN, y, altoLogo * logo.proporcion, altoLogo);
        inicio = MARGEN + altoLogo * logo.proporcion + 6;
      }
      const arriba = y;
      escribir(clinica.nombre, { x: inicio, tamano: 16, negrita: true, despues: 1 });
      const contacto = [clinica.telefono && `Tel. ${clinica.telefono}`, clinica.correo].filter(Boolean).join("   ");
      if (contacto) escribir(contacto, { x: inicio, tamano: 10, gris: 90 });
      y = Math.max(y, logo ? arriba + 20 : y) + 5;
      doc.setDrawColor(190);
      doc.line(MARGEN, y, ancho - MARGEN, y);
      y += 5;

      escribir(titulo, { tamano: 14, negrita: true, despues: 2 });
      escribir(`Paciente: ${paciente.nombre}`);
      escribir([paciente.edad && `Edad: ${paciente.edad}`, paciente.identidad && `Identidad: ${paciente.identidad}`].filter(Boolean).join("     ") || " ");
      escribir(`Fecha: ${fecha}`);
    },
    firmar({ medico, profesion, colegiado }: { medico: string; profesion: string; colegiado: string | null }) {
      const firma = alto - 32;
      doc.setDrawColor(90);
      doc.line(MARGEN, firma, MARGEN + util * 0.45, firma);
      doc.line(ancho - MARGEN - util * 0.45, firma, ancho - MARGEN, firma);
      letra(10);
      const pie = [medico, profesion, colegiado && `Colegiado No. ${colegiado}`].filter(Boolean) as string[];
      pie.forEach((linea, indice) => doc.text(doc.splitTextToSize(linea, util * 0.45)[0], MARGEN, firma + 5 + indice * 4.5));
      doc.text("Sello", ancho - MARGEN - util * 0.45, firma + 5);
    },
    numerar() {
      const paginas = doc.getNumberOfPages();
      for (let pagina = 1; paginas > 1 && pagina <= paginas; pagina++) {
        doc.setPage(pagina);
        letra(9, false, 110);
        doc.text(`${paciente.nombre}, hoja ${pagina} de ${paginas}`, MARGEN, alto - 10);
      }
    },
  };
}

export const nombreDeArchivo = (tipo: string, paciente: string, dia: string) =>
  `${tipo}_${paciente.normalize("NFD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_")}_${dia}.pdf`;
