"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { createConstanciaMedica, updateConstanciaMedica } from "@/app/(protected)/pacientes/actions";
import type { PacienteReceta } from "@/components/recetas";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { constanciaSchema, TIPOS_CONSTANCIA, type ConstanciaGuardada, type TipoConstancia } from "@/lib/constancias";
import { edadTexto, hora12, textoDia } from "@/lib/fecha-clinica";
import type { Membrete } from "@/lib/recetas-datos";
import { Lista, Seccion } from "./Seccion";

type Props = { pacienteId: string; paciente: PacienteReceta; hoy: string; constancias: ConstanciaGuardada[]; clinica: Membrete; puedeCrear: boolean; puedeEditar: boolean };

const detalle = ({ tipo, diasReposo, diaVisita, horaEntrada, horaSalida }: ConstanciaGuardada) =>
  tipo === "reposo"
    ? `${diasReposo} ${diasReposo === 1 ? "día" : "días"} de reposo`
    : tipo === "asistencia" && diaVisita
      ? `vino el ${textoDia(diaVisita, "d MMM yyyy")}${horaEntrada && horaSalida ? `, de ${hora12(horaEntrada)} a ${hora12(horaSalida)}` : ""}`
      : null;

export function Constancias({ pacienteId, paciente, hoy, constancias, clinica, puedeCrear, puedeEditar }: Props) {
  const router = useRouter();
  const [abierta, setAbierta] = useState<ConstanciaGuardada | "nueva" | null>(null);
  const [tipo, setTipo] = useState<TipoConstancia>("reposo");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const editando = abierta === "nueva" ? null : abierta;

  const descargar = async (constancia: ConstanciaGuardada) => {
    try {
      const { descargarConstanciaPDF } = await import("@/lib/pdf/constancia-medica-pdf");
      await descargarConstanciaPDF(constancia, { nombre: paciente.nombre, identidad: paciente.identidad, edad: paciente.nacimiento ? edadTexto(paciente.nacimiento, constancia.dia) : null }, clinica);
    } catch {
      toast.error("No se pudo crear el PDF. Descárgalo desde la lista.");
    }
  };

  const abrir = (cual: ConstanciaGuardada | "nueva") => {
    setError("");
    setTipo(cual === "nueva" ? "reposo" : cual.tipo);
    setAbierta(cual);
  };

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const campos = new FormData(evento.currentTarget);
    const texto = (campo: string) => String(campos.get(campo) ?? "");
    const revisada = constanciaSchema.safeParse({
      tipo,
      motivo: texto("motivo"),
      diasReposo: texto("dias") ? Number(texto("dias")) : undefined,
      dia: texto("dia"),
      horaEntrada: texto("entrada"),
      horaSalida: texto("salida"),
    });
    if (!revisada.success) return setError(revisada.error.issues[0].message);
    setError("");
    setOcupado(true);
    try {
      const resultado = editando ? await updateConstanciaMedica(editando.id, revisada.data) : await createConstanciaMedica(pacienteId, revisada.data);
      if (!resultado.success) return setError(resultado.error);
      await descargar(resultado.constancia);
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
              <h3 className="text-[15px] font-medium">{TIPOS_CONSTANCIA[constancia.tipo]}</h3>
              {constancia.motivo ? <p data-no-auto-translate="true" className="line-clamp-2 break-words text-sm">{constancia.motivo}</p> : null}
              <p className="text-sm text-muted-foreground">{[textoDia(constancia.dia, "d MMM yyyy"), detalle(constancia), constancia.medico].filter(Boolean).join(", ")}</p>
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
              <Label htmlFor="constancia-tipo">Tipo</Label>
              <NativeSelect id="constancia-tipo" value={tipo} disabled={ocupado} onChange={(evento) => { setTipo(evento.target.value as TipoConstancia); setError(""); }}>
                {Object.entries(TIPOS_CONSTANCIA).map(([clave, nombre]) => <option key={clave} value={clave}>{nombre}</option>)}
              </NativeSelect>
            </div>
            {tipo === "reposo" ? (
              <div className="space-y-1.5">
                <Label htmlFor="constancia-dias">Días de reposo</Label>
                <Input id="constancia-dias" name="dias" type="number" inputMode="numeric" min={1} max={365} className="h-11 w-28" defaultValue={editando?.diasReposo || 1} disabled={ocupado} />
              </div>
            ) : null}
            {tipo === "asistencia" ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="constancia-dia">Día que vino</Label>
                  <Input id="constancia-dia" name="dia" type="date" max={hoy} className="h-11" defaultValue={editando?.diaVisita ?? hoy} disabled={ocupado} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="constancia-entrada">Entrada</Label>
                  <Input id="constancia-entrada" name="entrada" type="time" className="h-11" defaultValue={editando?.horaEntrada ?? ""} disabled={ocupado} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="constancia-salida">Salida</Label>
                  <Input id="constancia-salida" name="salida" type="time" className="h-11" defaultValue={editando?.horaSalida ?? ""} disabled={ocupado} />
                </div>
              </div>
            ) : null}
            {tipo === "salud" ? <p className="text-sm text-muted-foreground">{editando ? `Dice que fue examinado el ${textoDia(editando.dia, "d MMM yyyy")} y que se encuentra` : "Dice que fue examinado hoy y que se encuentra"} en aparente buen estado de salud.</p> : null}
            <div className="space-y-1.5">
              <Label htmlFor="constancia-motivo">{tipo === "reposo" ? "Motivo" : "Observaciones (si hacen falta)"}</Label>
              <Textarea id="constancia-motivo" name="motivo" rows={tipo === "reposo" ? 4 : 2} placeholder={tipo === "reposo" ? undefined : tipo === "salud" ? "Para presentar en la escuela" : "Para presentar en el trabajo"} defaultValue={editando?.motivo} disabled={ocupado} />
            </div>
            {error ? <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
            <Button type="submit" variant="brand" className="h-11 w-full" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar y descargar"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </Seccion>
  );
}
