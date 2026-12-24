import Link from "next/link";
import { ChevronRight, Landmark, ShieldAlert } from "lucide-react";
import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import { getResumenDelSitio } from "../tenants/clinicas-datos";
import { dolares, textoVence, type ClinicaBase } from "../tenants/clinicas-tipos";
import { EstadoClinica } from "../tenants/components/EstadoClinica";
import { PaginaSitio, SUBTITULO, TITULO } from "./components/PaginaSitio";

const FILA = "flex items-center gap-3 px-5 py-3 hover:bg-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600";

function FilaClinica({ clinica, detalle, enlazar }: { clinica: ClinicaBase; detalle: string; enlazar: boolean }) {
  const contenido = (
    <>
      <div className="min-w-0 flex-1">
        <p data-no-auto-translate="true" className="truncate text-[15px] font-semibold">{clinica.nombre}</p>
        <p className="truncate text-sm text-muted-foreground">{detalle}</p>
      </div>
      <EstadoClinica estado={clinica.estado} className="shrink-0" />
    </>
  );
  return enlazar ? (
    <Link href={`/tenants/${clinica.id}`} className={FILA}>
      {contenido}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  ) : (
    <div className="flex items-center gap-3 px-5 py-3">{contenido}</div>
  );
}

export default async function ResumenDelSitioPage() {
  if (!(await tienePermiso("ver_dashboard_admin"))) return <NoAcceso />;

  const [resumen, enlazar] = await Promise.all([getResumenDelSitio(), tienePermiso("ver_tenants")]);
  const { totales } = resumen;
  const mes = textoDia(resumen.hoy, "MMMM");

  return (
    <PaginaSitio>
      <h1 className={TITULO}>Resumen del sitio</h1>

      {resumen.accesosExtranos > 0 ? (
        <Link href="/dashboard-admin/accesos" className="mt-4 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-[15px] text-amber-950 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/60">
          <ShieldAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span className="flex-1">
            {resumen.accesosExtranos === 1 ? "Una cuenta de otra clínica tiene" : `${resumen.accesosExtranos} cuentas de otras clínicas tienen`} permisos para administrar el sitio. Ya no funcionan, pero conviene quitarlos.{" "}
            <span className="font-semibold underline underline-offset-4">Revisar</span>
          </span>
        </Link>
      ) : null}

      {resumen.transferencias > 0 ? (
        <Link href="/dashboard-admin/transferencias" className="mt-4 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-[15px] text-amber-950 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/60">
          <Landmark className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span className="flex-1">
            {resumen.transferencias === 1 ? "Hay 1 transferencia" : `Hay ${resumen.transferencias} transferencias`} por revisar.{" "}
            <span className="font-semibold underline underline-offset-4">Revisar</span>
          </span>
        </Link>
      ) : null}

      <section aria-label="Cifras del sitio" className="mt-4 grid gap-x-10 gap-y-5 rounded-xl border bg-background p-5 sm:grid-cols-[auto_1fr]">
        <div>
          <p className="text-sm text-muted-foreground">Cobrado en {mes}</p>
          <p className="font-[family-name:var(--font-landing)] text-[2rem] font-bold leading-10 tracking-tight tabular-nums">{dolares(resumen.cobradoMes)}</p>
          <p className="text-sm text-muted-foreground">{dolares(resumen.cobradoTotal)} desde el inicio</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t pt-5 sm:grid-cols-4 sm:border-l sm:border-t-0 sm:pl-10 sm:pt-0">
          {[
            ["Con plan pagado", totales.alDia, `de ${totales.total} ${totales.total === 1 ? "clínica" : "clínicas"}`],
            ["En prueba", totales.prueba, "gratis"],
            ["Vencidas", totales.vencidas, "sin acceso"],
            ["Ingreso mensual", dolares(Math.round(resumen.ingresoMensual)), "según sus planes"],
          ].map(([nombre, valor, nota]) => (
            <div key={nombre}>
              <dt className="text-sm text-muted-foreground">{nombre}</dt>
              <dd className="font-[family-name:var(--font-landing)] text-xl font-semibold leading-8 tabular-nums">{valor}</dd>
              <dd className="text-sm text-muted-foreground">{nota}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <section className="overflow-hidden rounded-xl border bg-background">
          <h2 className={cn(SUBTITULO, "px-5 pb-2 pt-4")}>Necesitan tu atención</h2>
          {resumen.atencion.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-muted-foreground">Ninguna clínica está vencida ni por vencer.</p>
          ) : (
            <ul className="divide-y border-t">
              {resumen.atencion.map((clinica) => (
                <li key={clinica.id}><FilaClinica clinica={clinica} detalle={`${textoVence(clinica.dias)}, ${clinica.plan}`} enlazar={enlazar} /></li>
              ))}
            </ul>
          )}
          {resumen.masAtencion > 0 ? <p className="border-t px-5 py-3 text-sm text-muted-foreground">y {resumen.masAtencion} más</p> : null}
        </section>

        <section className="overflow-hidden rounded-xl border bg-background">
          <div className="flex items-baseline justify-between px-5 pb-2 pt-4">
            <h2 className={SUBTITULO}>Clínicas nuevas</h2>
            {enlazar ? <Link href="/tenants" className="text-sm font-medium text-cyan-800 underline-offset-4 hover:underline dark:text-cyan-300">Ver todas</Link> : null}
          </div>
          {resumen.recientes.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-muted-foreground">Todavía no hay clínicas.</p>
          ) : (
            <ul className="divide-y border-t">
              {resumen.recientes.map((clinica) => (
                <li key={clinica.id}>
                  <FilaClinica clinica={clinica} detalle={`Desde el ${textoDia(clinica.desde, "d MMM yyyy")}, ${clinica.pacientes} ${clinica.pacientes === 1 ? "paciente" : "pacientes"}`} enlazar={enlazar} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </PaginaSitio>
  );
}
