import * as z from "zod";
import { diagnosticoSchema, MAXIMO_DIAGNOSTICOS } from "@/lib/cie10";
import { controlSchema } from "@/lib/controles";
import { signosVitalesCampos } from "@/lib/signos-vitales";

export const ConsultaSchema = z.object({
  id: z.string().optional(),
  citaId: z.string().min(1, "La cita es requerida"),
  fechaConsulta: z.date().optional().nullable(),
  motivoConsulta: z.string().trim().max(255, "El motivo de la visita es muy largo").nullable().optional(),
  enfermedadActual: z.string().max(10_000, "La enfermedad actual es muy larga").nullable().optional(),
  diagnostico: z.string().nullable().optional(),
  diagnosticos: z.array(diagnosticoSchema).max(MAXIMO_DIAGNOSTICOS, `Una consulta lleva hasta ${MAXIMO_DIAGNOSTICOS} diagnósticos con código`).optional(),
  /** Vacío: no hay control. Sin enviar: se deja el que estaba. */
  control: controlSchema.nullable().optional(),
  notas: z.string().nullable().optional(),
  observacionesClinicas: z.string().nullable().optional(),
  examenFisico: z.string().max(10_000, "El examen físico es muy largo").nullable().optional(),
  ...signosVitalesCampos,
  piezasTratadas: z.array(z.number()).optional().nullable(),
  odontogramaDetalle: z.array(z.object({
    toothId: z.number(),
    surface: z.enum(["M", "D", "V", "L", "O", "FULL"]),
    state: z.enum(["bueno", "malo"]).optional(),
    treatmentId: z.string(),
    treatmentName: z.string(),
    category: z.string(),
    color: z.string(),
    icon: z.string(),
  })).optional().nullable(),
  total: z.number().optional(),
  descuento: z.number().min(0, "El descuento debe ser mayor o igual a 0").max(100, "El descuento no puede superar 100%").optional().nullable(),
  servicios: z.array(
    z.object({
      id: z.string().optional(),
      servicioId: z.string().min(1, "El servicio es requerido"),
      precioAplicado: z.number().min(0, "El precio debe ser mayor o igual a 0"),
      cantidad: z.number().min(1, "La cantidad debe ser mayor a 0"),
      servicioNombre: z.string().optional(),
    })
  ).optional(),
  productos: z.array(
    z.object({
      id: z.string().optional(),
      productoId: z.string().min(1, "El producto es requerido"),
      cantidad: z.number().min(1, "La cantidad debe ser mayor a 0"),
      precioUnitarioAplicado: z.number().min(0, "El precio debe ser mayor o igual a 0").optional().nullable(),
      productoNombre: z.string().optional(),
    })
  ).optional(),
  seguimientoId: z.string().optional().nullable(),
  financiamientoId: z.string().optional().nullable(),
  promocionId: z.string().optional().nullable(),
  // Datos de la cita para mostrar
  cita: z.object({
    id: z.string(),
    fechaHora: z.date(),
    motivo: z.string().nullable().optional(),
    paciente: z.object({
      id: z.string(),
      nombre: z.string(),
      apellido: z.string(),
      identidad: z.string(),
    }).optional(),
    medico: z.object({
      idEmpleado: z.string(),
      empleado: z.object({
        nombre: z.string(),
        apellido: z.string(),
      }).optional(),
    }).optional(),
  }).optional(),
}).superRefine(({ presionSistolica: alta, presionDiastolica: baja }, contexto) => {
  const falla = (message: string) => contexto.addIssue({ code: z.ZodIssueCode.custom, path: ["presionSistolica"], message });
  if ((alta ?? null) === null && (baja ?? null) === null) return;
  if (!alta || !baja) falla("Presión: escribe los dos números, por ejemplo 120 y 80.");
  else if (alta <= baja) falla("Presión: el primer número es el más alto, por ejemplo 120 y 80.");
});

export type Consulta = z.infer<typeof ConsultaSchema>;
