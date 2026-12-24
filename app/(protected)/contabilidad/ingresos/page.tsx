import NoAcceso from "@/components/noAccess";
import { diaContable } from "@/lib/accounting/mes";
import { tienePermiso } from "@/lib/authz";
import { diaEnZona } from "@/lib/fecha-clinica";
import { getZonaClinica } from "@/lib/zona-clinica";
import { getAccountingCatalogs, getIngresos } from "../actions";
import { getContabilidadCurrency } from "../currency";
import { IngresoForm } from "./components/ingreso-form";
import { IngresosTable } from "./components/ingresos-table";
import { SincronizarPagos } from "./components/sincronizar-pagos";

function summarizeHonorarios(honorarios: { porcentaje: unknown; comision: unknown; estado: string }[]) {
  if (honorarios.length === 0) return { honorarioPorcentaje: "-", honorarioEstado: "Sin honorario", honorarioLiquidado: 0 };

  const porcentajes = [...new Set(honorarios.map((h) => Number(h.porcentaje ?? 0)))];
  const honorariosLiquidados = honorarios.filter((h) => h.estado === "LIQUIDADO");
  const liquidados = honorariosLiquidados.length;
  const honorarioLiquidado = honorariosLiquidados.reduce((total, h) => total + Number(h.comision ?? 0), 0);
  const honorarioPorcentaje = porcentajes.length === 1 ? `${porcentajes[0]}%` : "Mixto";
  const honorarioEstado = liquidados === honorarios.length ? "Liquidado" : liquidados > 0 ? "Parcial" : "Pendiente";

  return { honorarioPorcentaje, honorarioEstado, honorarioLiquidado };
}

export default async function IngresosPage(){
  if (!(await tienePermiso("ver_contabilidad"))) return <NoAcceso />;

  const [ingresos,c,currency,zona]=await Promise.all([getIngresos(),getAccountingCatalogs(),getContabilidadCurrency(),getZonaClinica()]);
  const dateInput = (d: Date) => diaContable(d, zona);
  const rows = ingresos.map((i)=>({ id:i.id, fecha:dateInput(i.fecha), tipoIngresoId:i.tipoIngresoId, tipo:i.tipoIngreso.nombre, paciente:i.paciente?`${i.paciente.nombre} ${i.paciente.apellido}`:"-", doctor:i.medico?`${i.medico.empleado.nombre} ${i.medico.empleado.apellido}`:"-", concepto:i.concepto, monto:Number(i.monto), metodoPago:i.metodoPago ?? "", origen:i.origen, comentario:i.comentario ?? "", editable:i.editable && i.origen === "MANUAL", ...summarizeHonorarios(i.tipoIngreso.nombre === "Servicio" ? i.honorarios : []) }));
  const hoy = diaEnZona(new Date(), zona);
  return <div className="space-y-4 p-4"><div className="flex items-center justify-between"><h1 className="text-2xl font-bold">Ingresos</h1><SincronizarPagos/></div><IngresoForm tiposIngreso={c.tiposIngreso} hoy={hoy}/><IngresosTable data={rows} currency={currency} tiposIngreso={c.tiposIngreso.map(t=>({id:t.id,nombre:t.nombre}))}/></div>
}
