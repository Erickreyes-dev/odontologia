"use client";

import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { ElegirPaciente } from "@/components/elegir-paciente";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { hora12, instante, textoDia } from "@/lib/fecha-clinica";
import { cn, hayListaAbierta } from "@/lib/utils";
import { updateCita } from "../actions";
import { agendarCita, getDatosFormulario } from "../agenda-actions";
import type { CitaAgenda, DatosFormulario, InicioFormulario, PermisosAgenda, Solicitud } from "../agenda-tipos";

type Props = {
  /** null: cerrado. */
  inicio: InicioFormulario | null;
  hoy: string;
  zona: string;
  /** Citas a la vista: de ahí sale el consultorio que esa persona ya está usando. */
  citas: CitaAgenda[];
  permisos: PermisosAgenda;
  onClose: () => void;
  onGuardada: (dia: string) => void;
};

export function CitaFormulario({ inicio, ...props }: Props) {
  const [datos, setDatos] = useState<DatosFormulario | null>(null);
  const [error, setError] = useState(false);
  const [visible, setVisible] = useState(inicio);
  if (inicio && inicio !== visible) setVisible(inicio);
  const abierto = inicio !== null;

  useEffect(() => {
    if (!abierto) return;
    // Se piden cada vez que se abre: pudo registrarse un paciente en otra pantalla.
    let vigente = true;
    setError(false);
    getDatosFormulario().then(
      (nuevos) => vigente && setDatos(nuevos),
      () => vigente && setError(true),
    );
    return () => {
      vigente = false;
    };
  }, [abierto]);

  const titulo = visible?.cita ? "Cambiar cita" : visible?.solicitud ? `Agendar a ${visible.solicitud.nombre}` : "Nueva cita";
  const descripcion = visible?.cita
    ? visible.cita.paciente
    : visible?.solicitud
      ? `Pidió el ${textoDia(visible.solicitud.dia, "EEEE d 'de' MMMM")} desde tu página.`
      : "Elige al paciente, quién lo atiende y la hora.";

  return (
    <Sheet open={abierto} onOpenChange={(open) => !open && !hayListaAbierta() && props.onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-5 sm:max-w-md">
        <SheetHeader className="space-y-1 pr-8 text-left">
          <SheetTitle className="font-[family-name:var(--font-landing)] text-xl font-semibold leading-tight">{titulo}</SheetTitle>
          <SheetDescription>{descripcion}</SheetDescription>
        </SheetHeader>
        {error ? (
          <p role="alert" className="mt-6 text-sm text-red-700 dark:text-red-400">No se pudieron cargar los datos. Cierra este panel e intenta de nuevo.</p>
        ) : !datos || !visible ? (
          <div className="mt-6 space-y-5" aria-label="Cargando">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
          </div>
        ) : (
          <Campos key={claveDe(visible)} inicio={visible} datos={datos} {...props} />
        )}
      </SheetContent>
    </Sheet>
  );
}

const claveDe = (inicio: InicioFormulario) =>
  [inicio.cita?.id, inicio.solicitud?.id, inicio.pacienteId, inicio.medicoId, inicio.dia, inicio.hora].join("|");

const digitos = (texto: string | null) => (texto ?? "").replace(/\D/g, "").slice(-8);
const palabras = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).filter(Boolean);

/**
 * Busca si quien pidió la cita ya es paciente. Una familia suele compartir teléfono y correo, así que además debe
 * coincidir el primer nombre: es peor agendar a otra persona que tener que buscarla a mano.
 */
function buscarRegistrado(solicitud: Solicitud, pacientes: DatosFormulario["pacientes"]) {
  const pedidas = palabras(solicitud.nombre);
  const telefono = digitos(solicitud.telefono);
  const parecido = (paciente: DatosFormulario["pacientes"][number]) => palabras(paciente.nombre).filter((palabra) => pedidas.includes(palabra)).length;
  return pacientes
    .filter(
      (paciente) =>
        palabras(paciente.nombre)[0] === pedidas[0] &&
        ((telefono.length === 8 && digitos(paciente.telefono) === telefono) || paciente.correo?.toLowerCase() === solicitud.correo.toLowerCase()),
    )
    .sort((a, b) => parecido(b) - parecido(a))[0];
}

function partirNombre(completo: string) {
  const partes = completo.trim().split(/\s+/);
  // Con cuatro palabras lo usual es dos nombres y dos apellidos. La persona puede corregirlo.
  const corte = partes.length >= 4 ? 2 : 1;
  return { nombre: partes.slice(0, corte).join(" "), apellido: partes.slice(corte).join(" ") };
}

function Campos({ inicio, datos, hoy, zona, citas, permisos, onGuardada }: Omit<Props, "inicio" | "onClose"> & { inicio: InicioFormulario; datos: DatosFormulario }) {
  const { cita, solicitud } = inicio;
  const { pacientes, medicos, consultorios } = datos;
  const [registrado] = useState(() => (solicitud ? buscarRegistrado(solicitud, pacientes) : undefined));
  const [esNuevo, setEsNuevo] = useState(Boolean(solicitud) && !registrado && permisos.crearPacientes);
  const [pacienteId, setPacienteId] = useState(cita?.pacienteId ?? registrado?.id ?? inicio.pacienteId ?? "");
  const [nuevo, setNuevo] = useState(() => ({
    ...(solicitud ? partirNombre(solicitud.nombre) : { nombre: "", apellido: "" }),
    identidad: "",
    telefono: solicitud?.telefono.slice(0, 20) ?? "",
    correo: solicitud?.correo ?? "",
  }));

  const consultorioDe = (medico: string) =>
    consultorios.length === 1 ? consultorios[0].id : (citas.find((otra) => otra.medicoId === medico && consultorios.some((c) => c.id === otra.consultorioId))?.consultorioId ?? "");
  const [medicoId, setMedicoId] = useState(cita?.medicoId ?? inicio.medicoId ?? (medicos.length === 1 ? medicos[0].id : ""));
  const [consultorioId, setConsultorioId] = useState(cita?.consultorioId ?? consultorioDe(medicoId));
  const [dia, setDia] = useState(cita?.dia ?? inicio.dia ?? (solicitud && solicitud.dia >= hoy ? solicitud.dia : ""));
  const [hora, setHora] = useState(cita?.hora ?? inicio.hora ?? "");
  const [motivo, setMotivo] = useState((cita?.motivo ?? inicio.motivo ?? solicitud?.motivo ?? "").slice(0, 255));
  const [observacion, setObservacion] = useState(cita?.observacion ?? "");
  const [conObservacion, setConObservacion] = useState(Boolean(cita?.observacion));
  const [enviarCorreo, setEnviarCorreo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paciente = pacientes.find((otro) => otro.id === pacienteId);
  const correo = esNuevo ? nuevo.correo.trim() : paciente?.correo;
  // Quien ya no está activo sigue apareciendo al editar una cita que ya tenía.
  const doctores = cita && !medicos.some((medico) => medico.id === cita.medicoId) ? [...medicos, { id: cita.medicoId, nombre: cita.medico }] : medicos;
  const salas = cita && !consultorios.some((sala) => sala.id === cita.consultorioId) ? [...consultorios, { id: cita.consultorioId, nombre: cita.consultorio }] : consultorios;

  const falta = () => {
    if (esNuevo ? !nuevo.nombre.trim() || !nuevo.apellido.trim() : !pacienteId) return esNuevo ? "Escribe el nombre y el apellido del paciente." : "Elige al paciente.";
    if (esNuevo && !nuevo.identidad.trim()) return "Escribe la identidad del paciente.";
    if (!medicoId) return "Elige quién atiende.";
    if (!consultorioId) return "Elige el consultorio.";
    if (!dia || !hora) return "Elige la fecha y la hora.";
    return null;
  };

  const guardar = async (event: FormEvent) => {
    event.preventDefault();
    const pendiente = falta();
    setError(pendiente);
    if (pendiente) return;

    setGuardando(true);
    try {
      if (cita) {
        const resultado = await updateCita(cita.id, {
          pacienteId,
          medicoId,
          consultorioId,
          fechaHora: instante(dia, hora, zona),
          motivo: motivo.trim() || null,
          observacion: observacion.trim() || null,
        });
        if (!resultado.success) return setError(resultado.error);
        toast.success("Cita actualizada");
      } else {
        const resultado = await agendarCita({
          paciente: esNuevo ? { tipo: "nuevo", ...nuevo } : { tipo: "registrado", id: pacienteId },
          medicoId,
          consultorioId,
          dia,
          hora,
          motivo,
          observacion,
          solicitudId: solicitud?.id,
          seguimientoId: inicio.seguimientoId,
          enviarCorreo: enviarCorreo && Boolean(correo),
        });
        if (!resultado.success) return setError(resultado.error);
        toast.success(`Cita agendada: ${textoDia(dia, "EEEE d 'de' MMMM")}, ${hora12(hora)}`);
        if (resultado.aviso) toast.warning(resultado.aviso, { duration: 10000 });
      }
      onGuardada(dia);
    } catch {
      setError("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  const campoNuevo = (campo: keyof typeof nuevo) => ({
    value: nuevo[campo],
    onChange: (event: { target: { value: string } }) => setNuevo((antes) => ({ ...antes, [campo]: event.target.value })),
    className: "h-11",
  });

  return (
    <form onSubmit={guardar} noValidate className="mt-5 flex flex-1 flex-col gap-4">
      <fieldset className="space-y-2">
        <legend className="sr-only">Paciente</legend>
        {!cita && permisos.crearPacientes ? (
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            {[false, true].map((valor) => (
              <button
                key={String(valor)}
                type="button"
                aria-pressed={esNuevo === valor}
                onClick={() => setEsNuevo(valor)}
                className={cn(
                  "h-9 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
                  esNuevo === valor && "bg-white text-foreground shadow-sm dark:bg-slate-700",
                )}
              >
                {valor ? "Paciente nuevo" : "Ya registrado"}
              </button>
            ))}
          </div>
        ) : null}

        {esNuevo ? (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <Campo etiqueta="Nombre">{(id) => <Input id={id} autoComplete="off" maxLength={100} {...campoNuevo("nombre")} />}</Campo>
            <Campo etiqueta="Apellido">{(id) => <Input id={id} autoComplete="off" maxLength={100} {...campoNuevo("apellido")} />}</Campo>
            <Campo etiqueta="Identidad" className="col-span-2">{(id) => <Input id={id} autoComplete="off" maxLength={50} {...campoNuevo("identidad")} />}</Campo>
            <Campo etiqueta="Teléfono">{(id) => <Input id={id} type="tel" autoComplete="off" maxLength={20} {...campoNuevo("telefono")} />}</Campo>
            <Campo etiqueta="Correo">{(id) => <Input id={id} type="email" autoComplete="off" maxLength={150} {...campoNuevo("correo")} />}</Campo>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label>Paciente</Label>
            <ElegirPaciente pacientes={pacientes} valor={pacienteId} respaldo={cita?.paciente} onChange={setPacienteId} />
            {registrado && registrado.id === pacienteId ? (
              <p className="text-sm text-muted-foreground">Ya es paciente: coinciden el nombre y su teléfono o correo.</p>
            ) : null}
          </div>
        )}
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Fecha">{(id) => <Input id={id} type="date" value={dia} onChange={(event) => setDia(event.target.value)} className="h-11" />}</Campo>
        <Campo etiqueta="Hora">{(id) => <Input id={id} type="time" step={300} value={hora} onChange={(event) => setHora(event.target.value)} className="h-11" />}</Campo>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
        <Campo etiqueta="Atiende">
          {(id) => (
            <Opciones
              id={id}
              valor={medicoId}
              opciones={doctores}
              onChange={(valor) => {
                setMedicoId(valor);
                if (!consultorioId) setConsultorioId(consultorioDe(valor));
              }}
            />
          )}
        </Campo>
        <Campo etiqueta="Consultorio">{(id) => <Opciones id={id} valor={consultorioId} opciones={salas} onChange={setConsultorioId} />}</Campo>
      </div>

      <Campo etiqueta="Motivo">
        {(id) => <Input id={id} value={motivo} maxLength={255} placeholder="Limpieza, dolor, control…" onChange={(event) => setMotivo(event.target.value)} className="h-11" />}
      </Campo>

      {conObservacion ? (
        <Campo etiqueta="Observaciones">
          {(id) => <Textarea id={id} rows={3} value={observacion} maxLength={255} onChange={(event) => setObservacion(event.target.value)} />}
        </Campo>
      ) : (
        <Button type="button" variant="ghost" className="-ml-2 h-9 self-start px-2 text-cyan-800 hover:text-cyan-900 dark:text-cyan-300" onClick={() => setConObservacion(true)}>
          <Plus aria-hidden />
          Agregar observaciones
        </Button>
      )}

      {!cita && correo ? (
        <div className="flex items-start gap-2.5">
          <Checkbox id="enviar-correo" checked={enviarCorreo} onCheckedChange={(valor) => setEnviarCorreo(valor === true)} className="mt-0.5" />
          <Label htmlFor="enviar-correo" className="font-normal leading-5">
            Enviarle la confirmación a <span data-no-auto-translate="true" className="break-all">{correo}</span>
          </Label>
        </div>
      ) : null}

      <div className="mt-auto space-y-3 pt-2">
        {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/50 dark:text-red-100">{error}</p> : null}
        <Button type="submit" variant="brand" disabled={guardando} className="h-12 w-full text-[15px] font-semibold">
          {guardando ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {guardando ? "Guardando…" : cita ? "Guardar cambios" : "Agendar cita"}
        </Button>
      </div>
    </form>
  );
}

function Campo({ etiqueta, className, children }: { etiqueta: string; className?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <Label htmlFor={id}>{etiqueta}</Label>
      {children(id)}
    </div>
  );
}

function Opciones({ id, valor, opciones, onChange }: { id: string; valor: string; opciones: { id: string; nombre: string }[]; onChange: (valor: string) => void }) {
  return (
    <NativeSelect id={id} value={valor} onChange={(event) => onChange(event.target.value)}>
      <option value="" disabled>Elegir</option>
      {opciones.map((opcion) => (
        <option key={opcion.id} value={opcion.id}>{opcion.nombre}</option>
      ))}
    </NativeSelect>
  );
}
