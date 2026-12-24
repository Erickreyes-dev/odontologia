import "server-only";

import { isTemporary, surfaceName, toothName } from "@/components/odontograma/anatomy";
import { SURFACES, type OdontogramaEntry, type ToothSurface } from "@/components/odontograma/treatments";
import { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { examenSchema, type Examen } from "@/lib/examenes";
import { esTipoConstancia, TIPOS_CONSTANCIA } from "@/lib/constancias";
import { medicamentoSchema } from "@/lib/recetas";
import { aLibras, masaCorporal } from "@/lib/signos-vitales";
import { crearHoja, diaDe, type Columna, type Hoja } from "@/lib/excel/libro";
import { cargarCobros } from "./cobros";
import { cargarReferencias, codigo, columnasPaciente, legible, terminarLibro, type Exportacion } from "./comun";

function leerLista(json: string | null): unknown[] {
  if (!json) return [];
  try {
    const lista = JSON.parse(json);
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

function edadEn(nacimiento: Date | null, hoy: Date, zonaHoraria: string) {
  if (!nacimiento) return null;
  const dia = diaDe(nacimiento, zonaHoraria);
  const cumplio =
    hoy.getUTCMonth() > dia.getUTCMonth() || (hoy.getUTCMonth() === dia.getUTCMonth() && hoy.getUTCDate() >= dia.getUTCDate());
  return hoy.getUTCFullYear() - dia.getUTCFullYear() - (cumplio ? 0 : 1);
}

type Expediente = Prisma.ExpedienteClinicoPacienteGetPayload<object>;

/** Solo salen si la clínica tiene el módulo de odontología o si alguna vez se llenaron. */
const PREGUNTAS_BOCA = new Set<keyof Expediente>(["cepilladoDentalFrecuencia", "sangranEncias", "hemorragiasExtraccion", "bruxismo", "otraMolestiaBoca", "examenExtraoral", "examenIntraoral"]);

/** Preguntas del expediente, en el mismo orden que el formulario. */
const PREGUNTAS_EXPEDIENTE: [keyof Expediente, string, "siNo"?][] = [
  ["tiempoEnfermedad", "Tiempo de enfermedad"],
  ["signosSintomasPrincipales", "Signos y síntomas principales"],
  ["relatoCronologico", "Relato cronológico"],
  ["funcionesBiologicas", "Funciones biológicas"],
  ["antecedentesFamiliares", "Antecedentes familiares"],
  ["antecedentesPersonales", "Antecedentes personales"],
  ["presionAlta", "Presión alta", "siNo"],
  ["presionBaja", "Presión baja", "siNo"],
  ["hepatitis", "Hepatitis", "siNo"],
  ["gastritis", "Gastritis", "siNo"],
  ["vih", "VIH", "siNo"],
  ["diabetes", "Diabetes", "siNo"],
  ["asma", "Asma", "siNo"],
  ["fuma", "Fuma", "siNo"],
  ["comentarioAdicional", "Comentario adicional"],
  ["enfermedadesSanguineas", "Enfermedades sanguíneas", "siNo"],
  ["enfermedadesSanguineasCuales", "Cuáles enfermedades sanguíneas"],
  ["problemasCardiacos", "Problemas cardíacos", "siNo"],
  ["problemasCardiacosCuales", "Cuáles problemas cardíacos"],
  ["otraEnfermedad", "Otra enfermedad"],
  ["cepilladoDentalFrecuencia", "Cepillado al día"],
  ["sangranEncias", "Le sangran las encías", "siNo"],
  ["hemorragiasExtraccion", "Hemorragias después de una extracción", "siNo"],
  ["bruxismo", "Rechina o aprieta los dientes", "siNo"],
  ["otraMolestiaBoca", "Otra molestia en la boca"],
  ["alergias", "Alergias"],
  ["operacionGrandeReciente", "Operación grande en los últimos años"],
  ["medicacionPermanente", "Medicación permanente"],
  ["presionArterial", "Presión arterial (mmHg)"],
  ["frecuenciaCardiaca", "Frecuencia cardíaca (bpm)"],
  ["temperatura", "Temperatura (°C)"],
  ["frecuenciaRespiratoria", "Frecuencia respiratoria (r/m)"],
  ["examenExtraoral", "Examen extraoral"],
  ["examenIntraoral", "Examen intraoral"],
];

export async function exportarPacientes(exportacion: Exportacion) {
  const { tenantId, ahora, formato, puede } = exportacion;
  const refs = await cargarReferencias(tenantId);
  const hoy = diaDe(ahora, formato.zonaHoraria);

  // Cada módulo respeta su propio permiso: el Excel no muestra más de lo que el usuario puede abrir.
  const omitidas: string[] = [];
  const incluir = <T>(permiso: string, contenido: string, cargar: () => Promise<T>): Promise<T | null> => {
    if (puede(permiso)) return cargar();
    omitidas.push(contenido);
    return Promise.resolve(null);
  };

  const [pacientes, expedientes, constancias, archivos, recetas, ordenesExamen, controles, referencias, vacunas, tenant] = await Promise.all([
    prisma.paciente.findMany({
      where: { tenantId },
      orderBy: [{ nombre: "asc" }, { apellido: "asc" }],
      select: {
        id: true, identidad: true, nombre: true, apellido: true, fechaNacimiento: true, genero: true, telefono: true, correo: true,
        direccion: true, conocioClinica: true, activo: true, createAt: true,
        seguro: { select: { nombre: true } },
        conocioClinicaCatalogo: { select: { nombre: true } },
        decisionAgendarCatalogo: { select: { nombre: true } },
      },
    }),
    prisma.expedienteClinicoPaciente.findMany({ where: { paciente: { tenantId } }, orderBy: { updateAt: "desc" } }),
    prisma.constanciaMedica.findMany({
      where: { paciente: { tenantId } },
      orderBy: { fechaGeneracion: "desc" },
      select: { pacienteId: true, medicoId: true, fechaGeneracion: true, tipo: true, diasReposo: true, dia: true, horaEntrada: true, horaSalida: true, motivo: true },
    }),
    prisma.pacienteArchivo.findMany({
      where: { paciente: { tenantId } },
      orderBy: { createAt: "desc" },
      select: { pacienteId: true, nombre: true, mimeType: true, size: true, createAt: true },
    }),
    prisma.receta.findMany({
      where: { tenantId },
      orderBy: { fecha: "desc" },
      select: { id: true, pacienteId: true, medicoId: true, fecha: true, medicamentos: true, indicaciones: true, anulada: true },
    }),
    prisma.ordenExamen.findMany({
      where: { tenantId },
      orderBy: { fecha: "desc" },
      select: { id: true, pacienteId: true, medicoId: true, fecha: true, examenes: true, motivo: true, indicaciones: true, anulada: true, resultadosAt: true },
    }),
    prisma.control.findMany({ where: { tenantId }, orderBy: { dia: "desc" }, select: { pacienteId: true, medicoId: true, dia: true, motivo: true, cerradoAt: true, createAt: true } }),
    prisma.referencia.findMany({
      where: { tenantId },
      orderBy: { fecha: "desc" },
      select: { id: true, pacienteId: true, medicoId: true, fecha: true, especialidad: true, dirigidaA: true, motivo: true, resumen: true, urgente: true, anulada: true },
    }),
    prisma.vacuna.findMany({ where: { tenantId }, orderBy: { dia: "desc" }, select: { pacienteId: true, nombre: true, dosis: true, dia: true, lote: true } }),
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { odontologia: true } }),
  ]);
  const odontologia = tenant?.odontologia ?? true;
  const preguntas = PREGUNTAS_EXPEDIENTE.filter(([campo]) => odontologia || !PREGUNTAS_BOCA.has(campo) || expedientes.some((expediente) => expediente[campo] !== null));

  const clinica = await incluir("ver_citas", odontologia ? "citas, consultas y odontograma" : "citas y consultas", () => cargarClinica(tenantId));
  const cotizaciones = await incluir("ver_cotizaciones", "cotizaciones", () => cargarCotizaciones(tenantId));
  const planes = await incluir("ver_planes_tratamiento", "planes de tratamiento y seguimientos", () => cargarPlanes(tenantId));
  const cobros = await incluir("ver_pagos", "órdenes de cobro, pagos, recibos y financiamientos", () => cargarCobros(exportacion, refs));

  const hojas: Hoja[] = [];
  type Paciente = (typeof pacientes)[number];
  const columnas: Columna<Paciente>[] = [
    { titulo: "Paciente", valor: (p) => `${p.nombre} ${p.apellido}`.trim() },
    { titulo: "Identidad", valor: (p) => p.identidad },
    { titulo: "Nombre", valor: (p) => p.nombre },
    { titulo: "Apellido", valor: (p) => p.apellido },
    { titulo: "Fecha de nacimiento", tipo: "fecha", valor: (p) => p.fechaNacimiento },
    { titulo: "Edad", tipo: "numero", valor: (p) => edadEn(p.fechaNacimiento, hoy, formato.zonaHoraria) },
    { titulo: "Género", valor: (p) => p.genero },
    { titulo: "Teléfono", valor: (p) => p.telefono },
    { titulo: "Correo", valor: (p) => p.correo },
    { titulo: "Dirección", valor: (p) => p.direccion },
    { titulo: "Seguro", valor: (p) => p.seguro?.nombre },
    { titulo: "Cómo conoció la clínica", valor: (p) => p.conocioClinicaCatalogo?.nombre ?? legible(p.conocioClinica) },
    { titulo: "Por qué decidió agendar", valor: (p) => p.decisionAgendarCatalogo?.nombre },
    { titulo: "Estado", valor: (p) => (p.activo ? "Activo" : "Inactivo") },
    { titulo: "Registrado el", tipo: "fecha", valor: (p) => p.createAt },
  ];

  if (clinica) {
    const citasPorPaciente = new Map<string, number>();
    const consultasPorPaciente = new Map<string, number>();
    const ultimaConsulta = new Map<string, Date>();
    for (const { pacienteId } of clinica.citas) citasPorPaciente.set(pacienteId, (citasPorPaciente.get(pacienteId) ?? 0) + 1);
    for (const { cita, fechaConsulta } of clinica.consultas) {
      consultasPorPaciente.set(cita.pacienteId, (consultasPorPaciente.get(cita.pacienteId) ?? 0) + 1);
      const fecha = fechaConsulta ?? cita.fechaHora;
      const anterior = ultimaConsulta.get(cita.pacienteId);
      if (!anterior || fecha > anterior) ultimaConsulta.set(cita.pacienteId, fecha);
    }
    columnas.push(
      { titulo: "Citas", tipo: "numero", valor: (p) => citasPorPaciente.get(p.id) ?? 0 },
      { titulo: "Consultas", tipo: "numero", valor: (p) => consultasPorPaciente.get(p.id) ?? 0 },
      { titulo: "Última consulta", tipo: "fecha", valor: (p) => ultimaConsulta.get(p.id) },
    );
  }
  if (cobros) {
    const pagado = new Map<string, number>();
    const saldoOrdenes = new Map<string, number>();
    const saldoFinanciado = new Map<string, number>();
    for (const orden of cobros.ordenes) {
      pagado.set(orden.pacienteId, (pagado.get(orden.pacienteId) ?? 0) + cobros.pagadoDeOrden(orden));
      saldoOrdenes.set(orden.pacienteId, (saldoOrdenes.get(orden.pacienteId) ?? 0) + cobros.saldoDeOrden(orden));
    }
    for (const { pacienteId, estado, saldo } of cobros.financiamientos) {
      if (estado !== "CANCELADO") saldoFinanciado.set(pacienteId, (saldoFinanciado.get(pacienteId) ?? 0) + Number(saldo));
    }
    columnas.push(
      { titulo: "Total pagado", tipo: "moneda", valor: (p) => pagado.get(p.id) ?? 0 },
      { titulo: "Saldo en órdenes de cobro", tipo: "moneda", valor: (p) => saldoOrdenes.get(p.id) ?? 0 },
      { titulo: "Saldo en financiamientos", tipo: "moneda", valor: (p) => saldoFinanciado.get(p.id) ?? 0 },
    );
  }

  hojas.push(
    crearHoja("Pacientes", "Datos de todos los pacientes, activos e inactivos, con sus totales.", pacientes, columnas),
    crearHoja("Expediente clínico", "Antecedentes, cuestionario médico y examen clínico.", expedientes, [
      ...columnasPaciente<Expediente>(refs, (e) => e.pacienteId),
      ...preguntas.map(([campo, titulo, tipo]): Columna<Expediente> => ({ titulo, tipo, valor: (e) => e[campo] })),
      { titulo: "Actualizado el", tipo: "fechaHora", valor: (e) => e.updateAt },
    ]),
  );

  if (clinica) {
    const { citas, consultas, servicios, productos, archivosConsulta, diagnosticos } = clinica;
    const consultaPorId = new Map(consultas.map((consulta) => [consulta.id, consulta]));
    type Consulta = (typeof consultas)[number];
    const fechaDe = (consulta: Consulta | undefined) => consulta && (consulta.fechaConsulta ?? consulta.cita.fechaHora);
    const pacienteDe = (consultaId: string) => consultaPorId.get(consultaId)?.cita.pacienteId;
    const columnasConsulta = <T extends { consultaId: string }>(): Columna<T>[] => [
      ...columnasPaciente<T>(refs, (fila) => pacienteDe(fila.consultaId)),
      { titulo: "Consulta", valor: (fila) => codigo(fila.consultaId) },
      { titulo: "Fecha de consulta", tipo: "fecha", valor: (fila) => fechaDe(consultaPorId.get(fila.consultaId)) },
      { titulo: "Doctor", valor: (fila) => refs.medico(consultaPorId.get(fila.consultaId)?.cita.medicoId) },
    ];

    type Hallazgo = { consultaId: string; pieza: number; detalle: Partial<OdontogramaEntry> | null };
    const odontograma = consultas.flatMap((consulta): Hallazgo[] => {
      const detalles = leerLista(consulta.odontogramaDetalle).filter(
        (entrada): entrada is Partial<OdontogramaEntry> & { toothId: number } =>
          typeof (entrada as Partial<OdontogramaEntry> | null)?.toothId === "number",
      );
      const conDetalle = new Set(detalles.map((entrada) => entrada.toothId));
      // Las consultas antiguas guardaban solo la pieza, sin el tratamiento.
      const sinDetalle = leerLista(consulta.piezasTratadas).filter((pieza): pieza is number => typeof pieza === "number" && !conDetalle.has(pieza));
      return [
        ...detalles.map((detalle) => ({ consultaId: consulta.id, pieza: detalle.toothId, detalle })),
        ...sinDetalle.map((pieza) => ({ consultaId: consulta.id, pieza, detalle: null })),
      ];
    });
    const caraDe = ({ pieza, detalle }: Hallazgo) => {
      if (!detalle?.surface) return null;
      if (detalle.surface === "FULL") return "Pieza completa";
      return SURFACES.includes(detalle.surface) ? surfaceName(pieza, detalle.surface as ToothSurface) : detalle.surface;
    };

    hojas.push(
      crearHoja("Citas", "Todas las citas: programadas, atendidas y canceladas.", citas, [
        ...columnasPaciente<(typeof citas)[number]>(refs, (c) => c.pacienteId),
        { titulo: "Fecha y hora", tipo: "fechaHora", valor: (c) => c.fechaHora },
        { titulo: "Estado", valor: (c) => legible(c.estado) },
        { titulo: "Doctor", valor: (c) => refs.medico(c.medicoId) },
        { titulo: "Consultorio", valor: (c) => c.consultorio.nombre },
        { titulo: "Motivo", valor: (c) => c.motivo },
        { titulo: "Observación", valor: (c) => c.observacion },
        { titulo: "Consulta", valor: (c) => codigo(c.consulta?.id) },
      ]),
      crearHoja("Consultas", "Diagnóstico, notas y total de cada consulta.", consultas, [
        ...columnasPaciente<Consulta>(refs, (c) => c.cita.pacienteId),
        { titulo: "Consulta", valor: (c) => codigo(c.id) },
        { titulo: "Fecha de consulta", tipo: "fecha", valor: fechaDe },
        { titulo: "Doctor", valor: (c) => refs.medico(c.cita.medicoId) },
        { titulo: "Motivo de la visita", valor: (c) => c.motivoConsulta },
        { titulo: "Enfermedad actual", valor: (c) => c.enfermedadActual },
        { titulo: "Diagnóstico", valor: (c) => c.diagnostico },
        { titulo: "Observaciones clínicas", valor: (c) => c.observacionesClinicas },
        { titulo: "Examen físico", valor: (c) => c.examenFisico },
        { titulo: "Presión (mmHg)", valor: (c) => (c.presionSistolica && c.presionDiastolica ? `${c.presionSistolica}/${c.presionDiastolica}` : null) },
        { titulo: "Pulso (por minuto)", tipo: "numero", valor: (c) => c.frecuenciaCardiaca },
        { titulo: "Respiraciones (por minuto)", tipo: "numero", valor: (c) => c.frecuenciaRespiratoria },
        { titulo: "Temperatura (°C)", tipo: "numero", valor: (c) => (c.temperatura === null ? null : Number(c.temperatura)) },
        { titulo: "Oxígeno (%)", tipo: "numero", valor: (c) => c.saturacion },
        { titulo: "Peso (kg)", tipo: "numero", valor: (c) => (c.pesoKg === null ? null : Number(c.pesoKg)) },
        { titulo: "Peso (lb)", tipo: "numero", valor: (c) => (c.pesoKg === null ? null : Math.round(aLibras(Number(c.pesoKg)) * 10) / 10) },
        { titulo: "Talla (cm)", tipo: "numero", valor: (c) => (c.tallaCm === null ? null : Number(c.tallaCm)) },
        { titulo: "Masa corporal (IMC)", tipo: "numero", valor: (c) => { const imc = masaCorporal(Number(c.pesoKg), Number(c.tallaCm)); return imc === null ? null : Number(imc); } },
        { titulo: "Perímetro cefálico (cm)", tipo: "numero", valor: (c) => (c.perimetroCefalicoCm === null ? null : Number(c.perimetroCefalicoCm)) },
        { titulo: "Notas", valor: (c) => c.notas },
        { titulo: "Promoción", valor: (c) => c.promocion?.nombre },
        { titulo: "Descuento", tipo: "porcentaje", valor: (c) => c.descuento },
        { titulo: "Total", tipo: "moneda", valor: (c) => c.total },
        { titulo: "Financiamiento", valor: (c) => codigo(c.financiamientoId) },
      ]),
      crearHoja("Diagnósticos", "Una fila por cada diagnóstico con código CIE-10.", diagnosticos, [
        ...columnasConsulta<(typeof diagnosticos)[number]>(),
        { titulo: "Código", valor: (d) => d.codigo },
        { titulo: "Diagnóstico", valor: (d) => d.nombre },
      ]),
      crearHoja("Servicios de consultas", "Servicios realizados en cada consulta.", servicios, [
        ...columnasConsulta<(typeof servicios)[number]>(),
        { titulo: "Servicio", valor: (s) => refs.servicio(s.servicioId) },
        { titulo: "Cantidad", tipo: "numero", valor: (s) => s.cantidad },
        { titulo: "Precio aplicado", tipo: "moneda", valor: (s) => s.precioAplicado },
        { titulo: "Subtotal", tipo: "moneda", valor: (s) => Number(s.precioAplicado) * s.cantidad },
      ]),
      crearHoja("Productos de consultas", "Productos usados o vendidos en cada consulta.", productos, [
        ...columnasConsulta<(typeof productos)[number]>(),
        { titulo: "Producto", valor: (p) => refs.producto(p.productoId) },
        { titulo: "Cantidad", tipo: "numero", valor: (p) => p.cantidad },
        { titulo: "Precio unitario", tipo: "moneda", valor: (p) => p.precioUnitarioAplicado },
        { titulo: "Subtotal", tipo: "moneda", valor: (p) => Number(p.precioUnitarioAplicado) * p.cantidad },
      ]),
      ...(odontologia || odontograma.length > 0 ? [crearHoja("Odontograma", "Una fila por cada hallazgo o tratamiento marcado en un diente.", odontograma, [
        ...columnasConsulta<Hallazgo>(),
        { titulo: "Pieza", tipo: "numero", valor: (h) => h.pieza },
        { titulo: "Diente", valor: (h) => toothName(h.pieza) },
        { titulo: "Dentición", valor: (h) => (isTemporary(h.pieza) ? "Temporal" : "Permanente") },
        { titulo: "Cara", valor: caraDe },
        { titulo: "Hallazgo o tratamiento", valor: (h) => h.detalle?.treatmentName ?? "Sin detalle" },
        { titulo: "Categoría", valor: (h) => h.detalle?.category },
        { titulo: "Estado", valor: (h) => (h.detalle?.state ? (h.detalle.state === "malo" ? "Mal estado" : "Buen estado") : null) },
      ])] : []),
    );
    archivos.push(
      ...archivosConsulta.flatMap(({ consultaId, ...archivo }) => {
        const pacienteId = pacienteDe(consultaId);
        return pacienteId ? [{ ...archivo, pacienteId, consultaId }] : [];
      }),
    );
  }

  if (cotizaciones) {
    const { encabezados, detalles } = cotizaciones;
    const cotizacionPorId = new Map(encabezados.map((cotizacion) => [cotizacion.id, cotizacion]));
    hojas.push(
      crearHoja("Cotizaciones", "Cotizaciones de cada paciente.", encabezados, [
        ...columnasPaciente<(typeof encabezados)[number]>(refs, (c) => c.pacienteId),
        { titulo: "Cotización", valor: (c) => codigo(c.id) },
        { titulo: "Fecha", tipo: "fecha", valor: (c) => c.fecha },
        { titulo: "Estado", valor: (c) => legible(c.estado) },
        { titulo: "Total", tipo: "moneda", valor: (c) => c.total },
        { titulo: "Observación", valor: (c) => c.observacion },
      ]),
      crearHoja("Detalle de cotizaciones", "Servicios incluidos en cada cotización.", detalles, [
        ...columnasPaciente<(typeof detalles)[number]>(refs, (d) => cotizacionPorId.get(d.cotizacionId)?.pacienteId),
        { titulo: "Cotización", valor: (d) => codigo(d.cotizacionId) },
        { titulo: "Fecha", tipo: "fecha", valor: (d) => cotizacionPorId.get(d.cotizacionId)?.fecha },
        { titulo: "Servicio", valor: (d) => refs.servicio(d.servicioId) },
        { titulo: "Cantidad", tipo: "numero", valor: (d) => d.cantidad },
        { titulo: "Precio unitario", tipo: "moneda", valor: (d) => d.precioUnitario },
        { titulo: "Subtotal", tipo: "moneda", valor: (d) => Number(d.precioUnitario) * d.cantidad },
        { titulo: "Observación", valor: (d) => d.observacion },
      ]),
    );
  }

  if (planes) {
    const { encabezados, etapas, servicios, seguimientos } = planes;
    const planPorId = new Map(encabezados.map((plan) => [plan.id, plan]));
    const etapaPorId = new Map(etapas.map((etapa) => [etapa.id, etapa]));
    const planDeEtapa = (etapaId: string) => planPorId.get(etapaPorId.get(etapaId)?.planId ?? "");
    hojas.push(
      crearHoja("Planes de tratamiento", "Planes de cada paciente.", encabezados, [
        ...columnasPaciente<(typeof encabezados)[number]>(refs, (p) => p.pacienteId),
        { titulo: "Plan", valor: (p) => p.nombre },
        { titulo: "Descripción", valor: (p) => p.descripcion },
        { titulo: "Estado", valor: (p) => legible(p.estado) },
        { titulo: "Inicio", tipo: "fecha", valor: (p) => p.fechaInicio },
        { titulo: "Fin", tipo: "fecha", valor: (p) => p.fechaFin },
        { titulo: "Doctor responsable", valor: (p) => refs.medico(p.medicoResponsableId) },
      ]),
      crearHoja("Etapas de planes", "Etapas de cada plan de tratamiento.", etapas, [
        ...columnasPaciente<(typeof etapas)[number]>(refs, (e) => planPorId.get(e.planId)?.pacienteId),
        { titulo: "Plan", valor: (e) => planPorId.get(e.planId)?.nombre },
        { titulo: "Orden", tipo: "numero", valor: (e) => e.orden },
        { titulo: "Etapa", valor: (e) => e.nombre },
        { titulo: "Descripción", valor: (e) => e.descripcion },
        { titulo: "Repeticiones", tipo: "numero", valor: (e) => e.repeticiones },
        { titulo: "Días entre citas", tipo: "numero", valor: (e) => e.intervaloDias },
        { titulo: "Requiere cita", tipo: "siNo", valor: (e) => e.programarCita },
        { titulo: "Doctor responsable", valor: (e) => refs.medico(e.responsableMedicoId) },
      ]),
      crearHoja("Servicios de planes", "Servicios de cada etapa. Sin precio propio, se usa el precio base actual.", servicios, [
        ...columnasPaciente<(typeof servicios)[number]>(refs, (s) => planDeEtapa(s.etapaId)?.pacienteId),
        { titulo: "Plan", valor: (s) => planDeEtapa(s.etapaId)?.nombre },
        { titulo: "Etapa", valor: (s) => etapaPorId.get(s.etapaId)?.nombre },
        { titulo: "Servicio", valor: (s) => s.servicio.nombre },
        { titulo: "Cantidad", tipo: "numero", valor: (s) => s.cantidad },
        { titulo: "Precio", tipo: "moneda", valor: (s) => s.precioAplicado ?? s.servicio.precioBase },
        { titulo: "Subtotal", tipo: "moneda", valor: (s) => Number(s.precioAplicado ?? s.servicio.precioBase) * s.cantidad },
      ]),
      crearHoja("Seguimientos", "Citas de seguimiento previstas en los planes.", seguimientos, [
        ...columnasPaciente<(typeof seguimientos)[number]>(refs, (s) => s.pacienteId),
        { titulo: "Plan", valor: (s) => planDeEtapa(s.etapaId)?.nombre },
        { titulo: "Etapa", valor: (s) => etapaPorId.get(s.etapaId)?.nombre },
        { titulo: "Fecha programada", tipo: "fecha", valor: (s) => s.fechaProgramada },
        { titulo: "Fecha realizada", tipo: "fecha", valor: (s) => s.fechaRealizada },
        { titulo: "Estado", valor: (s) => legible(s.estado) },
        { titulo: "Cita", tipo: "fechaHora", valor: (s) => s.cita?.fechaHora },
        { titulo: "Nota", valor: (s) => s.nota },
      ]),
    );
  }

  if (cobros) hojas.push(...cobros.hojas);

  type Recetado = { receta: (typeof recetas)[number]; medicamento: ReturnType<typeof medicamentoSchema.parse> };
  const recetados = recetas.flatMap((receta): Recetado[] => medicamentoSchema.array().catch([]).parse(receta.medicamentos).map((medicamento) => ({ receta, medicamento })));
  type Pedido = { orden: (typeof ordenesExamen)[number]; examen: Examen };
  const pedidos = ordenesExamen.flatMap((orden): Pedido[] => examenSchema.array().catch([]).parse(orden.examenes).map((examen) => ({ orden, examen })));
  hojas.push(
    crearHoja("Recetas", "Una fila por cada medicamento recetado.", recetados, [
      ...columnasPaciente<Recetado>(refs, (r) => r.receta.pacienteId),
      { titulo: "Receta", valor: (r) => codigo(r.receta.id) },
      { titulo: "Fecha", tipo: "fechaHora", valor: (r) => r.receta.fecha },
      { titulo: "Doctor", valor: (r) => refs.medico(r.receta.medicoId) },
      { titulo: "Medicamento", valor: (r) => r.medicamento.nombre },
      { titulo: "Cómo se toma", valor: (r) => r.medicamento.dosis },
      { titulo: "Durante", valor: (r) => r.medicamento.duracion },
      { titulo: "Cantidad", valor: (r) => r.medicamento.cantidad },
      { titulo: "Indicaciones", valor: (r) => r.receta.indicaciones },
      { titulo: "Estado", valor: (r) => (r.receta.anulada ? "Anulada" : "Vigente") },
    ]),
    crearHoja("Exámenes", "Una fila por cada examen pedido.", pedidos, [
      ...columnasPaciente<Pedido>(refs, (p) => p.orden.pacienteId),
      { titulo: "Orden", valor: (p) => codigo(p.orden.id) },
      { titulo: "Fecha", tipo: "fechaHora", valor: (p) => p.orden.fecha },
      { titulo: "Doctor", valor: (p) => refs.medico(p.orden.medicoId) },
      { titulo: "Grupo", valor: (p) => p.examen.grupo },
      { titulo: "Examen", valor: (p) => p.examen.nombre },
      { titulo: "Motivo", valor: (p) => p.orden.motivo },
      { titulo: "Indicaciones", valor: (p) => p.orden.indicaciones },
      { titulo: "Resultados recibidos", tipo: "fechaHora", valor: (p) => p.orden.resultadosAt },
      { titulo: "Estado", valor: (p) => (p.orden.anulada ? "Anulada" : p.orden.resultadosAt ? "Con resultados" : "Pendiente") },
    ]),
    crearHoja("Controles", "Cuándo debe volver cada paciente.", controles, [
      ...columnasPaciente<(typeof controles)[number]>(refs, (c) => c.pacienteId),
      { titulo: "Debe volver", tipo: "fecha", valor: (c) => c.dia },
      { titulo: "Para qué", valor: (c) => c.motivo },
      { titulo: "Doctor", valor: (c) => refs.medico(c.medicoId) },
      { titulo: "Anotado el", tipo: "fecha", valor: (c) => c.createAt },
      { titulo: "Quitado de la lista el", tipo: "fecha", valor: (c) => c.cerradoAt },
    ]),
    crearHoja("Referencias", "Pacientes enviados a un especialista.", referencias, [
      ...columnasPaciente<(typeof referencias)[number]>(refs, (r) => r.pacienteId),
      { titulo: "Referencia", valor: (r) => codigo(r.id) },
      { titulo: "Fecha", tipo: "fechaHora", valor: (r) => r.fecha },
      { titulo: "Doctor", valor: (r) => refs.medico(r.medicoId) },
      { titulo: "Especialidad", valor: (r) => r.especialidad },
      { titulo: "Dirigida a", valor: (r) => r.dirigidaA },
      { titulo: "Urgente", tipo: "siNo", valor: (r) => r.urgente },
      { titulo: "Motivo", valor: (r) => r.motivo },
      { titulo: "Resumen del caso", valor: (r) => r.resumen },
      { titulo: "Estado", valor: (r) => (r.anulada ? "Anulada" : "Vigente") },
    ]),
    crearHoja("Vacunas", "Vacunas anotadas de cada paciente.", vacunas, [
      ...columnasPaciente<(typeof vacunas)[number]>(refs, (v) => v.pacienteId),
      { titulo: "Vacuna", valor: (v) => v.nombre },
      { titulo: "Dosis", valor: (v) => v.dosis },
      { titulo: "Fecha", tipo: "fecha", valor: (v) => v.dia },
      { titulo: "Lote", valor: (v) => v.lote },
    ]),
    crearHoja("Constancias médicas", "Constancias de reposo, de asistencia y de buena salud.", constancias, [
      ...columnasPaciente<(typeof constancias)[number]>(refs, (c) => c.pacienteId),
      { titulo: "Fecha", tipo: "fechaHora", valor: (c) => c.fechaGeneracion },
      { titulo: "Doctor", valor: (c) => refs.medico(c.medicoId) },
      { titulo: "Tipo", valor: (c) => (esTipoConstancia(c.tipo) ? TIPOS_CONSTANCIA[c.tipo] : c.tipo) },
      { titulo: "Días de reposo", tipo: "numero", valor: (c) => (c.tipo === "reposo" ? c.diasReposo : null) },
      { titulo: "Día que vino", tipo: "fecha", valor: (c) => c.dia },
      { titulo: "Entrada", valor: (c) => c.horaEntrada },
      { titulo: "Salida", valor: (c) => c.horaSalida },
      { titulo: "Motivo", valor: (c) => c.motivo },
    ]),
    crearHoja<{ pacienteId: string; consultaId?: string; nombre: string; mimeType: string | null; size: number | null; createAt: Date }>(
      "Archivos",
      "Lista de archivos subidos. Los archivos se abren desde la aplicación.",
      archivos,
      [
        ...columnasPaciente<{ pacienteId: string }>(refs, (a) => a.pacienteId),
        { titulo: "Archivo", valor: (a) => a.nombre },
        { titulo: "Subido en", valor: (a) => (a.consultaId ? "Consulta" : "Expediente") },
        { titulo: "Consulta", valor: (a) => codigo(a.consultaId) },
        { titulo: "Tipo", valor: (a) => a.mimeType },
        { titulo: "Tamaño (KB)", tipo: "numero", valor: (a) => (a.size === null ? null : a.size / 1024) },
        { titulo: "Subido el", tipo: "fechaHora", valor: (a) => a.createAt },
      ],
    ),
  );

  return terminarLibro(exportacion, {
    archivo: "pacientes",
    titulo: "Información completa de pacientes",
    alcance: "Todos los pacientes, de todas las fechas. No depende de los filtros de la pantalla.",
    hojas,
    omitidas,
    notas: [
      "Las columnas Paciente e Identidad se repiten en todas las hojas: sirven para filtrar a una persona o cruzar información.",
      "Los códigos como #1a2b3c4d unen una hoja con otra, por ejemplo una cotización con su detalle.",
      "Los ingresos, egresos y honorarios están en el Excel de Contabilidad.",
      "Este archivo contiene información médica confidencial. Guárdalo en un lugar seguro.",
    ],
  });
}

async function cargarClinica(tenantId: string) {
  const [citas, consultas] = await Promise.all([
    prisma.cita.findMany({
      where: { tenantId },
      orderBy: { fechaHora: "desc" },
      select: {
        pacienteId: true, medicoId: true, fechaHora: true, estado: true, motivo: true, observacion: true,
        consultorio: { select: { nombre: true } },
        consulta: { select: { id: true } },
      },
    }),
    prisma.consulta.findMany({
      where: { cita: { tenantId } },
      orderBy: { cita: { fechaHora: "desc" } },
      select: {
        id: true, fechaConsulta: true, motivoConsulta: true, enfermedadActual: true, diagnostico: true, notas: true, observacionesClinicas: true, piezasTratadas: true,
        examenFisico: true, presionSistolica: true, presionDiastolica: true, frecuenciaCardiaca: true, frecuenciaRespiratoria: true, temperatura: true,
        saturacion: true, pesoKg: true, tallaCm: true, perimetroCefalicoCm: true,
        odontogramaDetalle: true, total: true, descuento: true, financiamientoId: true,
        cita: { select: { pacienteId: true, medicoId: true, fechaHora: true } },
        promocion: { select: { nombre: true } },
      },
    }),
  ]);
  const deLaClinica = { consulta: { cita: { tenantId } } };
  const [servicios, productos, archivosConsulta, diagnosticos] = await Promise.all([
    prisma.consultaServicio.findMany({ where: deLaClinica, select: { consultaId: true, servicioId: true, cantidad: true, precioAplicado: true } }),
    prisma.consultaProducto.findMany({ where: deLaClinica, select: { consultaId: true, productoId: true, cantidad: true, precioUnitarioAplicado: true } }),
    prisma.consultaArchivo.findMany({
      where: deLaClinica,
      orderBy: { createAt: "desc" },
      select: { consultaId: true, nombre: true, mimeType: true, size: true, createAt: true },
    }),
    prisma.consultaDiagnostico.findMany({ where: { tenantId }, orderBy: [{ consulta: { cita: { fechaHora: "desc" } } }, { orden: "asc" }], select: { consultaId: true, codigo: true, nombre: true } }),
  ]);
  return { citas, consultas, servicios, productos, archivosConsulta, diagnosticos };
}

async function cargarCotizaciones(tenantId: string) {
  const [encabezados, detalles] = await Promise.all([
    prisma.cotizacion.findMany({
      where: { tenantId },
      orderBy: { fecha: "desc" },
      select: { id: true, pacienteId: true, fecha: true, estado: true, total: true, observacion: true },
    }),
    prisma.cotizacionServicio.findMany({
      where: { cotizacion: { tenantId } },
      orderBy: { cotizacion: { fecha: "desc" } },
      select: { cotizacionId: true, servicioId: true, cantidad: true, precioUnitario: true, observacion: true },
    }),
  ]);
  return { encabezados, detalles };
}

async function cargarPlanes(tenantId: string) {
  const [encabezados, etapas, servicios, seguimientos] = await Promise.all([
    prisma.planTratamiento.findMany({
      where: { tenantId },
      orderBy: { fechaInicio: "desc" },
      select: { id: true, pacienteId: true, nombre: true, descripcion: true, estado: true, fechaInicio: true, fechaFin: true, medicoResponsableId: true },
    }),
    prisma.planEtapa.findMany({
      where: { plan: { tenantId } },
      orderBy: [{ planId: "asc" }, { orden: "asc" }],
      select: {
        id: true, planId: true, nombre: true, descripcion: true, orden: true, intervaloDias: true, repeticiones: true, programarCita: true,
        responsableMedicoId: true,
      },
    }),
    prisma.planEtapaServicio.findMany({
      where: { etapa: { plan: { tenantId } } },
      orderBy: { etapaId: "asc" },
      select: { etapaId: true, cantidad: true, precioAplicado: true, servicio: { select: { nombre: true, precioBase: true } } },
    }),
    prisma.seguimiento.findMany({
      where: { etapa: { plan: { tenantId } } },
      orderBy: { fechaProgramada: "desc" },
      select: {
        etapaId: true, pacienteId: true, fechaProgramada: true, fechaRealizada: true, estado: true, nota: true,
        cita: { select: { fechaHora: true } },
      },
    }),
  ]);
  return { encabezados, etapas, servicios, seguimientos };
}
