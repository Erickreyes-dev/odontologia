"use client";

import type { ConstanciaGuardada } from "@/lib/constancias";
import { hora12, textoDia } from "@/lib/fecha-clinica";
import { crearHojaMedica, nombreDeArchivo, type PacientePDF } from "@/lib/pdf/hoja-medica";
import type { Membrete } from "@/lib/recetas-datos";

const TITULOS = { reposo: "Constancia médica", asistencia: "Constancia de asistencia", salud: "Constancia de buena salud" };
const enPalabras = (dia: string) => textoDia(dia, "d 'de' MMMM 'de' yyyy");

/** La hora sin cortes: "8:30 a. m." no se parte entre dos renglones. */
const horaJunta = (hora: string) => hora12(hora).replace(/ /g, "\u00a0");

function cuerpo(constancia: ConstanciaGuardada, paciente: string) {
  const { tipo, dia, diasReposo, diaVisita, horaEntrada, horaSalida, medico } = constancia;
  if (tipo === "asistencia") {
    const horario = horaEntrada && horaSalida ? `, de ${horaJunta(horaEntrada)} a ${horaJunta(horaSalida)}` : ".";
    return `Se hace constar que ${paciente} asistió a esta clínica el ${enPalabras(diaVisita ?? dia)}${horario}`;
  }
  if (tipo === "salud") return `Se hace constar que ${paciente} fue examinado(a) por ${medico} el ${enPalabras(dia)} y que, al momento del examen, se encuentra en aparente buen estado de salud.`;
  return `Se hace constar que ${paciente} fue atendido(a) por ${medico}. Se indica reposo por ${diasReposo}\u00a0${diasReposo === 1 ? "día" : "días"}.`;
}

export async function crearConstanciaPDF(constancia: ConstanciaGuardada, paciente: PacientePDF, clinica: Membrete) {
  const hoja = await crearHojaMedica(paciente, clinica);
  hoja.empezar(TITULOS[constancia.tipo], enPalabras(constancia.dia));
  hoja.bajar(3);
  hoja.escribir(cuerpo(constancia, paciente.nombre), { tamano: 12, interlinea: 0.6, despues: 9 });
  if (constancia.motivo) {
    hoja.seccion(constancia.tipo === "reposo" ? "Motivo" : "Observaciones");
    hoja.escribir(constancia.motivo);
  }
  hoja.firmar(constancia);
  hoja.numerar();
  return hoja.doc;
}

export async function descargarConstanciaPDF(constancia: ConstanciaGuardada, paciente: PacientePDF, clinica: Membrete) {
  const doc = await crearConstanciaPDF(constancia, paciente, clinica);
  doc.save(nombreDeArchivo("constancia", paciente.nombre, constancia.dia));
}
