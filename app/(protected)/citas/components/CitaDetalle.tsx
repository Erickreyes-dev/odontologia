"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Mail, MessageCircle, Pencil, Stethoscope, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useWhatsappWeb } from "@/components/whatsapp-web";
import { conMayuscula, hora12, textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import { cambiarEstadoCita, deleteCita, sendCitaEmail, sendCitaWhatsapp } from "../actions";
import type { CitaAgenda } from "../agenda-tipos";
import { ESTADOS_CITA } from "../schema";

const ENLACE = "h-11 w-full justify-start gap-3 px-3 text-[15px] font-normal [&_svg]:text-muted-foreground";

/** Todo lo que se puede hacer con una cita, a la vista y en un solo lugar. */
export function CitaDetalle({
  cita,
  puedeEditar,
  onClose,
  onEditar,
}: {
  cita: CitaAgenda | null;
  puedeEditar: boolean;
  onClose: () => void;
  onEditar: (cita: CitaAgenda) => void;
}) {
  // Se conserva la última cita para que el panel no se vacíe mientras se cierra.
  const [visible, setVisible] = useState(cita);
  if (cita && cita !== visible) setVisible(cita);

  return (
    <Sheet open={cita !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-5 sm:max-w-md">
        {visible ? <Contenido key={visible.id} cita={visible} puedeEditar={puedeEditar} onClose={onClose} onEditar={onEditar} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function Contenido({ cita, puedeEditar, onClose, onEditar }: { cita: CitaAgenda; puedeEditar: boolean; onClose: () => void; onEditar: (cita: CitaAgenda) => void }) {
  const router = useRouter();
  const { abrirWhatsapp, apiConectada } = useWhatsappWeb();
  const [estado, setEstado] = useState(cita.estado);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);

  const hacer = async (nombre: string, accion: () => Promise<{ success: true; warning?: string } | { success: false; error: string }>, exito: string) => {
    setOcupado(nombre);
    try {
      const resultado = await accion();
      if (!resultado.success) {
        toast.error(resultado.error);
        return false;
      }
      toast.success(resultado.warning || exito);
      return true;
    } catch {
      toast.error("No se pudo completar. Revisa tu conexión e intenta de nuevo.");
      return false;
    } finally {
      setOcupado(null);
    }
  };

  const cambiarEstado = async (nuevo: string) => {
    if (nuevo === estado) return;
    if (await hacer("estado", () => cambiarEstadoCita(cita.id, nuevo), `Cita marcada como ${nuevo}`)) {
      setEstado(nuevo);
      router.refresh();
    }
  };

  const eliminar = async () => {
    if (await hacer("eliminar", () => deleteCita(cita.id), "Cita eliminada")) {
      setConfirmar(false);
      onClose();
      router.refresh();
    }
  };

  const whatsapp = (tipo: "recordatorio_cita" | "cita") => {
    onClose();
    abrirWhatsapp(tipo, cita.id);
  };

  return (
    <>
      <SheetHeader className="space-y-1 pr-8 text-left">
        <SheetTitle data-no-auto-translate="true" className="font-[family-name:var(--font-landing)] text-xl font-semibold leading-tight">
          {cita.paciente}
        </SheetTitle>
        <SheetDescription className="text-[15px] text-foreground">
          {conMayuscula(textoDia(cita.dia, "EEEE d 'de' MMMM"))}, {hora12(cita.hora)}
        </SheetDescription>
      </SheetHeader>

      <dl className="mt-4 space-y-2 text-sm [&_dt]:text-muted-foreground [&>div]:grid [&>div]:grid-cols-[6.5rem_1fr] [&>div]:gap-3">
        <div><dt>Motivo</dt><dd>{cita.motivo || "Sin motivo"}</dd></div>
        <div><dt>Atiende</dt><dd data-no-auto-translate="true">{cita.medico}</dd></div>
        <div><dt>Consultorio</dt><dd>{cita.consultorio}</dd></div>
        {cita.recordatorio ? <div><dt>Recordatorio</dt><dd>Enviado por correo el {textoDia(cita.recordatorio, "d 'de' MMMM")}</dd></div> : null}
        {cita.telefono ? <div><dt>Teléfono</dt><dd><a className="hover:underline" href={`tel:${cita.telefono.replace(/[^\d+]/g, "")}`}>{cita.telefono}</a></dd></div> : null}
        {cita.observacion ? <div><dt>Observaciones</dt><dd className="whitespace-pre-line">{cita.observacion}</dd></div> : null}
      </dl>

      {estado !== "cancelada" ? (
        <Button asChild variant="brand" className="mt-5 h-12 w-full text-[15px] font-semibold">
          <Link href={`/citas/${cita.id}/consulta`} prefetch={false}>
            <Stethoscope aria-hidden />
            {estado === "atendida" ? "Ver consulta" : "Iniciar consulta"}
          </Link>
        </Button>
      ) : null}

      {puedeEditar ? (
        <fieldset className="mt-5">
          <legend className="mb-2 text-sm font-semibold">Estado</legend>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            {ESTADOS_CITA.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={estado === value}
                disabled={ocupado !== null}
                onClick={() => cambiarEstado(value)}
                className={cn(
                  "h-9 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
                  estado === value && "bg-white text-foreground shadow-sm dark:bg-slate-700",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      <div className="-mx-1 mt-4 border-t pt-3">
        {puedeEditar ? (
          <Button variant="ghost" className={ENLACE} onClick={() => onEditar({ ...cita, estado })}>
            <Pencil aria-hidden />
            Cambiar hora o datos
          </Button>
        ) : null}
        {estado === "programada" ? (
          <Button variant="ghost" className={ENLACE} onClick={() => whatsapp("recordatorio_cita")}>
            <CalendarClock aria-hidden />
            Recordarle por WhatsApp
          </Button>
        ) : null}
        <Button variant="ghost" className={ENLACE} onClick={() => whatsapp("cita")}>
          <MessageCircle aria-hidden />
          Enviar datos por WhatsApp
        </Button>
        {apiConectada ? (
          <Button variant="ghost" className={ENLACE} disabled={ocupado !== null} onClick={() => hacer("api", () => sendCitaWhatsapp(cita.id), "Cita enviada por WhatsApp")}>
            <MessageCircle aria-hidden />
            Enviar por WhatsApp automático
          </Button>
        ) : null}
        <Button variant="ghost" className={ENLACE} disabled={ocupado !== null} onClick={() => hacer("correo", () => sendCitaEmail(cita.id), "Cita enviada por correo")}>
          <Mail aria-hidden />
          {ocupado === "correo" ? "Enviando correo…" : "Enviar por correo"}
        </Button>
        <Button asChild variant="ghost" className={ENLACE}>
          <Link href={`/pacientes/${cita.pacienteId}/perfil`} prefetch={false}>
            <UserRound aria-hidden />
            Ver ficha del paciente
          </Link>
        </Button>
        {puedeEditar ? (
          <Button variant="ghost" className={cn(ENLACE, "text-red-700 hover:text-red-700 dark:text-red-400 dark:hover:text-red-400 [&_svg]:text-current")} onClick={() => setConfirmar(true)}>
            <Trash2 aria-hidden />
            Eliminar cita
          </Button>
        ) : null}
      </div>

      <AlertDialog open={confirmar} onOpenChange={setConfirmar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar la cita de {cita.paciente}?</AlertDialogTitle>
            <AlertDialogDescription>Se borra para siempre. Si el paciente no va a venir, puedes marcarla como cancelada y conservar el registro.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={ocupado !== null}>No eliminar</AlertDialogCancel>
            <AlertDialogAction
              disabled={ocupado !== null}
              onClick={(event) => {
                event.preventDefault();
                void eliminar();
              }}
              className="bg-red-700 text-white hover:bg-red-800"
            >
              {ocupado === "eliminar" ? "Eliminando…" : "Eliminar cita"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
