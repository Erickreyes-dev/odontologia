"use client";

import Link from "next/link";
import { CalendarPlus, ChevronLeft, ClipboardPlus, Mail, Pencil, Phone, TriangleAlert } from "lucide-react";
import type { ComponentProps } from "react";
import { Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { conMayuscula, hora12, textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import type { AlertaClinica, CitaPerfil } from "../perfil-tipos";
import { BotonWhatsapp } from "./BotonWhatsapp";
import { PerfilSecciones } from "./PerfilSecciones";

const CIFRA = "font-[family-name:var(--font-landing)] text-lg font-semibold leading-7";
const ENLACE = "text-sm font-medium text-cyan-800 underline-offset-4 hover:underline dark:text-cyan-300";

type Props = ComponentProps<typeof PerfilSecciones> & {
  edad: string | null;
  alertas: { tieneExpediente: boolean; alergias: string; otras: AlertaClinica[] };
  debe: number;
  vencido: number;
  proxima: CitaPerfil | null;
  ultima: CitaPerfil | null;
  /** El día en que debe volver, si todavía no tiene cita. */
  control: string | null;
};

/** Se arma en el navegador por lo mismo que Inicio: así siempre se actualiza al guardar algo en la misma página. */
export function PerfilPaciente({ edad, alertas, debe, vencido, proxima, ultima, control, ...secciones }: Props) {
  const { paciente, puede, hoy, planes } = secciones;
  const nombre = `${paciente.nombre} ${paciente.apellido}`;
  const planActivo = planes.find((plan) => plan.estado === "ACTIVO");
  const activos = planes.filter((plan) => plan.estado === "ACTIVO").length;

  return (
    <div className="-mx-2 -mb-2 min-h-[calc(100svh-3.75rem)] bg-slate-100/70 p-4 dark:bg-transparent">
      <div className="mx-auto max-w-[80rem]">
        <Link href="/pacientes" className="-ml-1 inline-flex h-9 items-center gap-1 rounded-md pr-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600">
          <ChevronLeft className="size-4" aria-hidden />
          Pacientes
        </Link>

        <header className="mt-1 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-x-3 font-[family-name:var(--font-landing)] text-[1.75rem] font-semibold leading-9 tracking-tight">
              <span data-no-auto-translate="true" className="break-words">{nombre}</span>
              {paciente.activo ? null : <span className="rounded-full bg-slate-200 px-2.5 py-0.5 font-sans text-[13px] font-medium leading-5 tracking-normal text-slate-700 dark:bg-slate-800 dark:text-slate-200">Inactivo</span>}
            </h1>
            <p className="mt-1 text-[15px] text-muted-foreground">
              {[edad, paciente.genero, paciente.identidad].filter(Boolean).join(" · ")}
            </p>
            <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
              {paciente.telefono ? (
                <a href={`tel:${paciente.telefono.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-8 items-center gap-1.5 underline-offset-4 hover:underline">
                  <Phone className="size-4 text-muted-foreground" aria-hidden />{paciente.telefono}
                </a>
              ) : null}
              {paciente.correo ? (
                <a href={`mailto:${paciente.correo}`} data-no-auto-translate="true" className="inline-flex min-h-8 min-w-0 items-center gap-1.5 break-all underline-offset-4 hover:underline">
                  <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden />{paciente.correo}
                </a>
              ) : null}
            </div>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap [&>*]:h-10">
            {puede.crearCitas ? (
              <Button asChild variant="brand" className="col-span-2">
                <Link href={`/citas?nueva=1&pacienteId=${paciente.id}`} prefetch={false}><CalendarPlus aria-hidden />Nueva cita</Link>
              </Button>
            ) : null}
            <Button asChild variant="outline"><Link href={`/pacientes/${paciente.id}/expediente-clinico`}><ClipboardPlus aria-hidden />Expediente</Link></Button>
            <BotonWhatsapp pacienteId={paciente.id} />
            {puede.editar ? <Button asChild variant="outline" className="col-span-2"><Link href={`/pacientes/${paciente.id}/edit`}><Pencil aria-hidden />Editar datos</Link></Button> : null}
          </div>
        </header>

        {alertas.alergias || alertas.otras.length > 0 ? (
          <section
            aria-label="Alertas médicas"
            className={cn(
              "mt-4 flex items-start gap-3 rounded-xl border px-5 py-3 text-[15px]",
              alertas.alergias
                ? "border-red-300 bg-red-50 text-red-950 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100"
                : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100",
            )}
          >
            <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
            <div className="min-w-0 space-y-0.5 break-words">
              {alertas.alergias ? <p className="font-semibold">Alergias: {alertas.alergias}</p> : null}
              {alertas.otras.length > 0 ? <p>{alertas.otras.map((alerta) => (alerta.detalle ? `${alerta.nombre}: ${alerta.detalle}` : alerta.nombre)).join(". ")}.</p> : null}
            </div>
          </section>
        ) : null}
        {!alertas.tieneExpediente ? (
          <p className="mt-4 rounded-xl border bg-background px-5 py-3 text-sm text-muted-foreground">
            Todavía no tiene expediente clínico, así que aquí no se ven alergias ni enfermedades.{" "}
            {puede.editar ? <Link href={`/pacientes/${paciente.id}/expediente-clinico`} className={ENLACE}>Llenarlo</Link> : null}
          </p>
        ) : null}

        <dl aria-label="Resumen del paciente" className="mt-4 grid grid-cols-2 gap-x-6 gap-y-5 rounded-xl border bg-background p-5 lg:grid-cols-4">
          <div className="min-w-0">
            <dt className="text-sm text-muted-foreground">Debe</dt>
            <dd className={CIFRA}><Money value={debe} /></dd>
            <dd className="text-sm text-muted-foreground">
              {vencido > 0 ? <span className="mr-2 font-medium text-amber-800 dark:text-amber-300"><Money value={vencido} /> vencido</span> : null}
              {debe === 0 ? "Está al día" : puede.verCobros ? <Link href={`/pagos?pacienteId=${paciente.id}`} prefetch={false} className={ENLACE}>Cobrar</Link> : null}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-sm text-muted-foreground">Próxima cita</dt>
            <dd className={CIFRA}>{proxima ? `${proxima.dia === hoy ? "Hoy" : conMayuscula(textoDia(proxima.dia, "EEE d MMM"))}, ${hora12(proxima.hora)}` : "Sin agendar"}</dd>
            {proxima ? <dd className="truncate text-sm text-muted-foreground">{proxima.motivo || proxima.medico}</dd> : null}
            {!proxima && control ? <dd className={cn("text-sm", control < hoy ? "font-medium text-amber-800 dark:text-amber-300" : "text-muted-foreground")}>{control < hoy ? "Debió volver" : "Debe volver"} el {textoDia(control, "d MMM yyyy")}</dd> : null}
          </div>
          <div className="min-w-0">
            <dt className="text-sm text-muted-foreground">Última visita</dt>
            <dd className={CIFRA}>{ultima ? textoDia(ultima.dia, "d MMM yyyy") : "Ninguna"}</dd>
            {ultima ? <dd className="truncate text-sm text-muted-foreground">{ultima.consulta?.servicios.map((servicio) => servicio.nombre).join(", ") || ultima.motivo || ultima.medico}</dd> : null}
          </div>
          <div className="min-w-0">
            <dt className="text-sm text-muted-foreground">Tratamiento en curso</dt>
            <dd data-no-auto-translate="true" className={cn(CIFRA, "break-words lg:truncate")}>{planActivo?.nombre ?? "Ninguno"}</dd>
            {planActivo ? <dd className="text-sm text-muted-foreground">{planActivo.hechos} de {planActivo.pasos} pasos hechos{activos > 1 ? ` y ${activos - 1} más` : ""}</dd> : null}
          </div>
        </dl>

        <PerfilSecciones {...secciones} />
      </div>
    </div>
  );
}
