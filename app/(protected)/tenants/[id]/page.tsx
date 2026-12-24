import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ExternalLink } from "lucide-react";
import NoAcceso from "@/components/noAccess";
import { Button } from "@/components/ui/button";
import { tienePermiso } from "@/lib/authz";
import { textoDia } from "@/lib/fecha-clinica";
import { buildTenantLoginUrl } from "@/lib/tenant-url";
import { cn } from "@/lib/utils";
import { PaginaSitio, SUBTITULO, TITULO } from "../../dashboard-admin/components/PaginaSitio";
import { getClinica, getPaquetesParaElegir } from "../clinicas-datos";
import { dolares, periodoDe, textoVence } from "../clinicas-tipos";
import { EstadoClinica } from "../components/EstadoClinica";
import { ModuloOdontologia } from "../components/ModuloOdontologia";
import { PlanClinica } from "../components/PlanClinica";
import { ZonaRiesgo } from "../components/ZonaRiesgo";

const TARJETA = "rounded-xl border bg-background p-5";
const fecha = (dia: string) => textoDia(dia, "d MMM yyyy");

export default async function ClinicaPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await tienePermiso("ver_tenants"))) return <NoAcceso />;

  const clinica = await getClinica((await params).id);
  if (!clinica) notFound();

  const puedeGestionar = await tienePermiso("gestionar_tenants");
  const paquetes = puedeGestionar ? await getPaquetesParaElegir() : [];
  const activa = clinica.estado !== "desactivada" && clinica.estado !== "sin-pagar";
  const activos = clinica.equipo.filter((usuario) => usuario.activo).length;

  return (
    <PaginaSitio>
      <Link href="/tenants" className="-ml-1 inline-flex h-9 items-center gap-1 rounded-md pr-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600">
        <ChevronLeft className="size-4" aria-hidden />
        Clínicas
      </Link>

      <header className="mt-1 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 data-no-auto-translate="true" className={cn(TITULO, "break-words")}>{clinica.nombre}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
            <EstadoClinica estado={clinica.estado} />
            {activa ? <span>{textoVence(clinica.dias)}</span> : null}
            <span>Cliente desde {fecha(clinica.desde)}</span>
          </p>
        </div>
        <Button asChild variant="outline" className="h-10">
          <a href={buildTenantLoginUrl(clinica.slug)} target="_blank" rel="noreferrer">
            Abrir su página
            <ExternalLink aria-hidden />
          </a>
        </Button>
      </header>

      <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-4">
          <section className={TARJETA}>
            <h2 className={cn(SUBTITULO, "mb-4")}>Plan</h2>
            {puedeGestionar ? (
              <PlanClinica
                // Tras guardar, el formulario parte de los datos nuevos.
                key={[clinica.paqueteId, clinica.periodo, clinica.vence, clinica.estado].join("|")}
                plan={{ id: clinica.id, paqueteId: clinica.paqueteId, periodo: clinica.periodo, vence: clinica.vence, enPrueba: clinica.estado === "prueba", hoy: clinica.hoy, usuarios: clinica.usuarios }}
                paquetes={paquetes}
              />
            ) : (
              <p className="text-[15px]">{clinica.plan}, pago {periodoDe(clinica.periodo).label.toLowerCase()}. {clinica.vence ? `Acceso hasta el ${fecha(clinica.vence)}.` : ""}</p>
            )}
          </section>

          <section className={TARJETA}>
            <h2 className={cn(SUBTITULO, "mb-3")}>Especialidad</h2>
            {puedeGestionar ? <ModuloOdontologia id={clinica.id} activo={clinica.odontologia} /> : <p className="text-[15px]">{clinica.odontologia ? "Odontología" : "Consultorio general"}</p>}
          </section>

          <section className={TARJETA}>
            <h2 className={cn(SUBTITULO, "mb-1")}>Pagos de la suscripción</h2>
            {clinica.cobros.length === 0 ? (
              <p className="text-sm text-muted-foreground">Todavía no ha pagado por el sitio.</p>
            ) : (
              <ul className="divide-y">
                {clinica.cobros.map((cobro) => (
                  <li key={cobro.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium">{cobro.detalle}</p>
                      <p className="text-sm text-muted-foreground">{fecha(cobro.dia)}</p>
                    </div>
                    <div className="text-right">
                      <p className={cn("text-[15px] font-semibold tabular-nums", !cobro.pagado && "font-medium text-muted-foreground")}>{cobro.moneda === "USD" ? dolares(cobro.monto) : `${cobro.moneda} ${cobro.monto}`}</p>
                      {cobro.pagado ? null : <p className="text-sm text-muted-foreground">{cobro.situacion}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {puedeGestionar && !clinica.esDelSitio ? (
            <section className={TARJETA}>
              <h2 className={cn(SUBTITULO, "mb-3")}>Acceso de la clínica</h2>
              <ZonaRiesgo clinica={{ id: clinica.id, nombre: clinica.nombre, activa, usuarios: activos, pacientes: clinica.pacientes, citas: clinica.citas, pagos: clinica.pagos }} />
            </section>
          ) : null}
        </div>

        <div className="min-w-0 space-y-4">
          <section className={TARJETA}>
            <h2 className={cn(SUBTITULO, "mb-3")}>Contacto</h2>
            <div data-no-auto-translate="true" className="space-y-1 text-[15px]">
              <p>{clinica.contacto ?? "Sin nombre de contacto"}</p>
              {clinica.correo ? <p><a href={`mailto:${clinica.correo}`} className="break-all text-cyan-800 underline-offset-4 hover:underline dark:text-cyan-300">{clinica.correo}</a></p> : null}
              {clinica.telefono ? <p><a href={`tel:${clinica.telefono}`} className="text-cyan-800 underline-offset-4 hover:underline dark:text-cyan-300">{clinica.telefono}</a></p> : null}
            </div>
          </section>

          <section className={TARJETA}>
            <h2 className={cn(SUBTITULO, "mb-3")}>Uso</h2>
            <dl className="space-y-2 text-[15px]">
              {[
                ["Usuarios activos", `${clinica.usuarios} de ${clinica.maxUsuarios}`],
                ["Pacientes", clinica.pacientes.toLocaleString("en-US")],
                ["Citas", clinica.citas.toLocaleString("en-US")],
                ["Pagos recibidos", clinica.pagos.toLocaleString("en-US")],
                ["Última actividad", clinica.ultimaActividad ? fecha(clinica.ultimaActividad) : "Ninguna"],
              ].map(([nombre, valor]) => (
                <div key={nombre} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{nombre}</dt>
                  <dd className="font-medium tabular-nums">{valor}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className={TARJETA}>
            <h2 className={cn(SUBTITULO, "mb-2")}>Usuarios</h2>
            {clinica.equipo.length === 0 ? <p className="text-sm text-muted-foreground">No tiene usuarios.</p> : null}
            <ul data-no-auto-translate="true" className="max-h-96 divide-y overflow-y-auto">
              {clinica.equipo.map((usuario) => (
                <li key={usuario.id} className={cn("py-2.5", !usuario.activo && "text-muted-foreground")}>
                  <p className="truncate text-[15px] font-medium">{usuario.usuario}</p>
                  <p className="truncate text-sm text-muted-foreground">{usuario.activo ? usuario.rol : "Desactivado"}{usuario.correo ? `, ${usuario.correo}` : ""}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </PaginaSitio>
  );
}
