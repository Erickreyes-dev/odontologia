"use client";

import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ElegirPaciente } from "@/components/elegir-paciente";
import { CurrencySymbol, Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useTenantCurrency } from "@/hooks/use-tenant-currency";
import { formatMoneyAmount } from "@/lib/currency-format";
import { textoDia } from "@/lib/fecha-clinica";
import { hayListaAbierta } from "@/lib/utils";
import { createFinanciamiento } from "../actions";
import { METODOS_PAGO } from "../schema";
import { useDatosCobro } from "./use-datos-cobro";

type Props = { open: boolean; onOpenChange: (open: boolean) => void; pacienteId?: string; hoy: string; onSuccess: () => void };

export function FinanciamientoFormModal(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={(open) => (open || !hayListaAbierta()) && props.onOpenChange(open)}>
      <DialogContent className="max-h-[90svh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nuevo financiamiento</DialogTitle>
          <DialogDescription>Divide un tratamiento en cuotas mensuales.</DialogDescription>
        </DialogHeader>
        <Formulario {...props} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ onOpenChange, pacienteId: pacienteInicial = "", hoy, onSuccess }: Props) {
  const currency = useTenantCurrency();
  const { datos, error: errorDatos } = useDatosCobro();
  const [pacienteId, setPacienteId] = useState(pacienteInicial);
  const [planId, setPlanId] = useState("");
  const [cotizacionId, setCotizacionId] = useState("");
  const [campos, setCampos] = useState({ monto: "", anticipo: "", cuotas: "3", interes: "" });
  const [metodo, setMetodo] = useState("");
  const [referencia, setReferencia] = useState("");
  const [inicio, setInicio] = useState(hoy);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const planes = datos?.planesActivos.filter((plan) => plan.pacienteId === pacienteId) ?? [];
  const cotizaciones = datos?.cotizaciones.filter((cotizacion) => cotizacion.pacienteId === pacienteId) ?? [];

  const monto = Number(campos.monto) || 0;
  const anticipo = Number(campos.anticipo) || 0;
  const cuotas = Math.trunc(Number(campos.cuotas)) || 0;
  const interes = Number(campos.interes) || 0;
  const cuota = cuotas > 0 ? Math.round(((monto - anticipo) * (1 + interes / 100) * 100) / cuotas) / 100 : 0;

  const campo = (nombre: keyof typeof campos) => ({
    id: `financiamiento-${nombre}`,
    type: "number",
    min: "0",
    value: campos[nombre],
    onChange: (event: { target: { value: string } }) => setCampos((antes) => ({ ...antes, [nombre]: event.target.value })),
    className: "h-11",
  });

  const guardar = async (event: FormEvent) => {
    event.preventDefault();
    if (!pacienteId) return setError("Elige al paciente.");
    if (monto <= 0) return setError("Escribe el monto total.");
    if (anticipo < 0 || anticipo >= monto) return setError("El anticipo debe ser menor que el monto total.");
    if (anticipo > 0 && !metodo) return setError("Elige cómo pagó el anticipo.");
    if (cuotas < 1) return setError("Escribe en cuántas cuotas se paga.");
    if (interes < 0) return setError("El interés no puede ser negativo.");
    if (!inicio) return setError("Elige la fecha de inicio.");

    setError(null);
    setGuardando(true);
    try {
      const resultado = await createFinanciamiento({
        pacienteId,
        planTratamientoId: planId || null,
        cotizacionId: cotizacionId || null,
        montoTotal: monto,
        anticipo,
        anticipoMetodo: anticipo > 0 ? (metodo as (typeof METODOS_PAGO)[number]["value"] | "YA_REGISTRADO") : null,
        anticipoReferencia: anticipo > 0 && metodo !== "YA_REGISTRADO" ? referencia.trim() || null : null,
        cuotas,
        interes,
        // A mediodía, para que la zona horaria no la mueva al día anterior.
        fechaInicio: new Date(`${inicio}T12:00:00`),
      });
      if (!resultado.success) return setError(resultado.error);
      toast.success("Financiamiento creado");
      onOpenChange(false);
      onSuccess();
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
            setCotizacionId("");
          }}
        />
      </div>

      {planes.length > 0 ? (
        <div className="space-y-1.5">
          <Label htmlFor="financiamiento-plan">Plan de tratamiento (opcional)</Label>
          <NativeSelect
            id="financiamiento-plan"
            value={planId}
            onChange={(event) => {
              const plan = planes.find((otro) => otro.id === event.target.value);
              setPlanId(plan?.id ?? "");
              if (plan) setCampos((antes) => ({ ...antes, monto: String(plan.montoTotal) }));
            }}
          >
            <option value="">Ninguno</option>
            {planes.map((plan) => (
              <option key={plan.id} value={plan.id} disabled={!plan.disponible}>
                {`${plan.nombre} (${plan.disponible ? formatMoneyAmount(plan.montoTotal, currency) : "ya está financiado o cobrado"})`}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}

      {cotizaciones.length > 0 ? (
        <div className="space-y-1.5">
          <Label htmlFor="financiamiento-cotizacion">Cotización aceptada (opcional)</Label>
          <NativeSelect
            id="financiamiento-cotizacion"
            value={cotizacionId}
            onChange={(event) => {
              const cotizacion = cotizaciones.find((otra) => otra.id === event.target.value);
              setCotizacionId(cotizacion?.id ?? "");
              // El monto del plan manda: es el que se guarda si hay plan.
              if (cotizacion && !planId) setCampos((antes) => ({ ...antes, monto: String(cotizacion.total) }));
            }}
          >
            <option value="">Ninguna</option>
            {cotizaciones.map((cotizacion) => (
              <option key={cotizacion.id} value={cotizacion.id} disabled={!cotizacion.disponible}>
                {`Cotización de ${formatMoneyAmount(cotizacion.total, currency)}${cotizacion.disponible ? "" : " (ya está financiada)"}`}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="financiamiento-monto">Monto total (<CurrencySymbol />)</Label>
          <Input step="0.01" inputMode="decimal" disabled={Boolean(planId) && monto > 0} {...campo("monto")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="financiamiento-anticipo">Anticipo (<CurrencySymbol />)</Label>
          <Input step="0.01" inputMode="decimal" placeholder="0" {...campo("anticipo")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="financiamiento-cuotas">Cuotas</Label>
          <Input step="1" inputMode="numeric" {...campo("cuotas")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="financiamiento-interes">Interés (%)</Label>
          <Input step="0.01" inputMode="decimal" placeholder="0" {...campo("interes")} />
        </div>
        {anticipo > 0 ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="financiamiento-metodo">¿Cómo pagó el anticipo?</Label>
              <NativeSelect id="financiamiento-metodo" value={metodo} onChange={(event) => setMetodo(event.target.value)}>
                <option value="">Elige una opción</option>
                {METODOS_PAGO.map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
                <option value="YA_REGISTRADO">Ya está en otro cobro</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="financiamiento-referencia">Referencia (opcional)</Label>
              <Input id="financiamiento-referencia" maxLength={100} disabled={metodo === "YA_REGISTRADO"} value={referencia} onChange={(event) => setReferencia(event.target.value)} className="h-11" />
            </div>
          </>
        ) : null}
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="financiamiento-inicio">Fecha de inicio</Label>
          <Input id="financiamiento-inicio" type="date" value={inicio} onChange={(event) => setInicio(event.target.value)} className="h-11" />
        </div>
      </div>

      {cuota > 0 && inicio ? (
        <p className="rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-900">
          {cuotas === 1 ? "1 cuota" : `${cuotas} cuotas`} de <strong className="font-semibold"><Money value={cuota} /></strong>. La primera vence un mes después del {textoDia(inicio, "d 'de' MMMM")}.
          {anticipo > 0 && metodo ? (metodo === "YA_REGISTRADO" ? " El anticipo se resta del total y no se cobra otra vez." : " El anticipo se registra hoy como pago, con su recibo.") : null}
        </p>
      ) : null}

      {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/50 dark:text-red-100">{error}</p> : null}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
        <Button type="submit" variant="brand" disabled={guardando || !datos}>
          {guardando ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {guardando ? "Guardando…" : "Crear financiamiento"}
        </Button>
      </DialogFooter>
    </form>
  );
}
