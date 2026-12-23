"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { conMayuscula, horaEnZona, sumarDias, sumarMeses, textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import type { CitaAgenda, DoctorAgenda, InicioFormulario, ListaCitas, PermisosAgenda, Solicitud, Vista } from "../agenda-tipos";
import { MiniMes, VistaMes } from "./Calendarios";
import { CitaDetalle } from "./CitaDetalle";
import { CitaFormulario } from "./CitaFormulario";
import { SolicitudesWeb } from "./SolicitudesWeb";
import { VistaDia } from "./VistaDia";
import { VistaLista } from "./VistaLista";

type Props = {
  vista: Vista;
  fecha: string;
  hoy: string;
  /** Hora de la clínica al cargar, "HH:mm". */
  ahora: string;
  zona: string;
  citas: CitaAgenda[];
  lista: ListaCitas | null;
  medicos: DoctorAgenda[];
  solicitudes: Solicitud[];
  diasConCitas: string[];
  permisos: PermisosAgenda;
  /** Abre el formulario al entrar, por ejemplo desde la ficha del paciente. */
  inicio: InicioFormulario | null;
};

const NOMBRES: Record<Vista, string> = { dia: "Día", mes: "Mes", lista: "Lista" };
const urlVista = (vista: Vista, fecha: string) => (vista === "lista" ? "/citas?vista=lista" : `/citas?${vista === "mes" ? "vista=mes&" : ""}fecha=${fecha}`);

export function AgendaClient({ vista, fecha, hoy, ahora: ahoraInicial, zona, citas, lista, medicos, solicitudes, diasConCitas, permisos, inicio }: Props) {
  const router = useRouter();
  const [ahora, setAhora] = useState(ahoraInicial);
  const [detalle, setDetalle] = useState<CitaAgenda | null>(null);
  const [formulario, setFormulario] = useState<InicioFormulario | null>(inicio);

  useEffect(() => {
    const reloj = setInterval(() => setAhora(horaEnZona(new Date(), zona)), 30_000);
    return () => clearInterval(reloj);
  }, [zona]);

  const cerrarFormulario = () => {
    setFormulario(null);
    // Se quita de la dirección lo que abrió el formulario, para que actualizar la página no lo abra otra vez.
    if (inicio) router.replace(urlVista(vista, fecha), { scroll: false });
  };

  const guardada = (dia: string) => {
    setFormulario(null);
    // Se muestra el día de la cita para confirmar que quedó donde debía.
    if (vista === "dia") router.push(urlVista("dia", dia), { scroll: false });
    else if (inicio) router.replace(urlVista(vista, fecha), { scroll: false });
    router.refresh();
  };

  const mover = (pasos: number) => urlVista(vista, vista === "mes" ? sumarMeses(`${fecha.slice(0, 7)}-01`, pasos) : sumarDias(fecha, pasos));
  const titulo = vista === "dia" ? textoDia(fecha, "EEEE d 'de' MMMM") : vista === "mes" ? textoDia(fecha, "MMMM yyyy") : "citas";
  const otroAno = vista === "dia" && fecha.slice(0, 4) !== hoy.slice(0, 4);

  return (
    <>
      <header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight">
          {conMayuscula(titulo)}
          {otroAno ? ` ${fecha.slice(0, 4)}` : ""}
        </h1>
        {vista !== "lista" ? (
          <nav aria-label="Cambiar fecha" className="flex gap-1.5">
            <Button asChild variant="outline" size="icon">
              <Link href={mover(-1)} prefetch={false} scroll={false} aria-label={vista === "mes" ? "Mes anterior" : "Día anterior"}>
                <ChevronLeft aria-hidden />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={urlVista(vista, hoy)} prefetch={false} scroll={false}>Hoy</Link>
            </Button>
            <Button asChild variant="outline" size="icon">
              <Link href={mover(1)} prefetch={false} scroll={false} aria-label={vista === "mes" ? "Mes siguiente" : "Día siguiente"}>
                <ChevronRight aria-hidden />
              </Link>
            </Button>
          </nav>
        ) : null}
        <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
          <nav aria-label="Vista" className="flex flex-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900">
            {(Object.keys(NOMBRES) as Vista[]).map((opcion) => (
              <Link
                key={opcion}
                href={urlVista(opcion, fecha)}
                prefetch={false}
                aria-current={vista === opcion ? "page" : undefined}
                className={cn(
                  "flex h-8 flex-1 items-center justify-center rounded-md px-3.5 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
                  vista === opcion && "bg-white text-foreground shadow-sm dark:bg-slate-700",
                )}
              >
                {NOMBRES[opcion]}
              </Link>
            ))}
          </nav>
          {permisos.crear ? (
            <Button type="button" variant="brand" className="h-10" onClick={() => setFormulario({ dia: vista === "dia" && fecha >= hoy ? fecha : hoy })}>
              <Plus aria-hidden />
              Nueva cita
            </Button>
          ) : null}
        </div>
      </header>

      {vista === "dia" ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="min-w-0">
            {solicitudes.length > 0 ? (
              <a href="#solicitudes" className="mb-3 flex items-center justify-between rounded-xl border bg-background px-4 py-3 text-sm font-medium xl:hidden">
                Solicitudes de tu página
                <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-cyan-300 px-1.5 text-xs font-bold text-[#062a38]">{solicitudes.length}</span>
              </a>
            ) : null}
            <VistaDia
              citas={citas}
              medicos={medicos}
              esHoy={fecha === hoy}
              ahora={ahora}
              puedeCrear={permisos.crear}
              onVer={setDetalle}
              onNueva={(medicoId, hora) => setFormulario({ medicoId, hora, dia: fecha })}
            />
          </div>
          <aside className="grid content-start gap-4 md:grid-cols-2 xl:grid-cols-1">
            <SolicitudesWeb
              solicitudes={solicitudes}
              hoy={hoy}
              puedeCrear={permisos.crear}
              puedeMarcar={permisos.crear || permisos.editar}
              onAgendar={(solicitud) => setFormulario({ solicitud })}
            />
            <MiniMes fecha={fecha} hoy={hoy} diasConCitas={diasConCitas} />
          </aside>
        </div>
      ) : vista === "mes" ? (
        <VistaMes fecha={fecha} hoy={hoy} citas={citas} onVer={setDetalle} />
      ) : lista ? (
        <VistaLista lista={lista} hoy={hoy} onVer={setDetalle} />
      ) : null}

      <CitaDetalle
        cita={detalle}
        puedeEditar={permisos.editar}
        onClose={() => setDetalle(null)}
        onEditar={(cita) => {
          setDetalle(null);
          setFormulario({ cita });
        }}
      />
      <CitaFormulario
        inicio={formulario}
        hoy={hoy}
        zona={zona}
        citas={vista === "lista" ? (lista?.citas ?? []) : citas}
        permisos={permisos}
        onClose={cerrarFormulario}
        onGuardada={guardada}
      />
    </>
  );
}
