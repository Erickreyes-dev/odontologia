"use client";

import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useDatosCobro } from "@/app/(protected)/pagos/components/use-datos-cobro";
import { ElegirPaciente } from "@/components/elegir-paciente";
import { CurrencySymbol } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { hayListaAbierta } from "@/lib/utils";
import { createOrdenCobro } from "../actions";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pacienteId?: string;
  /** Con financiamiento, la orden se propone por su próxima cuota. */
  financiamientoId?: string;
  onSuccess: (ordenId: string) => void;
};

export function OrdenCobroFormModal(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={(open) => (open || !hayListaAbierta()) && props.onOpenChange(open)}>
      <DialogContent className="max-h-[90svh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nueva orden de cobro</DialogTitle>
          <DialogDescription>Anota algo que el paciente debe pagar. Después puedes cobrarlo todo o por partes.</DialogDescription>
        </DialogHeader>
        <Formulario {...props} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ onOpenChange, pacienteId: pacienteInicial = "", financiamientoId: financiamientoInicial = "", onSuccess }: Props) {
  const { datos, error: errorDatos } = useDatosCobro();
  const [pacienteId, setPacienteId] = useState(pacienteInicial);
  const [planId, setPlanId] = useState("");
  const [financiamientoId, setFinanciamientoId] = useState(financiamientoInicial);
  const [concepto, setConcepto] = useState("");
  const [monto, setMonto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const planes = datos?.planes.filter((plan) => plan.pacienteId === pacienteId) ?? [];
  const financiamientos = datos?.financiamientos.filter((otro) => otro.pacienteId === pacienteId) ?? [];
  const cuota = financiamientos.find((otro) => otro.id === financiamientoId);

  const guardar = async (event: FormEvent) => {
    event.preventDefault();
    const total = cuota ? cuota.monto : Math.round((Number(monto) || 0) * 100) / 100;
    const texto = cuota ? `Cuota ${cuota.numero} de financiamiento` : concepto.trim();
    if (!pacienteId) return setError("Elige al paciente.");
    if (texto.length < 3) return setError("Escribe qué se le cobra.");
    if (total <= 0) return setError("Escribe el monto.");

    setError(null);
    setGuardando(true);
    try {
      const resultado = await createOrdenCobro({
        pacienteId,
        planTratamientoId: planId || null,
        financiamientoId: cuota?.id ?? null,
        monto: total,
        concepto: texto,
      });
      if (!resultado.success) return setError(resultado.error);
      toast.success("Orden de cobro creada");
      onOpenChange(false);
      onSuccess(resultado.data.id);
    } catch {
      setError("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  if (errorDatos) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">No se pudieron cargar los pacientes. Cierra e intenta de nuevo.</p>;

  return (
    <form onSubmit={guardar} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <Label>Paciente</Label>
        <ElegirPaciente
          pacientes={datos?.pacientes ?? []}
          valor={pacienteId}
          respaldo={datos ? undefined : "Cargando…"}
          onChange={(id) => {
            setPacienteId(id);
            setPlanId("");
            setFinanciamientoId("");
          }}
        />
      </div>

      {financiamientos.length > 0 ? (
        <div className="space-y-1.5">
          <Label htmlFor="orden-financiamiento">¿Es la cuota de un financiamiento?</Label>
          <NativeSelect id="orden-financiamiento" value={cuota?.id ?? ""} onChange={(event) => setFinanciamientoId(event.target.value)}>
            <option value="">No, es otro cobro</option>
            {financiamientos.map((otro) => (
              <option key={otro.id} value={otro.id}>{`Cuota ${otro.numero}, ${otro.nombre}`}</option>
            ))}
          </NativeSelect>
        </div>
      ) : null}

      {!cuota ? (
        <div className="space-y-1.5">
          <Label htmlFor="orden-concepto">¿Qué se le cobra?</Label>
          <Input id="orden-concepto" value={concepto} maxLength={190} placeholder="Consulta de valoración" onChange={(event) => setConcepto(event.target.value)} className="h-11" />
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="orden-monto">Monto (<CurrencySymbol />)</Label>
        <Input
          id="orden-monto"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          disabled={Boolean(cuota)}
          value={cuota ? cuota.monto : monto}
          onChange={(event) => setMonto(event.target.value)}
          className="h-11"
        />
      </div>

      {planes.length > 0 && !cuota ? (
        <div className="space-y-1.5">
          <Label htmlFor="orden-plan">Plan de tratamiento (opcional)</Label>
          <NativeSelect id="orden-plan" value={planId} onChange={(event) => setPlanId(event.target.value)}>
            <option value="">Ninguno</option>
            {planes.map((plan) => (
              <option key={plan.id} value={plan.id}>{plan.nombre}</option>
            ))}
          </NativeSelect>
        </div>
      ) : null}

      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/50 dark:text-red-100">{error}</p> : null}
      <DialogFooter className="gap-2">
        <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>Cancelar</Button>
        <Button type="submit" variant="brand" disabled={guardando || !datos}>
          {guardando ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {guardando ? "Guardando…" : "Crear orden"}
        </Button>
      </DialogFooter>
    </form>
  );
}
