"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { createConstanciaMedica, updateConstanciaMedica } from "@/app/(protected)/pacientes/actions";
import type { ClinicaRecibo } from "@/app/(protected)/pagos/components/recibo";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { textoDia } from "@/lib/fecha-clinica";
import type { ConstanciaPerfil } from "../perfil-tipos";
import { Lista, Seccion } from "./Seccion";

type Datos = { medico: string; motivo: string; diasReposo: number; dia: string };

export function Constancias({ pacienteId, pacienteNombre, hoy, constancias, clinica, puedeCrear, puedeEditar }: { pacienteId: string; pacienteNombre: string; hoy: string; constancias: ConstanciaPerfil[]; clinica: ClinicaRecibo; puedeCrear: boolean; puedeEditar: boolean }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState<ConstanciaPerfil | "nueva" | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const editando = abierta === "nueva" ? null : abierta;

  const descargar = async (datos: Datos) => {
    try {
      const { generateConstanciaMedicaPDF } = await import("@/lib/pdf/constancia-medica-pdf");
      generateConstanciaMedicaPDF({
        clinicName: clinica.nombre,
        clinicTelefono: clinica.telefono,
        clinicCorreo: clinica.correo,
        pacienteNombre,
        medicoNombre: datos.medico,
        motivo: datos.motivo,
        diasReposo: datos.diasReposo,
        // Al mediodía, el PDF escribe el mismo día sin importar la zona horaria del equipo.
        fechaGeneracion: new Date(`${datos.dia}T12:00:00`),
      });
    } catch {
      toast.error("No se pudo crear el PDF. Descárgalo desde la lista.");
    }
  };

  const abrir = (cual: ConstanciaPerfil | "nueva") => {
    setError("");
    setAbierta(cual);
  };

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const campos = new FormData(evento.currentTarget);
    const motivo = String(campos.get("motivo") ?? "").trim();
    const diasReposo = Number(campos.get("dias"));
    if (!motivo) return setError("Escribe el motivo de la constancia.");
    if (!Number.isInteger(diasReposo) || diasReposo < 1 || diasReposo > 365) return setError("Los días de reposo van de 1 a 365.");
    setError("");
    setOcupado(true);
    try {
      const resultado = editando ? await updateConstanciaMedica({ constanciaId: editando.id, motivo, diasReposo }) : await createConstanciaMedica({ pacienteId, motivo, diasReposo });
      if (!resultado.success || !resultado.data) return setError(resultado.error ?? "No se pudo guardar la constancia.");
      await descargar({ medico: resultado.data.medicoNombre, motivo, diasReposo, dia: editando?.dia ?? hoy });
      toast.success(editando ? "Constancia actualizada" : "Constancia creada");
      setAbierta(null);
      router.refresh();
    } catch {
      setError("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Seccion titulo="Constancias médicas" accion={puedeCrear ? <Button type="button" variant="outline" onClick={() => abrir("nueva")}>Nueva constancia</Button> : null}>
      <Lista filas={constancias} vacio="No tiene constancias.">
        {(constancia) => (
          <>
            <div className="min-w-0 flex-1 basis-56">
              <h3 data-no-auto-translate="true" className="line-clamp-2 break-words text-[15px] font-medium">{constancia.motivo}</h3>
              <p className="text-sm text-muted-foreground">{textoDia(constancia.dia, "d MMM yyyy")}, {constancia.diasReposo} {constancia.diasReposo === 1 ? "día" : "días"} de reposo, {constancia.medico}</p>
            </div>
            <div className="flex gap-1">
              <Button type="button" variant="ghost" onClick={() => descargar(constancia)}>Descargar</Button>
              {puedeEditar ? <Button type="button" variant="ghost" onClick={() => abrir(constancia)}>Editar</Button> : null}
            </div>
          </>
        )}
      </Lista>
      <Dialog open={abierta !== null} onOpenChange={(open) => !open && !ocupado && setAbierta(null)}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
          <form key={editando?.id ?? "nueva"} onSubmit={guardar} noValidate className="space-y-4">
            <DialogHeader>
              <DialogTitle>{editando ? "Editar constancia" : "Nueva constancia médica"}</DialogTitle>
              <DialogDescription>Al guardar se descarga el PDF para imprimir y firmar.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="constancia-motivo">Motivo</Label>
              <Textarea id="constancia-motivo" name="motivo" rows={4} defaultValue={editando?.motivo} disabled={ocupado} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="constancia-dias">Días de reposo</Label>
              <Input id="constancia-dias" name="dias" type="number" inputMode="numeric" min={1} max={365} className="h-11 w-28" defaultValue={editando?.diasReposo ?? 1} disabled={ocupado} />
            </div>
            {error ? <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
            <Button type="submit" variant="brand" className="h-11 w-full" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar y descargar"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </Seccion>
  );
}
