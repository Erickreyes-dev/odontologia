import NoAcceso from "@/components/noAccess";
import { diaContable } from "@/lib/accounting/mes";
import { tienePermiso } from "@/lib/authz";
import { getZonaClinica } from "@/lib/zona-clinica";
import { getHonorarios } from "../actions";
import { getContabilidadCurrency } from "../currency";
import { HonorariosClient } from "./components/honorarios-client";

export default async function HonorariosPage(){
  if (!(await tienePermiso("ver_contabilidad"))) return <NoAcceso />;

  const [rows,currency,zona]=await Promise.all([getHonorarios(),getContabilidadCurrency(),getZonaClinica()]);
  const dateInput = (d: Date | null | undefined) => d ? diaContable(d, zona) : "-";
  const data=rows.map(h=>({id:h.id,fecha:dateInput(h.fechaGenerado),fechaLiquidado:dateInput(h.fechaLiquidado),fechaPago:dateInput(h.ingreso.pago?.fechaPago ?? h.ingreso.fecha),doctor:`${h.medico.empleado.nombre} ${h.medico.empleado.apellido}`,paciente:h.paciente?`${h.paciente.nombre} ${h.paciente.apellido}`:"-",servicio:h.servicio?.nombre??"-",total:Number(h.totalServicio),porcentaje:Number(h.porcentaje),comision:Number(h.comision),estado:h.estado,comentario:h.comentario??"-"}));

  return <div className="space-y-4 p-4"><h1 className="text-2xl font-bold">Honorarios médicos</h1><HonorariosClient data={data} currency={currency}/></div>
}
