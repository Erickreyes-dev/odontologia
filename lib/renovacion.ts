import { calculateExpirationDateByPlan } from "@/lib/subscription-status";

type Fecha = Date | string | null | undefined;
type Suscripcion = { trialEndsAt?: Fecha; fechaExpiracion?: Fecha; proximoPago?: Fecha };

const enMs = (fecha: Fecha) => (fecha ? new Date(fecha).getTime() : 0);

/** Último día en que la clínica puede usar el sistema, contando prueba y período pagado. */
export function vigenteHasta({ trialEndsAt, fechaExpiracion, proximoPago }: Suscripcion): Date | null {
  const ultimo = Math.max(enMs(trialEndsAt), enMs(fechaExpiracion ?? proximoPago));
  return ultimo ? new Date(ultimo) : null;
}

type Renovacion = {
  suscripcion: Suscripcion;
  periodo: string;
  mismoPlan: boolean;
  /** Precio por mes del plan que tiene y del que está pagando. */
  mensualActual: number;
  mensualNuevo: number;
  ahora?: Date;
};

/**
 * Hasta cuándo queda pagada la clínica. Lo que le quedaba no se pierde: con el mismo plan, o durante la prueba, los
 * días se suman completos; al cambiar de plan se convierten según el precio, para que valgan lo mismo que se pagó.
 */
export function fechaTrasPagar({ suscripcion, periodo, mismoPlan, mensualActual, mensualNuevo, ahora = new Date() }: Renovacion): Date {
  const restante = Math.max(0, (vigenteHasta(suscripcion)?.getTime() ?? 0) - ahora.getTime());
  const enPrueba = enMs(suscripcion.trialEndsAt) > ahora.getTime() && enMs(suscripcion.trialEndsAt) >= enMs(suscripcion.fechaExpiracion ?? suscripcion.proximoPago);
  const valor = mismoPlan || enPrueba || mensualNuevo <= 0 ? 1 : mensualActual / mensualNuevo;
  return calculateExpirationDateByPlan(periodo, new Date(ahora.getTime() + restante * valor));
}
