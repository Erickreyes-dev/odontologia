import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import Link from "next/link";
import { ContabilidadExcelButton } from "./components/contabilidad-excel-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const links = [
  ["Dashboard financiero", "/contabilidad/dashboard-financiero"],
  ["Ingresos", "/contabilidad/ingresos"],
  ["Honorarios médicos", "/contabilidad/honorarios"],
  ["Egresos", "/contabilidad/egresos"],
  ["Estado de resultados", "/contabilidad/estado-resultados"],
  ["Catálogos", "/contabilidad/catalogos"],
  ["Equipos e instrumentos", "/contabilidad/equipos-instrumentos"],
];

export default async function ContabilidadPage() {
  if (!(await tienePermiso("ver_contabilidad"))) return <NoAcceso />;

  return <div className="space-y-6 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Contabilidad y finanzas</h1><ContabilidadExcelButton /></div><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{links.map(([title,url]) => <Link key={url} href={url}><Card className="h-full transition hover:border-primary"><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">Gestionar {title.toLowerCase()}.</CardContent></Card></Link>)}</div></div>;
}
