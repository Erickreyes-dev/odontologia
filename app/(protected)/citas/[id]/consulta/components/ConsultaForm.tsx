"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { format, isToday } from "date-fns";
import { es } from "date-fns/locale";
import { ArrowLeft, Paperclip, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import { ConsultaSchema, type Consulta } from "../schema";
import { ARCHIVO_MUY_GRANDE, MAXIMO_ARCHIVO } from "@/lib/archivos";
import { eliminarArchivoConsulta, finalizarConsulta, registrarArchivoConsulta, upsertConsulta } from "../actions";
import { AdjuntosConsulta, subirArchivoConsulta, type ArchivoConsulta } from "./AdjuntosConsulta";
import { CuentaConsulta, type OrdenActiva } from "./CuentaConsulta";
import { DiagnosticosCie } from "./DiagnosticosCie";
import { ExamenesConsulta, type DatosExamenes } from "./ExamenesConsulta";
import { OdontogramaSelector } from "./OdontogramaSelector";
import { ProximoControl } from "./ProximoControl";
import { RecetasConsulta, type DatosRecetas } from "./RecetasConsulta";
import { ReferenciasConsulta } from "./ReferenciasConsulta";
import { SignosVitales, type SignosAnteriores } from "./SignosVitales";
import type { Diagnostico } from "@/lib/cie10";
import { simple } from "@/lib/examenes";
import { resumirCaso, type ReferenciaGuardada } from "@/lib/referencias";
import { SIGNOS, tieneSignos } from "@/lib/signos-vitales";

/** Largo de la columna `diagnostico`. Con más texto, la base de datos rechaza la consulta completa. */
const DIAGNOSTICO_MAX = 255;

interface CitaData {
  id: string;
  fechaHora: Date;
  estado: string;
  motivo: string | null;
  observacion: string | null;
  paciente: {
    id: string;
    nombre: string;
    apellido: string;
    identidad: string;
    telefono?: string | null;
    correo?: string | null;
    fechaNacimiento?: Date | null;
    genero?: string | null;
  } | null;
  medico: {
    idEmpleado: string;
    empleado?: { nombre: string; apellido: string } | null;
  } | null;
  consultorio: { id: string; nombre: string } | null;
}

export interface ConsultaFormProps {
  cita: CitaData;
  consulta: Consulta | null;
  servicios: { id: string; nombre: string; precioBase: number }[];
  productos: { id: string; nombre: string; unidad: string | null; stock: number; tipo: "CONSUMIBLE" | "VENTA"; precioVenta: number | null }[];
  seguimientos: {
    id: string;
    planNombre?: string;
    etapaNombre?: string;
    servicioNombre?: string;
    fechaProgramada: Date;
    citaId?: string | null;
    servicios?: { servicioId: string; precioAplicado: number; cantidad: number; servicioNombre?: string }[];
  }[];
  financiamientos: {
    id: string;
    pacienteId: string;
    cuotasLista?: { id: string; numero: number; monto: number; pagada: boolean }[];
  }[];
  promociones: {
    id: string;
    nombre: string;
    descripcion: string | null;
    precioPromocional: number;
    servicios: { servicioId: string; cantidad: number; precioAplicado: number | null; servicioNombre: string }[];
  }[];
  archivosConsulta: ArchivoConsulta[];
  /** Orden de cobro vigente de esta consulta, si ya se finalizó. */
  orden: OrdenActiva | null;
  /** Quien no puede ver cobros termina la consulta y vuelve a la agenda. */
  puedeCobrar: boolean;
  /** Se atiende como odontología: con odontograma. Si no, es consulta general. */
  odontologia: boolean;
  edad: string | null;
  signosAnteriores: SignosAnteriores;
  recetas: DatosRecetas;
  examenes: DatosExamenes;
  referencias: ReferenciaGuardada[];
  /** El día de la cita en la zona de la clínica. */
  visita: string;
  /** Menor de 3 años: se mide la cabeza. */
  esBebe: boolean;
  /** Un médico: hace recetas y órdenes de exámenes. */
  puedeRecetar: boolean;
}

/** Una consulta nueva arranca con los servicios de la etapa del plan que está ligada a la cita. */
function valoresIniciales({ cita, consulta, seguimientos, odontologia }: Pick<ConsultaFormProps, "cita" | "consulta" | "seguimientos" | "odontologia">): Consulta {
  const etapa = consulta ? undefined : seguimientos.find((item) => item.citaId === cita.id);
  return {
    id: consulta?.id || undefined,
    citaId: cita.id,
    fechaConsulta: consulta?.fechaConsulta ?? new Date(cita.fechaHora),
    // Lo que se anotó al agendar es un buen comienzo.
    motivoConsulta: consulta?.motivoConsulta || (consulta || odontologia ? "" : (cita.motivo ?? "")),
    enfermedadActual: consulta?.enfermedadActual || "",
    diagnostico: consulta?.diagnostico || "",
    diagnosticos: consulta?.diagnosticos ?? [],
    control: consulta?.control ?? null,
    notas: consulta?.notas || "",
    observacionesClinicas: consulta?.observacionesClinicas || "",
    examenFisico: consulta?.examenFisico || "",
    ...Object.fromEntries(SIGNOS.map((campo) => [campo, consulta?.[campo] ?? null])),
    piezasTratadas: consulta?.piezasTratadas ?? [],
    odontogramaDetalle: consulta?.odontogramaDetalle ?? [],
    servicios:
      consulta?.servicios ??
      etapa?.servicios?.map(({ servicioId, precioAplicado, cantidad, servicioNombre }) => ({ servicioId, precioAplicado, cantidad, servicioNombre })) ??
      [],
    productos: consulta?.productos ?? [],
    seguimientoId: consulta?.seguimientoId ?? etapa?.id ?? null,
    financiamientoId: consulta?.financiamientoId ?? null,
    promocionId: consulta?.promocionId ?? null,
    descuento: consulta?.descuento ?? 0,
  };
}

const primerError = (errors: FieldErrors): string | undefined => {
  for (const value of Object.values(errors)) {
    if (!value || typeof value !== "object") continue;
    if ("message" in value && typeof value.message === "string") return value.message;
    const nested = primerError(value as FieldErrors);
    if (nested) return nested;
  }
};

export function ConsultaForm({
  cita,
  consulta,
  servicios,
  productos,
  seguimientos,
  financiamientos,
  promociones,
  archivosConsulta,
  orden,
  puedeCobrar,
  odontologia,
  edad,
  signosAnteriores,
  recetas,
  examenes,
  referencias,
  visita,
  esBebe,
  puedeRecetar,
}: ConsultaFormProps) {
  const router = useRouter();
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"guardar" | "finalizar" | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [consultaId, setConsultaId] = useState(consulta?.id);
  const [archivos, setArchivos] = useState(archivosConsulta);
  const [pendientes, setPendientes] = useState<File[]>([]);
  const [verObservaciones, setVerObservaciones] = useState(Boolean(consulta?.observacionesClinicas));
  const [verNotas, setVerNotas] = useState(!odontologia || Boolean(consulta?.notas));
  const [verSignos, setVerSignos] = useState(!odontologia || tieneSignos(consulta));
  const verExamen = !odontologia || Boolean(consulta?.examenFisico);
  const verMotivo = !odontologia || Boolean(consulta?.motivoConsulta || consulta?.enfermedadActual);
  const verCodigos = !odontologia || Boolean(consulta?.diagnosticos?.length);
  const [verFecha, setVerFecha] = useState(false);

  const form = useForm<Consulta>({
    resolver: zodResolver(ConsultaSchema),
    defaultValues: valoresIniciales({ cita, consulta, seguimientos, odontologia }),
  });
  const odontogramaDetalle = useWatch({ control: form.control, name: "odontogramaDetalle" }) ?? [];
  const diagnostico = useWatch({ control: form.control, name: "diagnostico" }) ?? "";
  const diagnosticos = useWatch({ control: form.control, name: "diagnosticos" }) ?? [];
  const control = useWatch({ control: form.control, name: "control" }) ?? null;
  const fechaConsulta = useWatch({ control: form.control, name: "fechaConsulta" });

  // Cerrar la pestaña no debe borrar una consulta a medio escribir.
  const { isDirty } = form.formState;
  const sinGuardar = (isDirty || pendientes.length > 0) && !busy;
  useEffect(() => {
    if (!sinGuardar) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [sinGuardar]);

  /** Sube uno por uno y devuelve los que fallaron, para que se puedan reintentar. */
  const subir = async (files: File[], ownerId: string) => {
    const fallidos: File[] = [];
    let motivo = "";
    for (const file of files) {
      try {
        const { nombre, key } = await subirArchivoConsulta(file);
        const result = await registrarArchivoConsulta({ ownerId, nombre, key, mimeType: file.type, size: file.size });
        if (!result.success) throw new Error(result.error);
        setArchivos((prev) => [result.archivo, ...prev]);
      } catch (error) {
        fallidos.push(file);
        motivo = error instanceof Error ? error.message : "";
      }
    }
    return { fallidos, motivo };
  };

  const elegirArchivos = async (elegidos: File[]) => {
    const files = elegidos.filter((file) => file.size <= MAXIMO_ARCHIVO);
    const pesado = elegidos.find((file) => file.size > MAXIMO_ARCHIVO);
    if (pesado) toast.error(`No se agregó ${pesado.name}`, { description: ARCHIVO_MUY_GRANDE });
    if (!files.length) return;
    if (!consultaId) {
      setPendientes((prev) => [...prev, ...files]);
      return;
    }
    setSubiendo(true);
    setPendientes((prev) => [...prev, ...files]);
    const { fallidos, motivo } = await subir(files, consultaId);
    setPendientes((prev) => prev.filter((file) => !files.includes(file) || fallidos.includes(file)));
    setSubiendo(false);
    if (fallidos.length) toast.error("No se pudo subir el archivo", { description: motivo });
  };

  const eliminarArchivo = async (archivo: ArchivoConsulta) => {
    if (!window.confirm(`¿Eliminar "${archivo.nombre}"? No se puede recuperar.`)) return;
    const result = await eliminarArchivoConsulta(archivo.id);
    if (result.success) setArchivos((prev) => prev.filter((item) => item.id !== archivo.id));
    else toast.error(result.error);
  };

  const terminar = async (accion: "guardar" | "finalizar", data: Consulta) => {
    setBusy(accion);
    try {
      let guardadaId: string;
      let destino = "/citas";
      if (accion === "finalizar") {
        const result = await finalizarConsulta({ ...data, id: consultaId });
        if (!result.success) {
          toast.error("No se pudo finalizar la consulta", { description: result.error });
          return;
        }
        guardadaId = result.data.consultaId;
        // El cobro se abre en la orden recién creada, listo para registrar el pago.
        if (puedeCobrar) destino = `/pagos?orden=${result.data.ordenId}`;
      } else {
        const result = await upsertConsulta({ ...data, id: consultaId });
        if (!result.success) {
          toast.error("No se pudo guardar la consulta", { description: result.error });
          return;
        }
        guardadaId = result.data.id ?? data.id ?? "";
      }

      toast.success(accion === "finalizar" ? "Consulta finalizada y orden de cobro creada" : "Consulta guardada");
      setConsultaId(guardadaId);
      form.reset({ ...data, id: guardadaId });

      if (pendientes.length) {
        const { fallidos, motivo } = await subir(pendientes, guardadaId);
        setPendientes(fallidos);
        if (fallidos.length) {
          // La consulta ya quedó guardada. Se permanece aquí para no perder los archivos elegidos.
          toast.error(`La consulta se guardó, pero ${fallidos.length === 1 ? "un archivo no se subió" : `${fallidos.length} archivos no se subieron`}`, {
            description: `${motivo} Guarda otra vez para reintentar.`.trim(),
            duration: 12000,
          });
          router.refresh();
          return;
        }
      }

      router.push(destino);
      router.refresh();
    } catch {
      toast.error("Ocurrió un error inesperado", { description: "Revisa tu conexión e intenta de nuevo." });
    } finally {
      setBusy(null);
    }
  };

  const enviar = (accion: "guardar" | "finalizar") =>
    form.handleSubmit(
      (data) => terminar(accion, data),
      (errors) => toast.error("Falta corregir un dato", { description: primerError(errors) }),
    )();

  // El nombre también se escribe en el diagnóstico: es lo que sale en las listas, las órdenes y el Excel.
  const agregarDiagnostico = (nuevo: Diagnostico) => {
    form.setValue("diagnosticos", [...diagnosticos, nuevo], { shouldDirty: true });
    const junto = [diagnostico.trim(), nuevo.nombre].filter(Boolean).join(", ");
    if (!simple(diagnostico).includes(simple(nuevo.nombre)) && junto.length <= DIAGNOSTICO_MAX) form.setValue("diagnostico", junto, { shouldDirty: true });
  };
  const quitarDiagnostico = (quitado: Diagnostico) => {
    form.setValue("diagnosticos", diagnosticos.filter((fila) => fila.codigo !== quitado.codigo), { shouldDirty: true });
    // Solo se borra del texto si sigue tal como se agregó.
    const partes = diagnostico.split(", ");
    if (partes.includes(quitado.nombre)) form.setValue("diagnostico", partes.filter((parte) => parte !== quitado.nombre).join(", "), { shouldDirty: true });
  };

  const { paciente, medico, consultorio } = cita;
  const fechaCita = new Date(cita.fechaHora);
  const datosPaciente = [edad, paciente?.genero, paciente?.identidad, paciente?.telefono].filter(Boolean).join(" · ");
  const lugar = [medico?.empleado ? `${medico.empleado.nombre} ${medico.empleado.apellido}` : null, consultorio?.nombre].filter(Boolean).join(", ");
  const ocupado = busy !== null || subiendo;

  return (
    <div>
      <header className="mb-4 flex flex-wrap items-start gap-x-4 gap-y-2">
        <Button type="button" variant="outline" size="icon" className="mt-0.5 size-10 shrink-0" aria-label="Volver" onClick={() => router.back()}>
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1 basis-60">
          <div className="flex flex-wrap items-baseline gap-x-4">
            <h1 data-no-auto-translate="true" className="font-[family-name:var(--font-landing)] text-2xl font-semibold leading-tight tracking-tight">
              {paciente ? `${paciente.nombre} ${paciente.apellido}` : "Consulta"}
            </h1>
            {paciente ? (
              <Link
                href={`/pacientes/${paciente.id}/perfil`}
                target="_blank"
                className="rounded text-sm font-medium text-cyan-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 dark:text-cyan-300"
              >
                Ver expediente
              </Link>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">{datosPaciente}</p>
          {cita.motivo ? (
            <p className="text-sm">
              <span className="text-muted-foreground">Viene por:</span> {cita.motivo}
            </p>
          ) : null}
        </div>
        <div className="text-sm sm:text-right">
          <p className="font-semibold">
            {isToday(fechaCita) ? "Hoy" : format(fechaCita, "d 'de' MMMM yyyy", { locale: es })}, {format(fechaCita, "h:mm aaaa", { locale: es })}
          </p>
          <p className="text-muted-foreground">{lugar}</p>
          {cita.estado !== "programada" ? <p className="capitalize text-muted-foreground">{cita.estado}</p> : null}
        </div>
      </header>

      <form
        onSubmit={(event) => event.preventDefault()}
        className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]"
      >
        <div className="flex min-w-0 flex-col gap-4">
          {odontologia ? (
            <Controller
              name="piezasTratadas"
              control={form.control}
              render={({ field }) => (
                <OdontogramaSelector
                  value={field.value ?? []}
                  onChange={field.onChange}
                  detailValue={odontogramaDetalle}
                  onDetailChange={(next) => form.setValue("odontogramaDetalle", next, { shouldDirty: true, shouldValidate: true })}
                />
              )}
            />
          ) : null}

          {verMotivo ? (
            <section className="rounded-xl border bg-background p-4">
              <Label htmlFor={`${id}-motivo`} className="text-base font-semibold">Motivo de la visita</Label>
              <Input id={`${id}-motivo`} maxLength={255} autoComplete="off" placeholder="Dolor de cabeza desde hace una semana" className="mt-2 h-10" {...form.register("motivoConsulta")} />
              <Label htmlFor={`${id}-enfermedad`} className="mt-4 block">Enfermedad actual</Label>
              <Textarea id={`${id}-enfermedad`} placeholder="Cómo empezó, qué ha sentido y qué ha tomado" className="mt-2 min-h-24 resize-y" {...form.register("enfermedadActual")} />
            </section>
          ) : null}

          {verSignos ? <SignosVitales form={form} anteriores={signosAnteriores} esBebe={esBebe} /> : null}

          <section className="rounded-xl border bg-background p-4">
            {verExamen ? (
              <div className="mb-4">
                <Label htmlFor={`${id}-examen`} className="text-base font-semibold">
                  Examen físico
                </Label>
                <Textarea id={`${id}-examen`} placeholder="Lo que viste al examinar" className="mt-2 min-h-24 resize-y" {...form.register("examenFisico")} />
              </div>
            ) : null}
            <div className="flex items-baseline justify-between gap-3">
              <Label htmlFor={`${id}-diagnostico`} className="text-base font-semibold">
                Diagnóstico
              </Label>
              {diagnostico.length > DIAGNOSTICO_MAX - 55 ? (
                <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
                  {diagnostico.length} de {DIAGNOSTICO_MAX}
                </span>
              ) : null}
            </div>
            <Textarea
              id={`${id}-diagnostico`}
              maxLength={DIAGNOSTICO_MAX}
              placeholder="Qué encontraste hoy"
              className="mt-2 min-h-24 resize-y"
              {...form.register("diagnostico")}
            />
            {verCodigos ? <DiagnosticosCie elegidos={diagnosticos} onAgregar={agregarDiagnostico} onQuitar={quitarDiagnostico} /> : null}

            {verObservaciones || verNotas ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]">
                {verObservaciones ? (
                  <div>
                    <Label htmlFor={`${id}-observaciones`}>Observaciones clínicas</Label>
                    <Textarea id={`${id}-observaciones`} className="mt-2 min-h-24 resize-y" {...form.register("observacionesClinicas")} />
                  </div>
                ) : null}
                {verNotas ? (
                  <div>
                    <Label htmlFor={`${id}-notas`}>{odontologia ? "Notas adicionales" : "Tratamiento y notas"}</Label>
                    <Textarea
                      id={`${id}-notas`}
                      placeholder="Recomendaciones, tratamiento, próxima visita"
                      className="mt-2 min-h-24 resize-y"
                      {...form.register("notas")}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="mt-3 flex flex-wrap gap-2">
              {verSignos ? null : (
                <Button type="button" variant="outline" onClick={() => setVerSignos(true)}>
                  <Plus /> Signos vitales
                </Button>
              )}
              {verObservaciones ? null : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setVerObservaciones(true);
                    setTimeout(() => form.setFocus("observacionesClinicas"));
                  }}
                >
                  <Plus /> Observaciones clínicas
                </Button>
              )}
              {verNotas ? null : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setVerNotas(true);
                    setTimeout(() => form.setFocus("notas"));
                  }}
                >
                  <Plus /> Notas adicionales
                </Button>
              )}
              <Button type="button" variant="outline" disabled={ocupado} onClick={() => fileRef.current?.click()}>
                <Paperclip /> {odontologia ? "Adjuntar radiografía o archivo" : "Adjuntar examen o archivo"}
              </Button>
              <input
                ref={fileRef}
                type="file"
                multiple
                hidden
                accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = "";
                  void elegirArchivos(files);
                }}
              />
            </div>

            <AdjuntosConsulta
              archivos={archivos}
              pendientes={pendientes}
              busy={ocupado}
              onRemovePendiente={(file) => setPendientes((prev) => prev.filter((item) => item !== file))}
              onDelete={eliminarArchivo}
            />
          </section>

          <RecetasConsulta
            {...recetas}
            citaId={cita.id}
            medico={medico?.empleado ? `${medico.empleado.nombre} ${medico.empleado.apellido}` : ""}
            puedeCrear={puedeRecetar && cita.estado !== "cancelada"}
            puedeAnular={puedeRecetar}
          />

          <ExamenesConsulta
            {...examenes}
            citaId={cita.id}
            medico={medico?.empleado ? `${medico.empleado.nombre} ${medico.empleado.apellido}` : ""}
            diagnostico={diagnostico}
            paciente={recetas.paciente}
            clinica={recetas.clinica}
            puedeCrear={puedeRecetar && cita.estado !== "cancelada"}
            puedeAnular={puedeRecetar}
          />

          <ReferenciasConsulta
            referencias={referencias}
            citaId={cita.id}
            medico={medico?.empleado ? `${medico.empleado.nombre} ${medico.empleado.apellido}` : ""}
            paciente={recetas.paciente}
            clinica={recetas.clinica}
            puedeCrear={puedeRecetar && cita.estado !== "cancelada"}
            puedeAnular={puedeRecetar}
            borrador={() => ({ motivo: diagnostico.trim(), resumen: resumirCaso(form.getValues(), recetas.alergias?.texto ?? null) })}
          />

          <ProximoControl visita={visita} control={control} onCambio={(nuevo) => form.setValue("control", nuevo, { shouldDirty: true })} />
        </div>

        <CuentaConsulta
          form={form}
          consulta={consulta}
          servicios={servicios}
          productos={productos}
          seguimientos={seguimientos}
          financiamientos={financiamientos}
          promociones={promociones}
          orden={orden}
          puedeCobrar={puedeCobrar}
          busy={busy}
          onGuardar={() => enviar("guardar")}
          onFinalizar={() => enviar("finalizar")}
          fecha={
            verFecha ? (
              <div className="mt-3 flex items-center justify-center gap-2">
                <Label htmlFor={`${id}-fecha`} className="font-normal text-muted-foreground">
                  Fecha
                </Label>
                <Input
                  id={`${id}-fecha`}
                  type="date"
                  className="w-40"
                  value={fechaConsulta ? format(fechaConsulta, "yyyy-MM-dd") : ""}
                  onChange={(event) =>
                    form.setValue("fechaConsulta", event.target.value ? new Date(`${event.target.value}T00:00:00`) : null, { shouldDirty: true })
                  }
                />
              </div>
            ) : (
              <p className="mt-2 text-center text-[13px] text-muted-foreground">
                Fecha: {fechaConsulta ? format(fechaConsulta, "d MMM yyyy", { locale: es }) : "sin fecha"}.{" "}
                <button
                  type="button"
                  onClick={() => setVerFecha(true)}
                  className="rounded py-1 underline underline-offset-2 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600"
                >
                  Cambiar
                </button>
              </p>
            )
          }
        />
      </form>
    </div>
  );
}
