import "server-only";

import type { OdontogramaHistorialEntry } from "./components/PacienteOdontogramaResumen";
import { diaEnZona, horaEnZona, instante } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { leerSignos } from "@/lib/signos-vitales";
import { tenantWhere } from "@/lib/tenant-query";
import type { VacunaGuardada } from "@/lib/vacunas";
import { getPagosRecibidos, getPorCobrar } from "@/app/(protected)/pagos/cobros-datos";
import type { AlertaClinica, CitaPerfil, ConsultaPerfil, FinanciamientoPerfil, PlanPerfil } from "./perfil-tipos";

/** Un día guardado a medianoche UTC es ese día; con otra hora, es el día que era en la clínica. */
export const diaGuardado = (fecha: Date, zona: string) => {
  const iso = fecha.toISOString();
  return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : diaEnZona(fecha, zona);
};

function lista(texto: string | null): unknown[] {
  if (!texto) return [];
  try {
    const datos = JSON.parse(texto);
    return Array.isArray(datos) ? datos : [];
  } catch {
    return [];
  }
}

const piezasDe = (texto: string | null) => lista(texto).filter((pieza): pieza is number => typeof pieza === "number").sort((a, b) => a - b);
const nombreDe = (persona: { nombre: string; apellido: string }) => `${persona.nombre} ${persona.apellido}`.trim();

export async function getCitasPerfil(pacienteId: string, zona: string) {
  const registros = await prisma.cita.findMany({
    where: await tenantWhere<Prisma.CitaWhereInput>({ pacienteId }),
    select: {
      id: true,
      fechaHora: true,
      estado: true,
      motivo: true,
      control: { select: { dia: true, motivo: true } },
      medico: { select: { empleado: { select: { nombre: true, apellido: true } } } },
      consultorio: { select: { nombre: true } },
      consulta: {
        select: {
          fechaConsulta: true,
          motivoConsulta: true,
          enfermedadActual: true,
          diagnostico: true,
          diagnosticos: { select: { codigo: true, nombre: true }, orderBy: { orden: "asc" } },
          observacionesClinicas: true,
          notas: true,
          examenFisico: true,
          presionSistolica: true,
          presionDiastolica: true,
          frecuenciaCardiaca: true,
          frecuenciaRespiratoria: true,
          temperatura: true,
          saturacion: true,
          pesoKg: true,
          tallaCm: true,
          perimetroCefalicoCm: true,
          piezasTratadas: true,
          odontogramaDetalle: true,
          total: true,
          descuento: true,
          detalles: { select: { id: true, cantidad: true, precioAplicado: true, servicio: { select: { nombre: true } } } },
          productos: { select: { id: true, cantidad: true, producto: { select: { nombre: true } } } },
        },
      },
    },
    orderBy: { fechaHora: "desc" },
  });

  const citas = registros.map(({ consulta, ...cita }): CitaPerfil => ({
    id: cita.id,
    dia: diaEnZona(cita.fechaHora, zona),
    hora: horaEnZona(cita.fechaHora, zona),
    estado: cita.estado,
    motivo: cita.motivo,
    medico: nombreDe(cita.medico.empleado),
    consultorio: cita.consultorio.nombre,
    consulta: consulta
      ? ({
          motivoConsulta: consulta.motivoConsulta,
          enfermedadActual: consulta.enfermedadActual,
          diagnostico: consulta.diagnostico,
          diagnosticos: consulta.diagnosticos,
          control: cita.control && { dia: cita.control.dia.toISOString().slice(0, 10), motivo: cita.control.motivo },
          observacionesClinicas: consulta.observacionesClinicas,
          notas: consulta.notas,
          examenFisico: consulta.examenFisico,
          signos: leerSignos(consulta),
          piezas: piezasDe(consulta.piezasTratadas),
          total: Number(consulta.total),
          descuento: consulta.descuento === null ? null : Number(consulta.descuento),
          servicios: consulta.detalles.map((detalle) => ({ id: detalle.id, nombre: detalle.servicio.nombre, cantidad: detalle.cantidad, precio: Number(detalle.precioAplicado) })),
          productos: consulta.productos.map((producto) => ({ id: producto.id, nombre: producto.producto.nombre, cantidad: producto.cantidad })),
        } satisfies ConsultaPerfil)
      : null,
  }));

  // Del registro más reciente al más antiguo: el odontograma muestra el último estado de cada cara.
  const conPiezas = registros
    .flatMap(({ consulta, fechaHora }) => (consulta?.piezasTratadas ? [{ ...consulta, fecha: consulta.fechaConsulta ?? fechaHora }] : []))
    .sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
  return {
    citas,
    odontograma: conPiezas.flatMap(({ odontogramaDetalle, fecha }) =>
      (lista(odontogramaDetalle) as Omit<OdontogramaHistorialEntry, "fecha">[]).map((entrada) => ({ ...entrada, fecha: fecha.toISOString() })).reverse(),
    ),
    piezasTratadas: Array.from(new Set(conPiezas.flatMap((consulta) => piezasDe(consulta.piezasTratadas)))).sort((a, b) => a - b),
  };
}

export async function getVacunas(pacienteId: string): Promise<VacunaGuardada[]> {
  const vacunas = await prisma.vacuna.findMany({ where: await tenantWhere<Prisma.VacunaWhereInput>({ pacienteId }), select: { id: true, nombre: true, dosis: true, dia: true, lote: true }, orderBy: [{ dia: "desc" }, { createAt: "desc" }] });
  return vacunas.map((vacuna) => ({ ...vacuna, dia: vacuna.dia.toISOString().slice(0, 10) }));
}

export async function getPlanesPerfil(pacienteId: string, zona: string): Promise<PlanPerfil[]> {
  const planes = await prisma.planTratamiento.findMany({
    where: await tenantWhere<Prisma.PlanTratamientoWhereInput>({ pacienteId }),
    select: {
      id: true,
      nombre: true,
      estado: true,
      fechaInicio: true,
      medicoResponsable: { select: { empleado: { select: { nombre: true, apellido: true } } } },
      etapas: { select: { seguimientos: { select: { estado: true } } } },
    },
    orderBy: { createAt: "desc" },
  });
  return planes.map((plan) => {
    const pasos = plan.etapas.flatMap((etapa) => etapa.seguimientos);
    return {
      id: plan.id,
      nombre: plan.nombre,
      estado: plan.estado,
      inicio: diaGuardado(plan.fechaInicio, zona),
      medico: plan.medicoResponsable ? nombreDe(plan.medicoResponsable.empleado) : null,
      etapas: plan.etapas.length,
      hechos: pasos.filter((paso) => paso.estado === "REALIZADO").length,
      pasos: pasos.length,
    };
  });
}

export async function getDineroPerfil(pacienteId: string, hoy: string, zona: string) {
  const [pendiente, recibidos, financiamientos] = await Promise.all([
    getPorCobrar(zona, pacienteId),
    getPagosRecibidos({ buscar: "", pacienteId, pagina: 1, todos: true }, zona),
    prisma.financiamiento.findMany({
      where: await tenantWhere<Prisma.FinanciamientoWhereInput>({ pacienteId }),
      select: {
        id: true,
        estado: true,
        montoTotal: true,
        planTratamiento: { select: { nombre: true } },
        cuotasFinanciamiento: { select: { monto: true, pagada: true, fechaVencimiento: true }, orderBy: { numero: "asc" } },
      },
      orderBy: { createAt: "desc" },
    }),
  ]);
  const centavos = (montos: number[]) => montos.reduce((total, monto) => total + Math.round(monto * 100), 0) / 100;
  return {
    pendiente,
    pagos: recibidos.pagos,
    debe: centavos(pendiente.map((fila) => fila.saldo)),
    vencido: centavos(pendiente.flatMap((fila) => (fila.tipo === "cuotas" ? fila.cuotas.filter((cuota) => cuota.vence < hoy).map((cuota) => cuota.monto) : []))),
    financiamientos: financiamientos.map((financiamiento): FinanciamientoPerfil => {
      const faltan = financiamiento.cuotasFinanciamiento.filter((cuota) => !cuota.pagada);
      return {
        id: financiamiento.id,
        nombre: financiamiento.planTratamiento?.nombre ?? "Financiamiento",
        estado: financiamiento.estado,
        total: Number(financiamiento.montoTotal),
        saldo: centavos(faltan.map((cuota) => Number(cuota.monto))),
        cuotas: financiamiento.cuotasFinanciamiento.length,
        pagadas: financiamiento.cuotasFinanciamiento.length - faltan.length,
        proxima: faltan[0] ? diaEnZona(faltan[0].fechaVencimiento, zona) : null,
      };
    }),
  };
}

const NADA = /^(no|ning[uú]n[oa]?s?|nada|niega|n\/?a|sin alergias?|no (tiene|refiere|aplica)|-+)\s*\.?$/i;
const escrito = (texto: string | null | undefined) => {
  const limpio = texto?.trim() ?? "";
  return limpio && !NADA.test(limpio) ? limpio : "";
};

/**
 * Lo que hay que saber antes de atender. La pantalla puede verla alguien más en la recepción: el VIH y la hepatitis
 * no se nombran, solo se pide abrir el expediente.
 */
export async function getAlertas(pacienteId: string): Promise<{ tieneExpediente: boolean; alergias: string; otras: AlertaClinica[] }> {
  const datos = await prisma.expedienteClinicoPaciente.findFirst({ where: await tenantWhere<Prisma.ExpedienteClinicoPacienteWhereInput>({ pacienteId }) });
  if (!datos) return { tieneExpediente: false, alergias: "", otras: [] };
  const con = (nombre: string, detalle?: string | null): AlertaClinica => ({ nombre, detalle: escrito(detalle) || null });
  const otras = [
    datos.problemasCardiacos && con("Problemas del corazón", datos.problemasCardiacosCuales),
    datos.enfermedadesSanguineas && con("Enfermedad de la sangre", datos.enfermedadesSanguineasCuales),
    datos.hemorragiasExtraccion && con("Sangra mucho en extracciones"),
    datos.presionAlta && con("Presión alta"),
    datos.presionBaja && con("Presión baja"),
    datos.diabetes && con("Diabetes"),
    datos.asma && con("Asma"),
    escrito(datos.medicacionPermanente) && con("Toma", datos.medicacionPermanente),
    escrito(datos.otraEnfermedad) && con("Otra enfermedad", datos.otraEnfermedad),
    (datos.vih || datos.hepatitis) && con("Hay una condición reservada: revisa el expediente"),
  ].filter((alerta): alerta is AlertaClinica => Boolean(alerta));
  return { tieneExpediente: true, alergias: escrito(datos.alergias), otras };
}

/** La próxima cita programada desde este momento, y la última a la que vino. */
export function citasClave(citas: CitaPerfil[], hoy: string, zona: string) {
  const ahora = Date.now();
  const proximas = citas.filter((cita) => cita.estado === "programada" && instante(cita.dia, cita.hora, zona).getTime() >= ahora);
  return { proxima: proximas.at(-1) ?? null, ultima: citas.find((cita) => cita.estado === "atendida" && cita.dia <= hoy) ?? null };
}

const OTROS_NOMBRES: Record<string, string> = { REDES_SOCIALES: "Redes sociales", AMIGOS: "Amigos", MEDIO_COMUNICACION: "Medio de comunicación", OTROS: "Otros" };

export async function getNombres(pacienteId: string) {
  const datos = await prisma.paciente.findFirst({
    where: await tenantWhere<Prisma.PacienteWhereInput>({ id: pacienteId }),
    select: { conocioClinica: true, seguro: { select: { nombre: true } }, conocioClinicaCatalogo: { select: { nombre: true } }, decisionAgendarCatalogo: { select: { nombre: true } } },
  });
  return datos && {
    seguro: datos.seguro?.nombre ?? null,
    conocio: datos.conocioClinicaCatalogo?.nombre ?? (datos.conocioClinica ? (OTROS_NOMBRES[datos.conocioClinica] ?? datos.conocioClinica) : null),
    decidio: datos.decisionAgendarCatalogo?.nombre ?? null,
  };
}
