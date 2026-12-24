"use client";

import Link from "next/link";
import { CalendarPlus, ChevronRight, TrendingDown, TrendingUp } from "lucide-react";
import { Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { hora12, sumarDias, textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import type { getHoy, getPeriodo, getTendencia } from "../inicio-datos";
import type { CuotasPaciente, Rango } from "../inicio-tipos";
import { Barras } from "./Barras";
import { CuotasPendientes } from "./CuotasPendientes";
import { GraficoMeses } from "./GraficoMeses";
import { Periodo } from "./Periodo";
import { ServiciosHechos } from "./ServiciosHechos";

const TITULO = "font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight";
const SUBTITULO = "font-[family-name:var(--font-landing)] text-lg font-semibold tracking-tight";
const CIFRA = "font-[family-name:var(--font-landing)] text-xl font-semibold leading-8";
const TARJETA = "min-w-0 rounded-xl border bg-background p-5";
const ENLACE = "text-sm font-medium text-cyan-800 underline-offset-4 hover:underline dark:text-cyan-300";
const CITAS_VISIBLES = 7;

/** Diferencia con el período anterior. Sin nada con qué comparar, no se inventa un porcentaje. */
function Cambio({ actual, anterior }: { actual: number; anterior: number }) {
  if (anterior <= 0) return null;
  const porcentaje = Math.round(((actual - anterior) / anterior) * 100);
  if (porcentaje === 0) return <span>igual que antes</span>;
  const Icono = porcentaje > 0 ? TrendingUp : TrendingDown;
  return (
    <span className="inline-flex items-center gap-1">
      <Icono className={cn("size-3.5", porcentaje > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")} aria-hidden />
      {Math.abs(porcentaje)} % {porcentaje > 0 ? "más" : "menos"}
    </span>
  );
}

type Props = {
  hoy: string;
  permisos: string[];
  rango: Rango;
  anterior: Rango;
  dia: Awaited<ReturnType<typeof getHoy>>;
  periodo: Awaited<ReturnType<typeof getPeriodo>>;
  tendencia: Awaited<ReturnType<typeof getTendencia>>;
  cuotas: CuotasPaciente[];
};

/**
 * Se arma en el navegador a propósito: con tanto contenido armado en el servidor, Next a veces no termina de mostrar
 * la página al cambiar solo las fechas, y el botón parece no responder.
 */
export function Inicio({ hoy, permisos, rango, anterior, dia, periodo, tendencia, cuotas }: Props) {
  const puede = (permiso: string) => permisos.includes(permiso);
  const vigentes = dia.citas.filter((cita) => cita.estado !== "cancelada");
  const pendientes = dia.citas.filter((cita) => cita.estado === "programada");
  const atendidas = vigentes.length - pendientes.length;
  const esteMes = tendencia.cobrado[tendencia.cobrado.length - 1].valor;

  const avisos = [
    dia.vencido.pacientes > 0 && {
      clave: "cuotas",
      titulo: dia.vencido.pacientes === 1 ? "1 paciente con cuotas vencidas" : `${dia.vencido.pacientes} pacientes con cuotas vencidas`,
      detalle: <>Deben <Money value={dia.vencido.monto} /></>,
      url: "/pagos",
    },
    dia.solicitudes > 0 && {
      clave: "solicitudes",
      titulo: dia.solicitudes === 1 ? "1 persona pidió cita en tu página" : `${dia.solicitudes} personas pidieron cita en tu página`,
      detalle: "Esperan que les confirmes",
      url: "/citas",
    },
    dia.sinCerrar > 0 && {
      clave: "sin-cerrar",
      titulo: dia.sinCerrar === 1 ? "1 cita pasada sigue como programada" : `${dia.sinCerrar} citas pasadas siguen como programadas`,
      detalle: dia.sinCerrar === 1 ? "Márcala como atendida o cancelada" : "Márcalas como atendidas o canceladas",
      url: `/citas?vista=lista&estado=programada&desde=${sumarDias(hoy, -30)}&hasta=${sumarDias(hoy, -1)}`,
    },
    dia.inventario.length > 0 && {
      clave: "inventario",
      titulo: dia.inventario.length === 1 ? "1 producto por acabarse" : `${dia.inventario.length} productos por acabarse`,
      detalle: <span data-no-auto-translate="true">{dia.inventario.slice(0, 3).join(", ")}{dia.inventario.length > 3 ? ` y ${dia.inventario.length - 3} más` : ""}</span>,
      url: puede("ver_inventario") ? "/inventario" : null,
    },
  ].filter((aviso) => aviso !== false);

  const cifrasHoy = [
    puede("ver_citas") && {
      nombre: "Citas de hoy",
      valor: vigentes.length,
      nota: vigentes.length === 0 ? "ninguna agendada" : `${atendidas} ${atendidas === 1 ? "atendida" : "atendidas"}, ${pendientes.length} por atender`,
      url: "/citas",
    },
    {
      nombre: "Te deben",
      valor: <Money value={dia.porCobrar} />,
      nota: dia.pacientesQueDeben === 1 ? "1 paciente" : `${dia.pacientesQueDeben} pacientes`,
      url: "/pagos",
    },
    {
      nombre: "Pacientes activos",
      valor: tendencia.pacientesActivos.toLocaleString("es-HN"),
      nota: "en total",
      url: puede("ver_pacientes") ? "/pacientes" : null,
    },
  ].filter((cifra) => cifra !== false);

  const cifrasPeriodo = [
    { nombre: "Cobrado", valor: <Money value={periodo.actual.cobrado} />, clave: "cobrado" },
    { nombre: "Consultas", valor: periodo.actual.consultas.toLocaleString("es-HN"), clave: "consultas" },
    { nombre: "Servicios hechos", valor: periodo.actual.servicios.toLocaleString("es-HN"), clave: "servicios" },
    { nombre: "Cobro por servicio", valor: <Money value={periodo.actual.promedio} />, clave: "promedio" },
    { nombre: "Pacientes nuevos", valor: periodo.actual.nuevos.toLocaleString("es-HN"), clave: "nuevos" },
  ] as const;

  return (
    <div className="-mx-2 -mb-2 min-h-[calc(100svh-3.75rem)] bg-slate-100/70 p-4 dark:bg-transparent">
      <div className="mx-auto max-w-[80rem]">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className={TITULO}>Hoy, {textoDia(hoy, "EEEE d 'de' MMMM")}</h1>
          {puede("ver_citas") && puede("crear_citas") ? (
            <Button asChild variant="brand" className="h-10 w-full sm:w-auto">
              <Link href="/citas?nueva=1"><CalendarPlus aria-hidden />Nueva cita</Link>
            </Button>
          ) : null}
        </header>

        <section aria-label="Cifras de hoy" className="mt-4 grid gap-x-10 gap-y-5 rounded-xl border bg-background p-5 md:grid-cols-[auto_1fr]">
          <div>
            <p className="text-sm text-muted-foreground">Cobrado hoy</p>
            <p className="font-[family-name:var(--font-landing)] text-[2rem] font-bold leading-10 tracking-tight"><Money value={dia.cobrado} /></p>
            <Link href="/pagos?ver=pagos" className={ENLACE}>Ver pagos</Link>
          </div>
          <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-4 border-t pt-5 md:border-l md:border-t-0 md:pl-10 md:pt-0", cifrasHoy.length === 3 && "md:grid-cols-3")}>
            {cifrasHoy.map(({ nombre, valor, nota, url }) => (
              <div key={nombre}>
                <dt className="text-sm text-muted-foreground">{nombre}</dt>
                <dd className={CIFRA}>{url ? <Link href={url} className="underline-offset-4 hover:underline">{valor}</Link> : valor}</dd>
                <dd className="text-sm text-muted-foreground">{nota}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className={cn("mt-4 grid items-start gap-4", puede("ver_citas") && "lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]")}>
          {puede("ver_citas") ? (
            <section className="overflow-hidden rounded-xl border bg-background">
              <div className="flex items-baseline justify-between gap-3 px-5 pb-3 pt-4">
                <h2 className={SUBTITULO}>Por atender hoy</h2>
                <Link href="/citas" className={ENLACE}>Ver agenda</Link>
              </div>
              {pendientes.length === 0 ? (
                <p className="px-5 pb-5 text-sm text-muted-foreground">{vigentes.length > 0 ? "Ya atendiste todas las citas de hoy." : "No hay citas para hoy."}</p>
              ) : (
                <ul className="divide-y border-t">
                  {pendientes.slice(0, CITAS_VISIBLES).map((cita, i) => (
                    <li key={cita.id} className="grid grid-cols-[5.25rem_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3">
                      <div>
                        <time dateTime={`${cita.dia}T${cita.hora}`} className="text-[15px] font-semibold tabular-nums">{hora12(cita.hora)}</time>
                        {cita.hora < dia.ahora ? <p className="text-[13px] text-amber-800 dark:text-amber-300">Ya pasó</p> : null}
                      </div>
                      <div className="min-w-0">
                        <p data-no-auto-translate="true" className="truncate text-[15px] font-semibold">
                          {puede("ver_pacientes") ? <Link href={`/pacientes/${cita.pacienteId}/perfil`} prefetch={false} className="underline-offset-4 hover:underline">{cita.paciente}</Link> : cita.paciente}
                        </p>
                        <p data-no-auto-translate="true" className="truncate text-sm text-muted-foreground">{[cita.motivo, cita.medico].filter(Boolean).join(", con ")}</p>
                      </div>
                      <Button asChild variant={i === 0 ? "brand" : "outline"} className="h-9">
                        <Link href={`/citas/${cita.id}/consulta`} prefetch={false} aria-label={`Atender a ${cita.paciente}`}>Atender</Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {pendientes.length > CITAS_VISIBLES ? <p className="border-t px-5 py-3 text-sm text-muted-foreground">y {pendientes.length - CITAS_VISIBLES} más</p> : null}
            </section>
          ) : null}

          <section className="overflow-hidden rounded-xl border bg-background">
            <h2 className={cn(SUBTITULO, "px-5 pb-3 pt-4")}>Necesita tu atención</h2>
            {avisos.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-muted-foreground">Todo al día.</p>
            ) : (
              <ul className="divide-y border-t">
                {avisos.map(({ clave, titulo, detalle, url }) => {
                  const texto = (
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold">{titulo}</span>
                      <span className="block text-sm text-muted-foreground">{detalle}</span>
                    </span>
                  );
                  return (
                    <li key={clave}>
                      {url ? (
                        <Link href={url} className="flex items-center gap-3 px-5 py-3 hover:bg-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600">
                          {texto}
                          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        </Link>
                      ) : (
                        <div className="px-5 py-3">{texto}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="mt-8 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className={TITULO}>Cómo va la clínica</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Del {textoDia(rango.desde, "d MMM yyyy")} al {textoDia(rango.hasta, "d MMM yyyy")}, comparado con el {textoDia(anterior.desde, "d MMM yyyy")} al {textoDia(anterior.hasta, "d MMM yyyy")}
            </p>
          </div>
          <Periodo rango={rango} hoy={hoy} />
        </div>

        <dl aria-label="Cifras del período" className="mt-4 grid grid-cols-2 gap-x-6 gap-y-5 rounded-xl border bg-background p-5 sm:grid-cols-3 lg:grid-cols-5">
          {cifrasPeriodo.map(({ nombre, valor, clave }) => (
            <div key={clave} className={cn(clave === "cobrado" && "col-span-2 sm:col-span-1")}>
              <dt className="text-sm text-muted-foreground">{nombre}</dt>
              <dd className={CIFRA}>{valor}</dd>
              <dd className="text-sm text-muted-foreground"><Cambio actual={periodo.actual[clave]} anterior={periodo.anterior[clave]} /></dd>
            </div>
          ))}
        </dl>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className={TARJETA}>
            <h3 className={SUBTITULO}>Servicios más hechos</h3>
            <ServiciosHechos servicios={periodo.servicios} />
          </section>
          <section className={TARJETA}>
            <h3 className={SUBTITULO}>Cómo te conocieron</h3>
            <p className="mb-4 text-sm text-muted-foreground">Pacientes nuevos del período</p>
            <Barras filas={periodo.origenes.slice(0, 6)} vacio="No se registraron pacientes en estas fechas." />
          </section>
        </div>

        <h2 className={cn(TITULO, "mt-8")}>Los últimos 12 meses</h2>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className={TARJETA}>
            <h3 className={SUBTITULO}>Cobrado por mes</h3>
            <GraficoMeses datos={tendencia.cobrado} nombre="Cobrado" dinero />
            {tendencia.meta ? (
              <div className="mt-4 border-t pt-4">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span><span className="text-[15px] font-semibold"><Money value={esteMes} /></span> este mes</span>
                  <span className="text-muted-foreground">Meta sugerida: <Money value={tendencia.meta.meta} /></span>
                </p>
                <div
                  role="meter"
                  aria-label="Avance hacia la meta del mes"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, Math.round((esteMes / tendencia.meta.meta) * 100))}
                  className="mt-2 h-2 overflow-hidden rounded-full bg-cyan-100 dark:bg-cyan-950"
                >
                  <div className="h-full rounded-full bg-cyan-600" style={{ width: `${Math.min(100, (esteMes / tendencia.meta.meta) * 100)}%` }} />
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {esteMes >= tendencia.meta.meta ? "Ya la pasaste. " : `Llevas ${Math.round((esteMes / tendencia.meta.meta) * 100)} %. `}
                  Es 12 % más que el promedio de {tendencia.meta.meses === 1 ? "tu último mes completo" : `tus últimos ${tendencia.meta.meses} meses completos`}.
                </p>
              </div>
            ) : null}
          </section>
          <section className={TARJETA}>
            <h3 className={SUBTITULO}>Pacientes atendidos por mes</h3>
            {/* Más alto cuando al lado está la meta, para que las dos tarjetas terminen juntas. */}
            <GraficoMeses datos={tendencia.atendidos} nombre="Pacientes" alto={tendencia.meta ? "h-[230px] lg:h-[336px]" : undefined} />
          </section>
        </div>

        <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
          <CuotasPendientes filas={cuotas} hoy={hoy} />
          <section className={TARJETA}>
            <h3 className={SUBTITULO}>Edad de tus pacientes</h3>
            <p className="mb-4 text-sm text-muted-foreground">
              Pacientes activos{tendencia.sinEdad > 0 ? `, ${tendencia.sinEdad} sin fecha de nacimiento` : ""}
            </p>
            <Barras filas={tendencia.edades.some((edad) => edad.cantidad > 0) ? tendencia.edades : []} vacio="Todavía no hay pacientes con fecha de nacimiento." />
          </section>
        </div>
      </div>
    </div>
  );
}
