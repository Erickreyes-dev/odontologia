import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getSession } from "@/auth";
import NoAccess from "@/components/noAccess";
import { conMayuscula, diaEnZona, textoDia } from "@/lib/fecha-clinica";
import { getZonaClinica } from "@/lib/zona-clinica";
import { getReservacionesCitas } from "./actions";

export default async function ReservacionesCitasPage() {
  const session = await getSession();
  if (!session?.Permiso?.includes("ver_citas")) {
    return <NoAccess />;
  }

  const [reservaciones, zona] = await Promise.all([getReservacionesCitas(), getZonaClinica()]);

  return (
    <div className="-mx-2 -mb-2 min-h-[calc(100svh-3.75rem)] bg-slate-100/70 p-4 dark:bg-transparent">
      <div className="mx-auto max-w-4xl">
        <Link href="/citas" className="inline-flex items-center gap-1 text-sm font-medium text-cyan-800 hover:underline dark:text-cyan-300">
          <ChevronLeft className="size-4" aria-hidden />
          Agenda
        </Link>
        <h1 className="mt-1 font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight">Solicitudes de tu página</h1>
        <p className="mb-4 text-sm text-muted-foreground">Todas las que han llegado, de la más reciente a la más antigua.</p>

        <div className="overflow-hidden rounded-xl border bg-background">
          {reservaciones.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-muted-foreground">Todavía no llega ninguna solicitud.</p>
          ) : (
            <ul className="divide-y">
              {reservaciones.map((reservacion) => (
                <li key={reservacion.id} className="grid gap-x-6 gap-y-1 px-4 py-3.5 text-sm sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]">
                  <div className="min-w-0">
                    <h2 data-no-auto-translate="true" className="font-semibold">{reservacion.nombrePaciente}</h2>
                    <p className="text-muted-foreground">{reservacion.motivo}</p>
                  </div>
                  <div className="min-w-0 text-muted-foreground">
                    <a className="block hover:underline" href={`tel:${reservacion.telefonoPaciente.replace(/[^\d+]/g, "")}`}>{reservacion.telefonoPaciente}</a>
                    <a className="block break-all hover:underline" href={`mailto:${reservacion.correoPaciente}`}>{reservacion.correoPaciente}</a>
                  </div>
                  <div className="sm:text-right">
                    <p className="font-medium">{conMayuscula(textoDia(reservacion.dia, "EEE d 'de' MMM yyyy"))}</p>
                    <p className="text-muted-foreground">Llegó el {textoDia(diaEnZona(reservacion.createAt, zona), "d 'de' MMM")}</p>
                    <p className={reservacion.estado === "Sin responder" ? "font-medium text-amber-800 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-400"}>
                      {reservacion.estado}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
