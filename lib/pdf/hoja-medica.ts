"use client";

import { jsPDF } from "jspdf";
import type { Membrete } from "@/lib/recetas-datos";

export type PacientePDF = { nombre: string; edad: string | null; identidad: string | null };

export const MARGEN = 20;

type Color = [number, number, number];
const TINTA: Color = [30, 41, 59];
const SUAVE: Color = [100, 116, 139];
const LINEA: Color = [203, 213, 225];
const FONDO: Color = [246, 249, 251];
/** El azul verdoso del sistema. En una impresora sin color sale gris oscuro y se lee igual. */
export const MARCA: Color = [14, 116, 144];
const URGENTE: Color = [185, 28, 28];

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

type Dato = { etiqueta: string; valor: string };

/**
 * Un documento médico tamaño carta: membrete arriba, y firma y sello al pie de la última hoja de cada parte.
 * Las partes son hojas aparte, por ejemplo una para el laboratorio y otra para los rayos X.
 */
export async function crearHojaMedica(paciente: PacientePDF, clinica: Membrete) {
  const doc = new jsPDF({ unit: "mm", format: "letter" });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const util = ancho - MARGEN * 2;
  // La firma y el sello van siempre al pie: el texto termina antes.
  const limite = alto - 51;
  const logo = await cargarLogo(clinica.logo);
  let y = MARGEN;
  let empezada = false;

  const letra = (tamano: number, negrita = false, color: Color = TINTA) => {
    doc.setFont("helvetica", negrita ? "bold" : "normal");
    doc.setFontSize(tamano);
    doc.setTextColor(...color);
  };
  const linea = (x1: number, y1: number, x2: number, y2: number, color: Color = LINEA, grosor = 0.2) => {
    doc.setDrawColor(...color);
    doc.setLineWidth(grosor);
    doc.line(x1, y1, x2, y2);
  };
  /** Pasa a otra hoja si no quedan `espacio` milímetros. */
  const reservar = (espacio: number) => {
    if (y + espacio <= limite) return;
    doc.addPage();
    y = MARGEN;
  };
  const escribir = (texto: string, { x = MARGEN, tamano = 11, negrita = false, color = TINTA, interlinea = 0.46, despues = 0 } = {}) => {
    letra(tamano, negrita, color);
    const paso = tamano * interlinea;
    // jsPDF mide algunos renglones un poco más cortos de lo que salen: 2 mm de holgura.
    for (const renglon of doc.splitTextToSize(texto, ancho - MARGEN - x - 2) as string[]) {
      reservar(paso);
      letra(tamano, negrita, color);
      y += paso;
      doc.text(renglon, x, y);
    }
    y += despues;
  };

  /** El recuadro con los datos del paciente. Los de `otros` van debajo, en una fila que se reparten por igual. */
  const recuadro = (otros: Dato[]) => {
    const borde = 5;
    const dentro = util - borde * 2;
    const primera = [
      { etiqueta: "Paciente", valor: paciente.nombre, parte: 0.5 },
      paciente.edad && { etiqueta: "Edad", valor: paciente.edad, parte: 0.22 },
      paciente.identidad && { etiqueta: "Identidad", valor: paciente.identidad, parte: 0.28 },
    ].filter((celda) => !!celda);
    const filas = [primera, otros.map((dato) => ({ ...dato, parte: 1 / otros.length }))].filter((fila) => fila.length > 0).map((fila, indice) => {
      const celdas = fila.map((celda) => {
        const negrita = indice === 0 && celda.etiqueta === "Paciente";
        letra(11, negrita);
        return { ...celda, negrita, renglones: doc.splitTextToSize(celda.valor, dentro * celda.parte - 4) as string[] };
      });
      return { celdas, altura: 5.5 + Math.max(...celdas.map((celda) => celda.renglones.length)) * 5 };
    });
    const altura = filas.reduce((suma, fila) => suma + fila.altura, 0) + (filas.length - 1) * 2.5 + 5.5;
    doc.setFillColor(...FONDO);
    doc.setDrawColor(...LINEA);
    doc.setLineWidth(0.2);
    doc.roundedRect(MARGEN, y, util, altura, 2, 2, "FD");
    let arriba = y + 3.5;
    for (const { celdas, altura: suya } of filas) {
      let x = MARGEN + borde;
      for (const celda of celdas) {
        letra(8.5, false, SUAVE);
        doc.text(celda.etiqueta, x, arriba + 3);
        letra(11, celda.negrita);
        celda.renglones.forEach((renglon, indice) => doc.text(renglon, x, arriba + 8 + indice * 5));
        x += dentro * celda.parte;
      }
      arriba += suya + 2.5;
    }
    y += altura;
  };

  return {
    doc,
    util,
    escribir,
    reservar,
    letra,
    linea,
    /** Altura actual, para lo que se dibuja en columnas. */
    altura: () => y,
    bajar: (milimetros: number) => {
      y += milimetros;
    },
    /** El título de una sección, con su línea. Nunca queda solo al final de una hoja. */
    seccion(titulo: string) {
      reservar(14);
      escribir(titulo, { tamano: 11, negrita: true, color: MARCA, despues: 1.8 });
      linea(MARGEN, y, ancho - MARGEN, y);
      y += 1.5;
    },
    /** Empieza una parte en hoja nueva, con el membrete y los datos del paciente. */
    empezar(titulo: string, fecha: string, { datos = [], urgente = false }: { datos?: Dato[]; urgente?: boolean } = {}) {
      if (empezada) {
        doc.addPage();
        y = MARGEN;
      }
      empezada = true;
      y = MARGEN - 4;
      const arriba = y;
      let inicio = MARGEN;
      let altoLogo = 0;
      if (logo) {
        altoLogo = Math.min(20, 45 / logo.proporcion);
        doc.addImage(logo.datos, "PNG", MARGEN, y, altoLogo * logo.proporcion, altoLogo, undefined, "FAST");
        inicio = MARGEN + altoLogo * logo.proporcion + 6;
      }
      // Junto a un logo alto, el nombre y el contacto quedan a media altura.
      letra(17, true);
      const renglones = (doc.splitTextToSize(clinica.nombre, ancho - MARGEN - inicio) as string[]).length;
      const contacto = [clinica.telefono && `Tel. ${clinica.telefono}`, clinica.correo].filter(Boolean).join("   |   ");
      const altoTexto = renglones * 7.8 + (contacto ? 6 : 0);
      y += Math.max(0, (altoLogo - altoTexto) / 2 - 1);
      escribir(clinica.nombre, { x: inicio, tamano: 17, negrita: true, despues: 1.4 });
      if (contacto) escribir(contacto, { x: inicio, tamano: 9.5, color: SUAVE });
      y = Math.max(y, arriba + altoLogo) + 4.5;
      linea(MARGEN, y, ancho - MARGEN, y, MARCA, 0.8);
      y += 11;

      letra(15, true, MARCA);
      doc.text(titulo, MARGEN, y);
      if (urgente) {
        const x = MARGEN + doc.getTextWidth(titulo) + 5;
        letra(9, true, [255, 255, 255]);
        const largo = doc.getTextWidth("URGENTE") + 6;
        doc.setFillColor(...URGENTE);
        doc.roundedRect(x, y - 4.8, largo, 6.2, 1.2, 1.2, "F");
        doc.text("URGENTE", x + 3, y - 0.5);
      }
      letra(10, false, SUAVE);
      doc.text(fecha, ancho - MARGEN, y, { align: "right" });
      y += 5;
      recuadro(datos);
      y += 7;
    },
    firmar({ medico, profesion, colegiado }: { medico: string; profesion: string; colegiado: string | null }) {
      const firma = alto - 32;
      const mitad = util * 0.45;
      const centro = MARGEN + mitad / 2;
      linea(MARGEN, firma, MARGEN + mitad, firma, SUAVE, 0.3);
      const pie = [medico, profesion, colegiado && `Colegiado No. ${colegiado}`].filter(Boolean) as string[];
      pie.forEach((texto, indice) => {
        letra(indice === 0 ? 10.5 : 9.5, indice === 0, indice === 0 ? TINTA : SUAVE);
        doc.text(doc.splitTextToSize(texto, mitad)[0], centro, firma + 5 + indice * 4.6, { align: "center" });
      });
      doc.setDrawColor(...LINEA);
      doc.setLineWidth(0.3);
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.roundedRect(ancho - MARGEN - mitad, alto - 48, mitad, 30, 2, 2, "S");
      doc.setLineDashPattern([], 0);
      letra(8.5, false, SUAVE);
      doc.text("Sello", ancho - MARGEN - mitad / 2, alto - 20.5, { align: "center" });
    },
    numerar() {
      const paginas = doc.getNumberOfPages();
      for (let pagina = 1; paginas > 1 && pagina <= paginas; pagina++) {
        doc.setPage(pagina);
        letra(8.5, false, SUAVE);
        doc.text(doc.splitTextToSize(paciente.nombre, util - 35)[0], MARGEN, alto - 10);
        doc.text(`Hoja ${pagina} de ${paginas}`, ancho - MARGEN, alto - 10, { align: "right" });
      }
    },
  };
}

export const nombreDeArchivo = (tipo: string, paciente: string, dia: string) =>
  `${tipo}_${paciente.normalize("NFD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_")}_${dia}.pdf`;
