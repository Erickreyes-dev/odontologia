import { startOfDay, subDays } from "date-fns";

/** Días que una solicitud sin respuesta sigue a la vista después de la fecha que pidió el paciente. */
const DIAS_VISIBLE = 7;

/** Filtro de las solicitudes de la página web que la clínica todavía no responde. */
export const solicitudSinResponder = () => ({
  atendidaAt: null,
  fechaSolicitada: { gte: subDays(startOfDay(new Date()), DIAS_VISIBLE) },
});
