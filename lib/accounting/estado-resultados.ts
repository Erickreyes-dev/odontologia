import { NOMBRES_MATERIALES } from "./materiales";

const n = (value: unknown) => Number(value ?? 0);

type EstadoResultadosInput = {
  ingresos: { monto: unknown; tipoIngreso: { nombre: string } }[];
  /** Sin los egresos automáticos de honorarios: esos ya se cuentan en `honorarios`. */
  egresos: { monto: unknown; tipoEgreso: { nombre: string; categoriaEstadoResultados: string } }[];
  /** Honorarios liquidados cuyo pago cae en el período. */
  honorarios: { comision: unknown }[];
  pacientesAtendidos: number;
  impuestoConfiguracion: { activo: boolean; nombre: string; tasa: number };
};

/** Cálculo único del estado de resultados: lo usan las pantallas y el Excel, para que siempre coincidan. */
export function calcularEstadoResultados({ ingresos, egresos, honorarios, pacientesAtendidos, impuestoConfiguracion }: EstadoResultadosInput) {
  const ingresosServicios = ingresos.filter(i => i.tipoIngreso.nombre === "Servicio").reduce((a, i) => a + n(i.monto), 0);
  const otrosIngresos = ingresos.filter(i => i.tipoIngreso.nombre !== "Servicio").reduce((a, i) => a + n(i.monto), 0);
  const totalIngresos = ingresosServicios + otrosIngresos;
  const agruparEgresosPorCategoria = (categoria: string) => egresos.filter(e => e.tipoEgreso.categoriaEstadoResultados === categoria).reduce<Record<string, number>>((acc, e) => { acc[e.tipoEgreso.nombre] = (acc[e.tipoEgreso.nombre] ?? 0) + n(e.monto); return acc; }, {});
  const totalPorTipo = (items: Record<string, number>) => Object.values(items).reduce((total, monto) => total + monto, 0);
  const honorariosMedicos = honorarios.reduce((a, h) => a + n(h.comision), 0);
  const costosPorTipo = agruparEgresosPorCategoria("COSTOS");
  const gastosOperacionPorTipo = agruparEgresosPorCategoria("GASTOS_OPERACION");
  const gastosFinancierosPorTipo = agruparEgresosPorCategoria("GASTOS_FINANCIEROS");
  const impuestosPorTipo = agruparEgresosPorCategoria("IMPUESTOS");
  const materiales = NOMBRES_MATERIALES.reduce((total, nombre) => total + (costosPorTipo[nombre] ?? 0), 0);
  const laboratorio = costosPorTipo["Laboratorio"] ?? 0;
  const costos = honorariosMedicos + totalPorTipo(costosPorTipo);
  const gastosOperacion = totalPorTipo(gastosOperacionPorTipo);
  const gastosFinancieros = totalPorTipo(gastosFinancierosPorTipo);
  const impuestosRegistrados = totalPorTipo(impuestosPorTipo);
  const utilidadBruta = totalIngresos - costos;
  const utilidadOperativa = utilidadBruta - gastosOperacion;
  const utilidadAntesImpuestos = utilidadOperativa - gastosFinancieros;
  const impuestoCalculado = impuestoConfiguracion.activo ? Math.max(utilidadAntesImpuestos, 0) * (impuestoConfiguracion.tasa / 100) : 0;
  const impuestos = impuestosRegistrados + impuestoCalculado;
  const utilidadNeta = utilidadAntesImpuestos - impuestos;
  const pct = (v: number) => totalIngresos ? (v / totalIngresos) * 100 : 0;
  return { ingresosServicios, otrosIngresos, totalIngresos, honorariosMedicos, materiales, laboratorio, costos, utilidadBruta, gastosOperacion, utilidadOperativa, gastosFinancieros, utilidadAntesImpuestos, impuestosRegistrados, impuestoConfiguracion, impuestoCalculado, impuestos, utilidadNeta, pacientesAtendidos, ticketPromedio: pacientesAtendidos ? totalIngresos / pacientesAtendidos : 0, indicadores: { margenBruto: pct(utilidadBruta), margenOperativo: pct(utilidadOperativa), margenNeto: pct(utilidadNeta), costoVentas: pct(costos), indiceHonorarios: pct(honorariosMedicos), costoMateriales: pct(materiales), costoLaboratorio: pct(laboratorio), gastosOperativos: pct(gastosOperacion) }, costosPorTipo, gastosOperacionPorTipo, gastosFinancierosPorTipo, impuestosPorTipo };
}
