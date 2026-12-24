import * as z from "zod";

// Enums para UI
export const METODOS_PAGO = [
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "TARJETA", label: "Tarjeta" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
  { value: "SEGURO", label: "Seguro" },
  { value: "OTRO", label: "Otro" },
] as const;

export const ESTADOS_PAGO = [
  { value: "REGISTRADO", label: "Registrado" },
  { value: "APLICADO", label: "Aplicado" },
  { value: "REVERTIDO", label: "Revertido" },
] as const;

export const ESTADOS_FINANCIAMIENTO = [
  { value: "ACTIVO", label: "Activo" },
  { value: "PAGADO", label: "Pagado" },
  { value: "VENCIDO", label: "Vencido" },
  { value: "CANCELADO", label: "Cancelado" },
] as const;

export const TIPOS_CONCEPTO_RECIBO = [
  { value: "CONSULTA", label: "Consulta" },
  { value: "PLAN_TRATAMIENTO", label: "Plan de tratamiento" },
  { value: "CUOTA_FINANCIAMIENTO", label: "Cuota de financiamiento" },
  { value: "ANTICIPO", label: "Anticipo" },
  { value: "OTRO", label: "Otro" },
] as const;

// Schema para crear Pago
export const CreatePagoSchema = z.object({
  monto: z.number().min(0.01, "El monto debe ser mayor a 0"),
  metodo: z.enum(["EFECTIVO", "TARJETA", "TRANSFERENCIA", "SEGURO", "OTRO"]),
  referencia: z.string().max(100).optional().nullable(),
  comentario: z.string().max(255).optional().nullable(),
  esAbono: z.boolean(),
  ordenCobroId: z.string().min(1, "La orden de cobro es requerida"),
});

export const UpdatePagoFechaSchema = z.object({
  pagoId: z.string().min(1, "El pago es requerido"),
  fechaPago: z.coerce.date({ invalid_type_error: "La fecha de pago no es válida" }),
});

// Schema para crear Financiamiento
export const CreateFinanciamientoSchema = z.object({
  pacienteId: z.string().min(1, "El paciente es requerido"),
  cotizacionId: z.string().optional().nullable(),
  planTratamientoId: z.string().optional().nullable(),
  montoTotal: z.number().min(0.01, "El monto total debe ser mayor a 0"),
  anticipo: z.number().min(0, "El anticipo debe ser mayor o igual a 0"),
  cuotas: z.number().int().min(1, "Debe haber al menos 1 cuota"),
  interes: z.number().min(0, "El interés no puede ser negativo").max(999.99, "Revisa el interés: es demasiado alto"),
  /** Cómo se pagó el anticipo. YA_REGISTRADO: se cobró por aparte y no se registra otra vez. */
  anticipoMetodo: z.enum(["EFECTIVO", "TARJETA", "TRANSFERENCIA", "SEGURO", "OTRO", "YA_REGISTRADO"]).optional().nullable(),
  anticipoReferencia: z.string().max(100).optional().nullable(),
  fechaInicio: z.date({
    required_error: "La fecha de inicio es requerida",
    invalid_type_error: "La fecha debe ser válida",
  }),
}).refine(
  (data) => data.anticipo <= data.montoTotal,
  { message: "El anticipo no puede ser mayor al monto total", path: ["anticipo"] }
);

// Cuota de financiamiento (para mostrar)
export const CuotaFinanciamientoSchema = z.object({
  id: z.string(),
  financiamientoId: z.string(),
  numero: z.number(),
  monto: z.number(),
  fechaVencimiento: z.date(),
  pagada: z.boolean(),
  fechaPago: z.date().optional().nullable(),
  pagoId: z.string().optional().nullable(),
});

// Pago con relaciones (para listar)
export const PagoWithRelationsSchema = z.object({
  id: z.string(),
  monto: z.number(),
  metodo: z.string(),
  referencia: z.string().optional().nullable(),
  fechaPago: z.date(),
  estado: z.string(),
  esAbono: z.boolean().optional(),
  comentario: z.string().optional().nullable(),
  ordenCobroId: z.string(),
  // UI
  pacienteNombre: z.string().optional(),
  financiamientoRef: z.string().optional(),
  ordenRef: z.string().optional(),
  reciboId: z.string().optional(),
  reciboNumero: z.string().optional(),
});

export const ReciboDetalleSchema = z.object({
  id: z.string(),
  descripcion: z.string(),
  cantidad: z.number(),
  precioUnitario: z.number(),
  subtotal: z.number(),
});

export const ReciboSchema = z.object({
  id: z.string(),
  numero: z.string(),
  fechaEmision: z.date(),
  tipoConcepto: z.string(),
  moneda: z.string(),
  subtotal: z.number(),
  descuento: z.number(),
  impuesto: z.number(),
  total: z.number(),
  saldoAnterior: z.number().nullable().optional(),
  saldoPosterior: z.number().nullable().optional(),
  notas: z.string().nullable().optional(),
  metodoPago: z.string(),
  referenciaPago: z.string().nullable().optional(),
  fechaPago: z.date(),
  pacienteNombre: z.string(),
  pacienteIdentidad: z.string().nullable().optional(),
  pacienteTelefono: z.string().nullable().optional(),
  ordenConcepto: z.string(),
  detalles: z.array(ReciboDetalleSchema),
});

// Financiamiento con cuotas (para detalle)
export const FinanciamientoDetalleSchema = z.object({
  id: z.string(),
  pacienteId: z.string(),
  cotizacionId: z.string().optional().nullable(),
  planTratamientoId: z.string().optional().nullable(),
  montoTotal: z.number(),
  anticipo: z.number(),
  saldo: z.number(),
  cuotas: z.number(),
  interes: z.number(),
  fechaInicio: z.date(),
  fechaFin: z.date().optional().nullable(),
  estado: z.string(),
  pacienteNombre: z.string().optional(),
  cuotasLista: z.array(CuotaFinanciamientoSchema).optional(),
  totalPagado: z.number().optional(),
});

export type CreatePagoInput = z.infer<typeof CreatePagoSchema>;
export type UpdatePagoFechaInput = z.infer<typeof UpdatePagoFechaSchema>;
export type CreateFinanciamientoInput = z.infer<typeof CreateFinanciamientoSchema>;
export type PagoWithRelations = z.infer<typeof PagoWithRelationsSchema>;
export type CuotaFinanciamiento = z.infer<typeof CuotaFinanciamientoSchema>;
export type FinanciamientoDetalle = z.infer<typeof FinanciamientoDetalleSchema>;
export type Recibo = z.infer<typeof ReciboSchema>;
