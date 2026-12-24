import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { formatMoneyAmount } from "@/lib/currency-format";
import { getEstadoResultados } from "../actions";
import { getContabilidadCurrency } from "../currency";
import { diaEnZona } from "@/lib/fecha-clinica";
import { getZonaClinica } from "@/lib/zona-clinica";
import { ContabilidadExcelButton } from "../components/contabilidad-excel-button";
import { MonthYearFilter } from "../components/month-year-filter";
import { FinancialGaugeCard } from "./components/financial-gauge-card";
const p=(v:number)=>`${v.toFixed(1)}%`;
function Card({t,v,s}:{t:string;v:string;s?:string}){return <div className="rounded-xl border bg-card p-4 shadow-sm"><p className="text-xs uppercase text-muted-foreground">{t}</p><p className="mt-2 text-2xl font-bold">{v}</p>{s?<p className="text-xs text-muted-foreground">{s}</p>:null}</div>}
const labels:Record<string,string>={margenBruto:"Margen bruto",margenOperativo:"Margen operativo",margenNeto:"Margen neto",costoVentas:"Costo de ventas",indiceHonorarios:"Índice honorarios médicos",costoMateriales:"Costo de materiales",costoLaboratorio:"Costo de laboratorio",gastosOperativos:"Gastos operativos"};
export default async function DashboardFinancieroPage(props:{searchParams: Promise<{month?:string;year?:string}>}) {
  if (!(await tienePermiso("ver_contabilidad"))) return <NoAcceso />;

  const searchParams = await props.searchParams;
  const [anioHoy,mesHoy]=diaEnZona(new Date(),await getZonaClinica()).split("-");const month=Number(searchParams.month??mesHoy);const year=Number(searchParams.year??anioHoy);const [r,currency]=await Promise.all([getEstadoResultados(year,month),getContabilidadCurrency()]);const f=(v:number)=>formatMoneyAmount(v,currency);return <div className="space-y-4 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Dashboard financiero</h1><ContabilidadExcelButton /></div><MonthYearFilter month={month} year={year}/><div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6"><Card t="Ventas del mes" v={f(r.totalIngresos)}/><Card t="Utilidad operativa" v={f(r.utilidadOperativa)}/><Card t="Margen operativo" v={p(r.indicadores.margenOperativo)}/><Card t="Utilidad neta" v={f(r.utilidadNeta)}/><Card t="Ticket promedio" v={f(r.ticketPromedio)}/><Card t="Pacientes atendidos" v={String(r.pacientesAtendidos)}/></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{Object.entries(r.indicadores).map(([k,v])=><FinancialGaugeCard key={k} title={labels[k]??k} value={v}/>)}</div></div>
}
