"use client";

import { useState, type FormEvent } from "react";
import { Banknote, CreditCard, Landmark, Loader2, Plus, ShieldCheck, Wallet, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { CurrencySymbol, Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import { createPago } from "../actions";
import { cobrarCuotas } from "../cobros-actions";
import type { PorCobrar } from "../cobros-tipos";
import type { CreatePagoInput } from "../schema";

type Metodo = CreatePagoInput["metodo"];

const METODOS: { valor: Metodo; nombre: string; icono: LucideIcon }[] = [
  { valor: "EFECTIVO", nombre: "Efectivo", icono: Banknote },
  { valor: "TARJETA", nombre: "Tarjeta", icono: CreditCard },
  { valor: "TRANSFERENCIA", nombre: "Transferencia", icono: Landmark },
  { valor: "SEGURO", nombre: "Seguro", icono: ShieldCheck },
  { valor: "OTRO", nombre: "Otro método", icono: Wallet },
];

const centavos = (monto: number) => Math.round(monto * 100);
const TITULO = "mb-2 text-sm font-semibold";
const OPCION =
  "border bg-background font-medium hover:border-cyan-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cyan-600 dark:hover:border-cyan-400";
const ELEGIDA = "border-cyan-700 bg-cyan-50 ring-1 ring-cyan-700 dark:border-cyan-400 dark:bg-cyan-950 dark:ring-cyan-400";

/** Contenido del panel de cobro. Quien lo usa pone el título y el botón de cerrar. */
export function CobrarPanel({ fila, hoy, onCobrado }: { fila: PorCobrar; hoy: string; onCobrado: (pagoId: string) => void }) {
  const [abono, setAbono] = useState<string | null>(null);
  // De un financiamiento se propone lo vencido o, si va al día, solo la próxima cuota.
  const [cantidad, setCantidad] = useState(() => (fila.tipo === "cuotas" ? Math.max(1, fila.cuotas.filter((cuota) => cuota.vence <= hoy).length) : 0));
  const [metodo, setMetodo] = useState<Metodo>("EFECTIVO");
  const [conNotas, setConNotas] = useState(false);
  const [referencia, setReferencia] = useState("");
  const [comentario, setComentario] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const monto =
    fila.tipo === "cuotas"
      ? fila.cuotas.slice(0, cantidad).reduce((total, cuota) => total + centavos(cuota.monto), 0) / 100
      : abono === null
        ? fila.saldo
        : centavos(Number(abono) || 0) / 100;

  const cobrar = async (event: FormEvent) => {
    event.preventDefault();
    if (guardando) return;
    if (monto <= 0) return setError("Escribe cuánto paga.");
    if (centavos(monto) > centavos(fila.saldo)) return setError("El abono es mayor que lo que debe.");

    setError(null);
    setGuardando(true);
    try {
      const comun = { metodo, referencia: referencia.trim() || null, comentario: comentario.trim() || null };
      const resultado =
        fila.tipo === "cuotas"
          ? await cobrarCuotas({ financiamientoId: fila.id, cantidad, total: monto, ...comun })
          : await createPago({ ordenCobroId: fila.id, monto, esAbono: centavos(monto) < centavos(fila.saldo), ...comun });
      if (!resultado.success) return setError(resultado.error);
      onCobrado("pagoId" in resultado ? resultado.pagoId : resultado.data.id);
    } catch {
      // Sin respuesta no se sabe si el pago quedó guardado: repetirlo a ciegas podría cobrarlo dos veces.
      setError("Se perdió la conexión. Actualiza la página y revisa Pagos recibidos antes de cobrar otra vez.");
      toast.error("No se confirmó el pago");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={cobrar} noValidate className="flex flex-1 flex-col gap-5">
      {fila.tipo === "cuotas" ? (
        <fieldset>
          <legend className={TITULO}>¿Qué cuotas paga?</legend>
          <div className="max-h-72 space-y-2 overflow-y-auto p-0.5">
            {fila.cuotas.map((cuota, i) => {
              const incluida = i < cantidad;
              return (
                <button
                  key={cuota.id}
                  type="button"
                  aria-pressed={incluida}
                  // Las cuotas se pagan en orden: elegir una incluye las anteriores.
                  onClick={() => setCantidad(incluida && i + 1 === cantidad ? Math.max(1, i) : i + 1)}
                  className={cn("flex w-full items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm", OPCION, incluida && ELEGIDA)}
                >
                  <span>
                    Cuota {cuota.numero}
                    <span className={cn("block font-normal", cuota.vence < hoy ? "text-amber-800 dark:text-amber-300" : "text-muted-foreground")}>
                      {cuota.vence < hoy ? "Venció" : "Vence"} el {textoDia(cuota.vence, "d 'de' MMMM")}
                    </span>
                  </span>
                  <span className="tabular-nums"><Money value={cuota.monto} /></span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <fieldset>
          <legend className={TITULO}>¿Cuánto paga?</legend>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            {[false, true].map((parcial) => (
              <button
                key={String(parcial)}
                type="button"
                aria-pressed={(abono !== null) === parcial}
                onClick={() => {
                  setAbono(parcial ? (abono ?? "") : null);
                  setError(null);
                }}
                className={cn(
                  "h-9 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
                  (abono !== null) === parcial && "bg-white text-foreground shadow-sm dark:bg-slate-700",
                )}
              >
                {parcial ? "Un abono" : "Todo"}
              </button>
            ))}
          </div>
          <div className="mt-2 flex h-[3.75rem] items-center gap-2 rounded-lg border px-4 font-[family-name:var(--font-landing)] text-2xl font-semibold tabular-nums focus-within:border-cyan-600 focus-within:ring-1 focus-within:ring-cyan-600">
            {abono === null ? (
              <Money value={fila.saldo} />
            ) : (
              <>
                <CurrencySymbol />
                <input
                  autoFocus
                  aria-label="Monto del abono"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={abono}
                  onChange={(event) => {
                    // Se acepta con comas de miles; el resto de letras y símbolos se ignora.
                    const limpio = event.target.value.replace(/[^\d.]/g, "");
                    if (/^\d*\.?\d{0,2}$/.test(limpio)) setAbono(limpio);
                  }}
                  className="w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground"
                />
              </>
            )}
          </div>
          {fila.abonado > 0 || abono !== null ? (
            <p className="mt-2 text-sm text-muted-foreground">
              {fila.abonado > 0 ? <>Ya abonó <Money value={fila.abonado} /> de <Money value={fila.monto} />. </> : null}
              {abono !== null ? <>Quedará debiendo <Money value={Math.max(0, centavos(fila.saldo) - centavos(monto)) / 100} />.</> : null}
            </p>
          ) : null}
        </fieldset>
      )}

      <fieldset>
        <legend className={TITULO}>¿Cómo paga?</legend>
        <div className="grid grid-cols-2 gap-2">
          {METODOS.map(({ valor, nombre, icono: Icono }) => (
            <button
              key={valor}
              type="button"
              aria-pressed={metodo === valor}
              onClick={() => setMetodo(valor)}
              className={cn("flex h-12 items-center gap-2.5 rounded-lg px-3.5 text-sm", OPCION, metodo === valor && ELEGIDA, valor === "OTRO" && "col-span-2 h-10")}
            >
              <Icono className="size-4 shrink-0" aria-hidden />
              {nombre}
            </button>
          ))}
        </div>
      </fieldset>

      {conNotas ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="cobro-referencia">Referencia</Label>
            <Input id="cobro-referencia" autoFocus maxLength={100} placeholder="Número de transacción o cheque" value={referencia} onChange={(event) => setReferencia(event.target.value)} className="h-11" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cobro-comentario">Comentario</Label>
            <Input id="cobro-comentario" maxLength={255} value={comentario} onChange={(event) => setComentario(event.target.value)} className="h-11" />
          </div>
        </div>
      ) : (
        <Button type="button" variant="ghost" className="-ml-2 h-9 self-start px-2 text-cyan-800 hover:text-cyan-900 dark:text-cyan-300" onClick={() => setConNotas(true)}>
          <Plus aria-hidden />
          Agregar referencia o comentario
        </Button>
      )}

      <div className="mt-auto space-y-3">
        {error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/50 dark:text-red-100">{error}</p> : null}
        <Button type="submit" variant="brand" disabled={guardando || monto <= 0} className="h-12 w-full whitespace-normal text-[15px] font-semibold tabular-nums">
          {guardando ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {guardando ? "Registrando…" : monto > 0 ? <>Registrar pago de <Money value={monto} /></> : "Registrar pago"}
        </Button>
      </div>
    </form>
  );
}
