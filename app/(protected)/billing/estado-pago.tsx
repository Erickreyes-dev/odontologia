"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import type { EstadoFactura } from "@/lib/pagos-pagadito";
import { consultarPago } from "./actions";

const MENSAJES: Record<Exclude<EstadoFactura, "pagada">, { titulo: string; detalle: string; espera?: boolean }> = {
  iniciada: { titulo: "Todavía no recibimos tu pago", detalle: "Si saliste sin pagar, no se cobró nada y puedes intentarlo de nuevo. Si ya pagaste, espera un momento: esta pantalla se actualiza sola.", espera: true },
  verificando: { titulo: "Estamos confirmando tu pago", detalle: "Pagadito lo está verificando. No pagues de nuevo: tu plan se activa solo y te avisamos por correo.", espera: true },
  en_revision: { titulo: "Estamos revisando tu pago", detalle: "Hay un dato que no coincide y lo revisaremos a mano. No pagues de nuevo; escríbenos si tienes dudas." },
  rechazada: { titulo: "El pago fue rechazado", detalle: "No se activó el plan. Prueba con otra tarjeta o consulta con tu banco." },
  cancelada: { titulo: "Cancelaste el pago", detalle: "No se cobró nada. Puedes intentarlo de nuevo cuando quieras." },
  expirada: { titulo: "Se acabó el tiempo para pagar", detalle: "No se cobró nada. Vuelve a abrir el pago para intentarlo otra vez." },
};

/** Sigue un pago con tarjeta hasta que Pagadito dé una respuesta. */
export function EstadoPago({ factura, inicial }: { factura: string; inicial: Exclude<EstadoFactura, "pagada"> }) {
  const router = useRouter();
  const [estado, setEstado] = useState(inicial);
  const mensaje = MENSAJES[estado] ?? MENSAJES.en_revision;
  const espera = Boolean(mensaje.espera);

  useEffect(() => {
    if (!espera) return;
    let vueltas = 0;
    let reloj: ReturnType<typeof setTimeout>;
    const preguntar = async () => {
      vueltas += 1;
      const nuevo = await consultarPago(factura).catch(() => null);
      if (nuevo === "pagada") return router.replace("/billing?payment=success");
      if (nuevo) setEstado(nuevo);
      reloj = setTimeout(preguntar, vueltas < 24 ? 5_000 : 30_000);
    };
    reloj = setTimeout(preguntar, 4_000);
    return () => clearTimeout(reloj);
  }, [espera, factura, router]);

  return (
    <div role="status" className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
      {espera ? <LoaderCircle className="mt-0.5 size-5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />}
      <div>
        <p className="font-semibold">{mensaje.titulo}</p>
        <p className="text-sm">{mensaje.detalle}</p>
      </div>
    </div>
  );
}
