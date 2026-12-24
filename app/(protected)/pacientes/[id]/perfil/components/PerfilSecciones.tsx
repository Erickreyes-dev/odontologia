"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PagoRecibido, PorCobrar } from "@/app/(protected)/pagos/cobros-tipos";
import { FilaOrdenExamen } from "@/components/examenes";
import { FilaReceta } from "@/components/recetas";
import { FilaReferencia } from "@/components/referencias";
import type { ConstanciaGuardada } from "@/lib/constancias";
import type { OrdenExamenGuardada } from "@/lib/examenes";
import { sumarMeses, textoDia } from "@/lib/fecha-clinica";
import type { RecetaGuardada } from "@/lib/recetas";
import type { Membrete } from "@/lib/recetas-datos";
import type { ReferenciaGuardada } from "@/lib/referencias";
import { tieneSignos } from "@/lib/signos-vitales";
import { cn } from "@/lib/utils";
import type { VacunaGuardada } from "@/lib/vacunas";
import type { Paciente } from "../../../schema";
import type { CitaPerfil, FinanciamientoPerfil, PermisosPerfil, PlanPerfil, Seccion as NombreSeccion } from "../perfil-tipos";
import { Archivos, type ArchivoPerfil } from "./Archivos";
import { Citas } from "./Citas";
import { Constancias } from "./Constancias";
import { PacienteOdontogramaResumen, type OdontogramaHistorialEntry } from "./PacienteOdontogramaResumen";
import { Pagos } from "./Pagos";
import { Diagnosticos, HistorialSignos } from "./ResumenClinico";
import { ENLACE, Lista, Seccion, Vacio } from "./Seccion";
import { Tratamientos, type CotizacionPerfil } from "./Tratamientos";
import { Vacunas } from "./Vacunas";

const esSexo = (genero: string | null | undefined): genero is "Masculino" | "Femenino" => genero === "Masculino" || genero === "Femenino";

/** Las curvas de la OMS pesan: se cargan solo con pacientes menores de 19 años. */
const Crecimiento = dynamic(() => import("./Crecimiento").then((modulo) => modulo.Crecimiento), { loading: () => <Vacio>Cargando la gráfica…</Vacio> });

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
  /** Atiende consulta general, no solo dental. */
  consultaGeneral: boolean;
  recetas: RecetaGuardada[];
  referencias: ReferenciaGuardada[];
  vacunas: VacunaGuardada[];
  ordenesExamen: OrdenExamenGuardada[];
  puede: PermisosPerfil;
  citas: CitaPerfil[];
  odontograma: OdontogramaHistorialEntry[];
  piezasTratadas: number[];
  planes: PlanPerfil[];
  cotizaciones: CotizacionPerfil[];
  pendiente: PorCobrar[];
  pagos: PagoRecibido[];
  financiamientos: FinanciamientoPerfil[];
  constancias: ConstanciaGuardada[];
  archivos: ArchivoPerfil[];
};

export function PerfilSecciones({ inicial, hoy, paciente, nacimiento, nombres, clinica, odontologia, consultaGeneral, recetas, referencias, vacunas, ordenesExamen, puede, citas, odontograma, piezasTratadas, planes, cotizaciones, pendiente, pagos, financiamientos, constancias, archivos }: Props) {
  const router = useRouter();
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
    ["archivos", "Recetas y exámenes", recetas.length + ordenesExamen.length + referencias.length + archivos.length + constancias.length],
  ];
  const enDocumentos = { nombre: `${paciente.nombre} ${paciente.apellido}`, identidad: paciente.identidad, nacimiento };
  const conPiezas = piezasTratadas.length > 0 || odontograma.length > 0;
  const visitas = useMemo(() => citas.flatMap(({ dia, consulta }) => (consulta ? [{ dia, signos: consulta.signos }] : [])), [citas]);
  const conMedidas = visitas.some(({ signos }) => signos.pesoKg || signos.tallaCm || signos.perimetroCefalicoCm);
  const enCrecimiento = Boolean(nacimiento && nacimiento <= hoy && sumarMeses(nacimiento, 228) > hoy) && (consultaGeneral || conMedidas);
  const datos: [string, string | null | undefined][] = [
    ["Nacimiento", nacimiento && textoDia(nacimiento, "d 'de' MMMM yyyy")],
    ["Dirección", paciente.direccion],
    ["Seguro", nombres.seguro ?? "Sin seguro"],
    ["Cómo conoció la clínica", nombres.conocio],
    ["Por qué decidió agendar", nombres.decidio],
  ];

  return (
    <>
      <nav ref={barra} aria-label="Secciones del paciente" className="mt-5 flex gap-5 overflow-x-auto overflow-y-hidden border-b">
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
              {consultaGeneral || citas.some((cita) => tieneSignos(cita.consulta?.signos)) ? <HistorialSignos citas={citas} /> : null}
              {enCrecimiento && nacimiento ? (
                <Seccion titulo="Crecimiento">
                  {esSexo(paciente.genero) ? (
                    <Crecimiento nacimiento={nacimiento} hoy={hoy} sexo={paciente.genero} visitas={visitas} />
                  ) : (
                    <Vacio>Las curvas son distintas para niños y niñas. Anota el género en los datos del paciente para verlas.</Vacio>
                  )}
                </Seccion>
              ) : null}
              {consultaGeneral ? <Diagnosticos citas={citas} /> : null}
              {consultaGeneral || vacunas.length > 0 ? <Vacunas pacienteId={paciente.id} nacimiento={nacimiento} hoy={hoy} vacunas={vacunas} puedeAgregar={puede.constancias} puedeBorrar={puede.editar} /> : null}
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
                {(receta) => <FilaReceta receta={receta} paciente={enDocumentos} clinica={clinica} />}
              </Lista>
            </Seccion>
            <Seccion titulo="Exámenes">
              <Lista filas={ordenesExamen} vacio="No tiene órdenes de exámenes. Se hacen desde la consulta.">
                {(orden) => <FilaOrdenExamen orden={orden} paciente={enDocumentos} clinica={clinica} puedeSubir={puede.constancias} onCambio={() => router.refresh()} />}
              </Lista>
            </Seccion>
            {referencias.length > 0 ? (
              <Seccion titulo="Referencias a especialista">
                <Lista filas={referencias} vacio="">{(referencia) => <FilaReferencia referencia={referencia} paciente={enDocumentos} clinica={clinica} />}</Lista>
              </Seccion>
            ) : null}
            <Archivos pacienteId={paciente.id} archivos={archivos} puedeSubir={puede.constancias} puedeBorrar={puede.editar} />
            <Constancias pacienteId={paciente.id} paciente={enDocumentos} hoy={hoy} constancias={constancias} clinica={clinica} puedeCrear={puede.constancias} puedeEditar={puede.editar} />
          </div>
        ) : null}
      </div>
    </>
  );
}
