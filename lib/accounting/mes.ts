import { diaEnZona } from "@/lib/fecha-clinica";

const MS_POR_DIA = 86_400_000;

/**
 * Día en que cuenta un movimiento. Los gastos e ingresos escritos a mano se guardan a medianoche UTC y ya son un día;
 * los pagos son un instante, y su día depende de la zona de la clínica.
 */
export const diaContable = (fecha: Date, zona: string) => (fecha.getTime() % MS_POR_DIA === 0 ? fecha.toISOString().slice(0, 10) : diaEnZona(fecha, zona));

/** Primer día del mes contable, en UTC. */
export const mesContable = (fecha: Date, zona: string) => new Date(`${diaContable(fecha, zona).slice(0, 7)}-01T00:00:00.000Z`);

/** Rango amplio para leer un mes de la base sin perder nada por la zona. Después se filtra con `esDelMes`. */
export const rangoDelMes = (year: number, month: number) => ({
  gte: new Date(Date.UTC(year, month - 1, 1) - MS_POR_DIA),
  lt: new Date(Date.UTC(year, month, 1) + MS_POR_DIA),
});

export const esDelMes = (fecha: Date, year: number, month: number, zona: string) => diaContable(fecha, zona).slice(0, 7) === `${year}-${String(month).padStart(2, "0")}`;
