import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { formatMoneyAmount, type TenantCurrencyDisplay } from "@/lib/currency-format";
import { getEstadoResultados } from "../actions";
import { getContabilidadCurrency } from "../currency";
import { diaEnZona } from "@/lib/fecha-clinica";
import { getZonaClinica } from "@/lib/zona-clinica";
import { ContabilidadExcelButton } from "../components/contabilidad-excel-button";
import { MonthYearFilter } from "../components/month-year-filter";
import { EstadoResultadosPdfButton } from "./components/estado-resultados-pdf-button";

type RowProps = { l: string; v: number; b?: boolean; className?: string };

function MoneyRow({ l, v, b = false, className = "", currency }: RowProps & { currency: TenantCurrencyDisplay }) {
  return <div className={`flex justify-between py-1 ${b ? "font-bold" : ""} ${className}`}><span>{l}</span><span>{formatMoneyAmount(v, currency)}</span></div>;
}

export default async function EstadoResultadosPage(props: { searchParams: Promise<{ month?: string; year?: string }> }) {
  if (!(await tienePermiso("ver_contabilidad"))) return <NoAcceso />;

  const searchParams = await props.searchParams;
  const [anioHoy, mesHoy] = diaEnZona(new Date(), await getZonaClinica()).split("-");
  const month = Number(searchParams.month ?? mesHoy);
  const year = Number(searchParams.year ?? anioHoy);
  const [r, currency] = await Promise.all([getEstadoResultados(year, month), getContabilidadCurrency()]);
  const Row = (props: RowProps) => <MoneyRow {...props} currency={currency} />;
  const RowsByType = ({ items }: { items: Record<string, number> }) => {
    const entries = Object.entries(items);
    if (entries.length === 0) return <Row l="Sin movimientos" v={0} />;
    return entries.map(([k, v]) => <Row key={k} l={k} v={v} />);
  };
  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Estado de resultados</h1>
        <div className="flex flex-wrap items-start gap-2">
          <EstadoResultadosPdfButton data={r} currency={currency} />
          <ContabilidadExcelButton />
        </div>
      </div>
      <MonthYearFilter month={month} year={year} />
      <div className="max-w-2xl rounded-lg border bg-green-50 p-4 text-sm text-green-950">
        <details open><summary className="cursor-pointer font-bold">Ingresos</summary><Row l="Ingreso por servicios" v={r.ingresosServicios} /><Row l="Otros ingresos" v={r.otrosIngresos} /></details>
        <Row l="Total de ingresos" v={r.totalIngresos} b />
        <details><summary className="cursor-pointer font-bold">Costos (-)</summary><Row l="Honorarios" v={r.honorariosMedicos} /><RowsByType items={r.costosPorTipo} /></details>
        <Row l="Total de costos" v={r.costos} b />
        <Row l="Utilidad bruta" v={r.utilidadBruta} b />
        <details><summary className="cursor-pointer font-bold">Gastos de operación (-)</summary><RowsByType items={r.gastosOperacionPorTipo} /></details>
        <Row l="Total gastos de operación" v={r.gastosOperacion} b />
        <Row l="Utilidad operativa" v={r.utilidadOperativa} b />
        <details><summary className="cursor-pointer font-bold">Gastos financieros (-)</summary><RowsByType items={r.gastosFinancierosPorTipo} /></details>
        <Row l="Total gastos financieros" v={r.gastosFinancieros} b />
        <Row l="Utilidad antes de impuestos" v={r.utilidadAntesImpuestos} b />
        <details open={r.impuestoConfiguracion.activo}><summary className="cursor-pointer font-bold">Impuestos (-)</summary><RowsByType items={r.impuestosPorTipo} />{r.impuestoConfiguracion.activo ? <Row l={`${r.impuestoConfiguracion.nombre} (${r.impuestoConfiguracion.tasa}%)`} v={r.impuestoCalculado} className="rounded-md bg-yellow-100 px-2 text-yellow-950" /> : null}</details>
        <Row l="Total impuestos" v={r.impuestos} b className={r.impuestoConfiguracion.activo ? "rounded-md bg-yellow-100 px-2 text-yellow-950" : ""} />
        <Row l="Utilidad neta" v={r.utilidadNeta} b />
      </div>
    </div>
  );
}
