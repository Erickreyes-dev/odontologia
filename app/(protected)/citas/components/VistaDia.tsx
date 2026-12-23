"use client";

import Link from "next/link";
import { useMemo, useState, type MouseEvent } from "react";
import { Plus } from "lucide-react";
import { aHora, aMinutos, hora12 } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import type { CitaAgenda, DoctorAgenda } from "../agenda-tipos";
import { EstadoCita } from "./estado-cita";

const PX_HORA = 80;
/** El sistema no guarda cuánto dura una cita: todas ocupan una hora, o menos si la siguiente empieza antes. */
const DURACION = 60;
const MINIMO = 30;
const CON_BOTON = 82;

type Bloque = { cita: CitaAgenda; inicio: number; duracion: number; carril: number; carriles: number };

function acomodar(citas: CitaAgenda[], siguientes: Set<string>): Bloque[] {
  const orden = [...citas].sort((a, b) => a.hora.localeCompare(b.hora));
  const bloques = orden.map((cita, i): Bloque => {
    const inicio = aMinutos(cita.hora);
    const proxima = orden.slice(i + 1).find((otra) => aMinutos(otra.hora) > inicio);
    const espacio = proxima ? aMinutos(proxima.hora) - inicio : Infinity;
    const ideal = siguientes.has(cita.id) ? CON_BOTON : DURACION;
    return { cita, inicio, duracion: Math.max(MINIMO, Math.min(ideal, espacio)), carril: 0, carriles: 1 };
  });

  // Las que aun así se enciman se reparten el ancho de la columna.
  let grupo: Bloque[] = [];
  let fin = -1;
  const cerrar = () => grupo.forEach((bloque) => (bloque.carriles = Math.max(...grupo.map((otro) => otro.carril)) + 1));
  for (const bloque of bloques) {
    if (bloque.inicio >= fin) {
      cerrar();
      grupo = [];
      fin = -1;
    }
    const ocupados = grupo.filter((otro) => otro.inicio + otro.duracion > bloque.inicio).map((otro) => otro.carril);
    while (ocupados.includes(bloque.carril)) bloque.carril += 1;
    grupo.push(bloque);
    fin = Math.max(fin, bloque.inicio + bloque.duracion);
  }
  cerrar();
  return bloques;
}

type Props = {
  citas: CitaAgenda[];
  medicos: DoctorAgenda[];
  esHoy: boolean;
  /** Hora de la clínica en este momento, "HH:mm". */
  ahora: string;
  puedeCrear: boolean;
  onVer: (cita: CitaAgenda) => void;
  onNueva: (medicoId: string, hora: string) => void;
};

export function VistaDia({ citas, medicos, esHoy, ahora, puedeCrear, onVer, onNueva }: Props) {
  const minutoActual = aMinutos(ahora);
  // Varios doctores pueden tener su próxima cita a la misma hora: se destacan todas.
  const siguientes = useMemo(() => {
    const pendientes = esHoy ? citas.filter((cita) => cita.estado === "programada" && aMinutos(cita.hora) > minutoActual - DURACION) : [];
    return new Set(pendientes.filter((cita) => cita.hora === pendientes[0].hora).map((cita) => cita.id));
  }, [citas, esHoy, minutoActual]);

  const columnas = useMemo(() => {
    const conocidos = new Set(medicos.map((medico) => medico.id));
    // Quien ya no está activo, pero tiene citas este día, también necesita su columna.
    const otros = citas.filter((cita) => !conocidos.has(cita.medicoId)).map((cita) => ({ id: cita.medicoId, nombre: cita.medico }));
    const todos = [...medicos, ...new Map(otros.map((medico) => [medico.id, medico])).values()];
    return todos.map((medico) => ({
      ...medico,
      bloques: acomodar(citas.filter((cita) => cita.medicoId === medico.id), siguientes),
    }));
  }, [citas, medicos, siguientes]);

  const desde = Math.min(8, ...citas.map((cita) => Math.floor(aMinutos(cita.hora) / 60)));
  const hasta = Math.min(24, Math.max(18, ...citas.map((cita) => Math.floor(aMinutos(cita.hora) / 60) + 2)));
  const horas = Array.from({ length: hasta - desde }, (_, i) => desde + i);
  const y = (minutos: number) => ((minutos - desde * 60) / 60) * PX_HORA;
  const alto = horas.length * PX_HORA;

  return (
    <>
      <div className="hidden overflow-x-auto rounded-xl border bg-background md:block">
        <div style={{ minWidth: `${4 + columnas.length * 11}rem` }}>
          <div className="flex border-b pl-16">
            {columnas.map((medico) => (
              <h2 key={medico.id} data-no-auto-translate="true" className="min-w-0 flex-1 truncate border-l px-4 py-3 text-sm font-semibold">
                {medico.nombre}
              </h2>
            ))}
          </div>
          <div className="relative flex" style={{ height: alto }}>
            <div className="relative w-16 shrink-0" aria-hidden>
              {horas.map((hora) => (
                <span key={hora} className="absolute left-3 text-[13px] tabular-nums text-muted-foreground" style={{ top: y(hora * 60) + 4 }}>
                  {hora % 12 || 12}:00
                </span>
              ))}
            </div>
            {columnas.map((medico) => (
              <Columna key={medico.id} medico={medico} alto={alto} desde={desde} puedeCrear={puedeCrear} onNueva={onNueva}>
                {medico.bloques.map((bloque) => (
                  <BloqueCita key={bloque.cita.id} bloque={bloque} top={y(bloque.inicio)} sigue={siguientes.has(bloque.cita.id)} onVer={onVer} />
                ))}
              </Columna>
            ))}
            {esHoy && minutoActual >= desde * 60 && minutoActual < hasta * 60 ? (
              <div className="pointer-events-none absolute left-14 right-0 h-0.5 bg-red-600 dark:bg-red-500" style={{ top: y(minutoActual) }}>
                <span className="absolute -left-1 -top-1 size-2.5 rounded-full bg-red-600 dark:bg-red-500" />
                <span className="sr-only">Son las {hora12(ahora)}</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <ListaMovil citas={citas} siguientes={siguientes} onVer={onVer} />
    </>
  );
}

function Columna({
  medico,
  alto,
  desde,
  puedeCrear,
  onNueva,
  children,
}: {
  medico: DoctorAgenda;
  alto: number;
  desde: number;
  puedeCrear: boolean;
  onNueva: Props["onNueva"];
  children: React.ReactNode;
}) {
  const [espacio, setEspacio] = useState<number | null>(null);
  const minutosEn = (event: MouseEvent<HTMLDivElement>) => {
    const arriba = event.clientY - event.currentTarget.getBoundingClientRect().top;
    return desde * 60 + Math.floor(Math.max(0, arriba) / (PX_HORA / 2)) * 30;
  };
  // Es un atajo para el ratón: con el teclado se usa "Nueva cita", que pide los mismos datos.
  const atajo = puedeCrear
    ? {
        onMouseMove: (event: MouseEvent<HTMLDivElement>) => setEspacio(event.target === event.currentTarget ? minutosEn(event) : null),
        onMouseLeave: () => setEspacio(null),
        onClick: (event: MouseEvent<HTMLDivElement>) => event.target === event.currentTarget && onNueva(medico.id, aHora(minutosEn(event))),
      }
    : {};

  return (
    <div
      {...atajo}
      className={cn("relative min-w-0 flex-1 border-l", puedeCrear && "cursor-pointer")}
      style={{
        height: alto,
        backgroundImage: "linear-gradient(to bottom, hsl(var(--border)) 1px, transparent 1px)",
        backgroundSize: `100% ${PX_HORA}px`,
      }}
    >
      {espacio !== null ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-2 flex items-center gap-1.5 rounded-lg border border-dashed border-cyan-600 px-3 text-sm font-medium text-cyan-800 dark:border-cyan-400 dark:text-cyan-300"
          style={{ top: ((espacio - desde * 60) / 60) * PX_HORA + 3, height: PX_HORA / 2 - 5 }}
        >
          <Plus className="size-4" />
          {hora12(aHora(espacio))}
        </div>
      ) : null}
      {children}
    </div>
  );
}

const estiloCita = (estado: string, sigue: boolean) =>
  sigue
    ? "border-[#062a38] bg-[#062a38] text-white dark:border-cyan-400/60"
    : estado === "programada"
      ? "border-cyan-200 bg-cyan-50 hover:border-cyan-400 dark:border-cyan-900 dark:bg-cyan-950/60 dark:hover:border-cyan-700"
      : "bg-background hover:border-slate-400 dark:hover:border-slate-500";

function BloqueCita({ bloque, top, sigue, onVer }: { bloque: Bloque; top: number; sigue: boolean; onVer: Props["onVer"] }) {
  const { cita, duracion, carril, carriles } = bloque;
  const cancelada = cita.estado === "cancelada";
  const baja = duracion < 45;
  const conBotonAbajo = sigue && duracion >= CON_BOTON;
  // Dos citas comparten el ancho: lo que no cabe se quita antes que tapar el nombre; todo sigue en el panel de la cita.
  const estrecha = carriles > 1;
  const detalle = [cita.motivo, cita.consultorio].filter(Boolean).join(", ");

  return (
    <article
      className={cn("absolute z-[1] overflow-hidden rounded-lg border px-3 transition-colors", baja ? "flex items-center" : "py-2", estiloCita(cita.estado, sigue))}
      style={{
        top: top + 3,
        height: (duracion / 60) * PX_HORA - 5,
        left: `calc(${(carril / carriles) * 100}% + 8px)`,
        width: `calc(${100 / carriles}% - 16px)`,
      }}
    >
      <button
        type="button"
        onClick={() => onVer(cita)}
        aria-label={`Ver cita de ${cita.paciente}, ${hora12(cita.hora)}`}
        className="absolute inset-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600"
      />
      <div className="pointer-events-none relative flex w-full items-center gap-2">
        <h3 data-no-auto-translate="true" className={cn("min-w-0 truncate text-sm font-semibold", !baja && "flex-1", cancelada && "font-medium text-muted-foreground line-through")}>
          {cita.paciente}
        </h3>
        {baja && !estrecha ? <p className={cn("min-w-0 flex-1 truncate text-[13px]", sigue ? "text-slate-300" : "text-muted-foreground")}>{detalle}</p> : null}
        {estrecha ? null : sigue && !conBotonAbajo ? (
          <Iniciar id={cita.id} className="h-7 px-2.5 text-[13px]" />
        ) : sigue ? (
          <span className="shrink-0 text-xs font-medium text-cyan-300">Sigue</span>
        ) : cita.estado !== "programada" ? (
          <EstadoCita estado={cita.estado} className="shrink-0" />
        ) : null}
      </div>
      {!baja ? (
        <p className={cn("pointer-events-none relative truncate text-[13px]", sigue ? "text-slate-300" : "text-muted-foreground")}>{detalle}</p>
      ) : null}
      {conBotonAbajo ? <Iniciar id={cita.id} corto={estrecha} className="mt-2 h-8 px-3 text-sm" /> : null}
    </article>
  );
}

/** `corto` es para cuando dos citas comparten el ancho de la columna. */
function Iniciar({ id, corto, className }: { id: string; corto?: boolean; className?: string }) {
  return (
    <Link
      href={`/citas/${id}/consulta`}
      prefetch={false}
      aria-label="Iniciar consulta"
      className={cn(
        "pointer-events-auto relative inline-flex shrink-0 items-center rounded-md bg-cyan-300 font-semibold text-[#062a38] hover:bg-cyan-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
        className,
      )}
    >
      {corto ? "Iniciar" : "Iniciar consulta"}
    </Link>
  );
}

/** En el celular las columnas no caben: las citas van en una sola lista por hora. */
function ListaMovil({ citas, siguientes, onVer }: { citas: CitaAgenda[]; siguientes: Set<string>; onVer: Props["onVer"] }) {
  if (citas.length === 0) {
    return <p className="rounded-xl border bg-background px-4 py-10 text-center text-sm text-muted-foreground md:hidden">No hay citas este día.</p>;
  }
  return (
    <ul className="space-y-2 md:hidden">
      {citas.map((cita) => {
        const sigue = siguientes.has(cita.id);
        const suave = sigue ? "text-slate-300" : "text-muted-foreground";
        return (
          <li key={cita.id} className={cn("relative rounded-xl border p-3.5", estiloCita(cita.estado, sigue))}>
            <button
              type="button"
              onClick={() => onVer(cita)}
              aria-label={`Ver cita de ${cita.paciente}, ${hora12(cita.hora)}`}
              className="absolute inset-0 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600"
            />
            <div className="pointer-events-none relative">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold tabular-nums">{hora12(cita.hora)}</span>
                {sigue ? <span className="text-xs font-medium text-cyan-300">Sigue</span> : cita.estado !== "programada" ? <EstadoCita estado={cita.estado} /> : null}
              </div>
              <h3 data-no-auto-translate="true" className={cn("mt-0.5 font-semibold", cita.estado === "cancelada" && "font-medium text-muted-foreground line-through")}>
                {cita.paciente}
              </h3>
              <p className={cn("text-sm", suave)}>{cita.motivo || "Sin motivo"}</p>
              <p className={cn("text-sm", suave)}>
                {cita.medico}, {cita.consultorio}
              </p>
              {sigue ? <Iniciar id={cita.id} className="mt-3 h-11 w-full justify-center text-[15px]" /> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
