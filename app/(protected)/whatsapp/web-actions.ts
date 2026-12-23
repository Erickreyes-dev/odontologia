"use server";

import { PermissionError } from "@/lib/authz";
import {
  MensajeWhatsappError,
  obtenerMensajeWhatsapp,
  reservarEnvioWhatsapp,
  type TipoMensajeWhatsapp,
} from "@/lib/whatsapp-web";

type Resultado<T> = ({ ok: true } & T) | { ok: false; error: string };

async function responder<T>(accion: () => Promise<T>): Promise<Resultado<T>> {
  try {
    return { ok: true, ...(await accion()) };
  } catch (error) {
    if (error instanceof MensajeWhatsappError || error instanceof PermissionError) return { ok: false, error: error.message };
    console.error("Error al preparar un mensaje de WhatsApp Web:", error);
    return { ok: false, error: "No se pudo preparar el mensaje. Intenta de nuevo." };
  }
}

/** Mensaje sugerido y uso del día. No descuenta del límite. */
export async function prepararMensajeWhatsappWeb(tipo: TipoMensajeWhatsapp, id: string) {
  return responder(() => obtenerMensajeWhatsapp(tipo, id));
}

/** Descuenta un mensaje del límite diario y devuelve el número al que se debe abrir el chat. */
export async function registrarEnvioWhatsappWeb(tipo: TipoMensajeWhatsapp, id: string) {
  return responder(() => reservarEnvioWhatsapp(tipo, id));
}
