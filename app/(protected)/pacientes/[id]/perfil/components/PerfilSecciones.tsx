"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PagoRecibido, PorCobrar } from "@/app/(protected)/pagos/cobros-tipos";
import { FilaReceta } from "@/components/recetas";
import { textoDia } from "@/lib/fecha-clinica";
import type { RecetaGuardada } from "@/lib/recetas";
import type { Membrete } from "@/lib/recetas-datos";
import { tieneSignos } from "@/lib/signos-vitales";
import { cn } from "@/lib/utils";
import type { Paciente } from "../../../schema";
import type { CitaPerfil, ConstanciaPerfil, FinanciamientoPerfil, PermisosPerfil, PlanPerfil, Seccion as NombreSeccion } from "../perfil-tipos";
import { Archivos, type ArchivoPerfil } from "./Archivos";
import { Citas } from "./Citas";
import { Constancias } from "./Constancias";
import { PacienteOdontogramaResumen, type OdontogramaHistorialEntry } from "./PacienteOdontogramaResumen";
import { Pagos } from "./Pagos";
import { Diagnosticos, HistorialSignos } from "./ResumenClinico";
import { ENLACE, Lista, Seccion, Vacio } from "./Seccion";
import { Tratamientos, type CotizacionPerfil } from "./Tratamientos";

type Props = {
  inicial: NombreSeccion;
  hoy: string;
  paciente: Paciente & { id: string };
  nacimiento: string | null;
  /** Nombres de lo que el paciente guarda como código. */
  nombres: { seguro: string | null; conocio: string | null; decidio: string | null };
  clinica: Membrete;
  /** La clínica tiene el módulo de odontología. */
  odontologia: boolean;
  recetas: RecetaGuardada[];
  puede: PermisosPerfil;
  citas: CitaPerfil[];
  odontograma: OdontogramaHistorialEntry[];
  piezasTratadas: number[];
  planes: PlanPerfil[];
  cotizaciones: CotizacionPerfil[];
  pendiente: PorCobrar[];
  pagos: PagoRecibido[];
  financiamientos: FinanciamientoPerfil[];
  constancias: ConstanciaPerfil[];
  archivos: ArchivoPerfil[];
};

export function PerfilSecciones({ inicial, hoy, paciente, nacimiento, nombres, clinica, odontologia, recetas, puede, citas, odontograma, piezasTratadas, planes, cotizaciones, pendiente, pagos, financiamientos, constancias, archivos }: Props) {
  const [seccion, setSeccion] = useState(inicial);
  const barra = useRef<HTMLElement>(null);
  // En celular no caben todas: la elegida siempre queda a la vista.
  useEffect(() => {
    const elegida = barra.current?.querySelector<HTMLElement>("[aria-current]");
    if (barra.current && elegida) barra.current.scrollLeft = elegida.offsetLeft - barra.current.offsetLeft - (barra.current.clientWidth - elegida.offsetWidth) / 2;
  }, [seccion]);
  const abrir = (nueva: NombreSeccion) => {
    setSeccion(nueva);
    // Queda en la dirección para volver al mismo lugar, sin pedir la página otra vez.
    window.history.replaceState(null, "", nueva === "resumen" ? window.location.pathname : `?ver=${nueva}`);
  };

  const pestanas: [NombreSeccion, string, number?][] = [
    ["resumen", "Resumen"],
    ["citas", "Citas", citas.length],
    ["tratamientos", "Tratamientos", planes.length + cotizaciones.length],
    ["pagos", "Pagos", pagos.length],
    ["archivos", "Recetas y archivos", recetas.length + archivos.length + constancias.length],
  ];
  const conPiezas = piezasTratadas.length > 0 || odontograma.length > 0;
  const datos: [string, string | null | undefined][] = [
    ["Nacimiento", nacimiento && textoDia(nacimiento, "d 'de' MMMM yyyy")],
    ["Dirección", paciente.direccion],
    ["Seguro", nombres.seguro ?? "Sin seguro"],
    ["Cómo conoció la clínica", nombres.conocio],
    ["Por qué decidió agendar", nombres.decidio],
  ];

  return (
    <>
      <nav ref={barra} aria-label="Secciones del paciente" className="mt-5 flex gap-5 overflow-x-auto border-b">
        {pestanas.map(([clave, nombre, cuantos]) => (
          <button
            key={clave}
            type="button"
            aria-current={seccion === clave ? "page" : undefined}
            onClick={() => abrir(clave)}
            className={cn(
              "-mb-px min-h-11 shrink-0 border-b-2 text-[15px] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600",
              seccion === clave ? "border-cyan-700 font-semibold dark:border-cyan-400" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {nombre}
            {cuantos ? <span className="ml-1.5 text-sm font-normal tabular-nums text-muted-foreground">{cuantos}</span> : null}
          </button>
        ))}
      </nav>

      <div className="mt-4">
        {seccion === "resumen" ? (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="min-w-0 space-y-4">
              {odontologia || conPiezas ? (
                <Seccion titulo="Odontograma">
                  {conPiezas ? (
                    <div className="px-5 pb-5"><PacienteOdontogramaResumen treatedTeeth={piezasTratadas} odontogramaDetalle={odontograma} /></div>
                  ) : (
                    <Vacio>Aquí se ven las piezas tratadas. Se llena solo al anotar tratamientos en una consulta.</Vacio>
                  )}
                </Seccion>
              ) : null}
              {!odontologia || citas.some((cita) => tieneSignos(cita.consulta?.signos)) ? <HistorialSignos citas={citas} /> : null}
              {odontologia ? null : <Diagnosticos citas={citas} />}
            </div>
            <Seccion titulo="Datos" accion={puede.editar ? <Link href={`/pacientes/${paciente.id}/edit`} className={ENLACE}>Editar</Link> : null}>
              <dl className="divide-y border-t">
                {datos.filter(([, valor]) => valor).map(([nombre, valor]) => (
                  <div key={nombre} className="px-5 py-3">
                    <dt className="text-sm text-muted-foreground">{nombre}</dt>
                    <dd className="break-words text-[15px]">{valor}</dd>
                  </div>
                ))}
              </dl>
            </Seccion>
          </div>
        ) : null}
        {seccion === "citas" ? <Citas citas={citas} hoy={hoy} puede={puede} accion={puede.crearCitas ? <Link href={`/citas?nueva=1&pacienteId=${paciente.id}`} prefetch={false} className={ENLACE}>Agendar</Link> : null} /> : null}
        {seccion === "tratamientos" ? <Tratamientos paciente={paciente} planes={planes} cotizaciones={cotizaciones} clinica={clinica} puede={puede} /> : null}
        {seccion === "pagos" ? <Pagos pacienteId={paciente.id} hoy={hoy} pendiente={pendiente} pagos={pagos} financiamientos={financiamientos} clinica={clinica} puede={puede} /> : null}
        {seccion === "archivos" ? (
          <div className="space-y-4">
            <Seccion titulo="Recetas">
              <Lista filas={recetas} vacio="No tiene recetas. Se hacen desde la consulta.">
                {(receta) => <FilaReceta receta={receta} paciente={{ nombre: `${paciente.nombre} ${paciente.apellido}`, identidad: paciente.identidad, nacimiento }} clinica={clinica} />}
              </Lista>
            </Seccion>
            <Archivos pacienteId={paciente.id} archivos={archivos} puedeSubir={puede.constancias} puedeBorrar={puede.editar} />
            <Constancias pacienteId={paciente.id} pacienteNombre={`${paciente.nombre} ${paciente.apellido}`} hoy={hoy} constancias={constancias} clinica={clinica} puedeCrear={puede.constancias} puedeEditar={puede.editar} />
          </div>
        ) : null}
      </div>
    </>
  );
}
