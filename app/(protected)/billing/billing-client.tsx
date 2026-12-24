"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BadgeCheck, CalendarClock, Check, CreditCard, Globe, Landmark, ReceiptText, WalletCards } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fechaTrasPagar } from "@/lib/renovacion";
import { PagoTransferencia } from "@/components/pago-transferencia";
import type { CuentaParaPagar, DatosTransferencia } from "@/lib/bancos";
import { capturePaypalAndCreateInvoice, createPaypalSdkOrderForPlan, pagarConTarjeta, pagarConTransferencia } from "./actions";
import { toast } from "sonner";
import type { SubscriptionStatus } from "@/lib/subscription-status";

declare global {
  interface Window {
    paypal?: {
      Buttons: (options: {
        createOrder: () => Promise<string>;
        onApprove: (data: { orderID?: string }) => Promise<void>;
        onError?: (error: unknown) => void;
        style?: {
          layout?: "vertical" | "horizontal";
          label?: "paypal" | "checkout" | "buynow" | "pay" | "installment";
          tagline?: boolean;
        };
      }) => { render: (selector: string) => Promise<void> };
    };
  }
}

type BillingPackage = {
  id: string;
  nombre: string;
  descripcion: string | null;
  maxUsuarios: number;
  precioMensual: number;
  precioTrimestral: number;
  precioSemestral: number;
  precioAnual: number;
};

type BillingClientProps = {
  paypalClientId: string;
  tenantSlug: string;
  paqueteNombre: string;
  paqueteActualId: string | null;
  periodoPlanActual: "mensual" | "trimestral" | "semestral" | "anual";
  subscriptionStatus: SubscriptionStatus;
  trialEndsAt: string | null;
  proximoPago: string | null;
  fechaExpiracion: string | null;
  /** Hora del servidor al abrir la página, para que la fecha calculada sea igual en ambos lados. */
  ahora: string;
  zona: string;
  /** Falso mientras no estén las claves de Pagadito. */
  conTarjeta: boolean;
  /** Cuentas para pagar por transferencia. Vacío si no se ofrece. */
  cuentas: CuentaParaPagar[];
  /** Ya envió una transferencia y falta confirmarla: no se ofrece pagar otra vez. */
  enRevision: boolean;
  /** Precio por mes del plan que tiene, aunque ya no se venda. */
  mensualActual: number | null;
  paquetesDisponibles: BillingPackage[];
  facturarNombre: string;
  facturarCorreo: string;
  facturarTelefono: string;
  facturarTaxId: string;
  facturarDireccion: string;
  facturarCiudad: string;
  facturarPais: string;
  facturarPostal: string;
};

const periods = [
  { period: "mensual" as const, label: "Mensual", description: "Flexibilidad total" },
  { period: "trimestral" as const, label: "Trimestral", description: "Ahorro aproximado 8%" },
  { period: "semestral" as const, label: "Semestral", description: "Ahorro aproximado 13%" },
  { period: "anual" as const, label: "Anual", description: "Mejor precio · ahorro aproximado 20%" },
];

export function BillingClient(props: BillingClientProps) {
  const [selectedPlan, setSelectedPlan] = useState<"mensual" | "trimestral" | "semestral" | "anual">(props.periodoPlanActual);
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(props.paqueteActualId ?? props.paquetesDisponibles[0]?.id ?? null);
  const [billing, setBilling] = useState({
    facturarNombre: props.facturarNombre,
    facturarCorreo: props.facturarCorreo,
    facturarTelefono: props.facturarTelefono,
    facturarTaxId: props.facturarTaxId,
    facturarDireccion: props.facturarDireccion,
    facturarCiudad: props.facturarCiudad,
    facturarPais: props.facturarPais,
    facturarPostal: props.facturarPostal,
  });
  const [isPaypalSdkReady, setIsPaypalSdkReady] = useState(false);
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);
  const paypalButtonsRenderedRef = useRef(false);

  const selectedPackage = useMemo(
    () => props.paquetesDisponibles.find((item) => item.id === selectedPackageId) ?? props.paquetesDisponibles[0],
    [props.paquetesDisponibles, selectedPackageId],
  );

  const pricingByPeriod = selectedPackage
    ? {
      mensual: selectedPackage.precioMensual,
      trimestral: selectedPackage.precioTrimestral,
      semestral: selectedPackage.precioSemestral,
      anual: selectedPackage.precioAnual,
    }
    : { mensual: 0, trimestral: 0, semestral: 0, anual: 0 };

  const selectedAmount = pricingByPeriod[selectedPlan];
  const trialDaysLeft = props.trialEndsAt
    ? Math.max(0, Math.ceil((new Date(props.trialEndsAt).getTime() - new Date(props.ahora).getTime()) / (1000 * 60 * 60 * 24)))
    : 0;
  const statusTone = props.subscriptionStatus === "vigente"
    ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/40"
    : props.subscriptionStatus === "cancelado"
      ? "bg-rose-500/10 text-rose-700 border-rose-500/40"
      : "bg-amber-500/10 text-amber-700 border-amber-500/40";

  const cambiaDePlan = Boolean(props.paqueteActualId) && selectedPackage?.id !== props.paqueteActualId;
  const fecha = (valor: Date | string) => new Intl.DateTimeFormat("es-HN", { day: "numeric", month: "long", year: "numeric", timeZone: props.zona }).format(new Date(valor));
  const pagadoHasta = selectedPackage
    ? fecha(
      fechaTrasPagar({
        suscripcion: props,
        periodo: selectedPlan,
        mismoPlan: !cambiaDePlan && Boolean(props.paqueteActualId),
        mensualActual: props.mensualActual ?? selectedPackage.precioMensual,
        mensualNuevo: selectedPackage.precioMensual,
        ahora: new Date(props.ahora),
      }),
    )
    : null;

  // Los botones de PayPal se dibujan una sola vez: leen de aquí lo último que se escribió.
  const pedido = useRef({ selectedPlan, paquete: selectedPackage?.id ?? "", billing });
  pedido.current = { selectedPlan, paquete: selectedPackage?.id ?? "", billing };

  const [abriendo, setAbriendo] = useState(false);
  const irAPagarConTarjeta = async () => {
    if (abriendo) return;
    setAbriendo(true);
    try {
      const resultado = await pagarConTarjeta(selectedPlan, selectedPackage?.id ?? "", billing);
      if (resultado.success) {
        // El botón sigue desactivado mientras abre Pagadito.
        window.location.assign(resultado.enlace);
        return;
      }
      toast.error(resultado.error);
    } catch {
      toast.error("No pudimos abrir el pago. Revisa tu conexión e intenta de nuevo.");
    }
    setAbriendo(false);
  };

  const [transfiriendo, setTransfiriendo] = useState(false);
  const enviarTransferencia = async (transferencia: DatosTransferencia) => {
    if (abriendo) return;
    setAbriendo(true);
    try {
      const resultado = await pagarConTransferencia(selectedPlan, selectedPackage?.id ?? "", billing, transferencia);
      if (resultado.success) {
        window.location.assign("/billing");
        return;
      }
      toast.error(resultado.error);
    } catch {
      toast.error("No pudimos enviar los datos. Revisa tu conexión e intenta de nuevo.");
    }
    setAbriendo(false);
  };

  useEffect(() => {
    if (currentStep !== 2 || props.enRevision) return;
    if (!props.paypalClientId) return;
    if (typeof window === "undefined") return;
    if (window.paypal) {
      setIsPaypalSdkReady(true);
      return;
    }
    const script = document.createElement("script");
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(props.paypalClientId)}&currency=USD&intent=capture&components=buttons`;
    script.async = true;
    script.onload = () => setIsPaypalSdkReady(true);
    script.onerror = () => toast.error("No se pudo cargar el SDK de PayPal");
    document.body.appendChild(script);
  }, [currentStep, props.paypalClientId, props.enRevision]);

  useEffect(() => {
    if (currentStep !== 2 || !isPaypalSdkReady || paypalButtonsRenderedRef.current) return;
    if (!window.paypal) return;

    let avisado = false;
    const render = async () => {
      try {
        await window.paypal?.Buttons({
          style: { layout: "vertical", label: "pay", tagline: false },
          createOrder: async () => {
            const { selectedPlan: periodo, paquete, billing: datos } = pedido.current;
            const result = await createPaypalSdkOrderForPlan(periodo, paquete, datos);
            if (!result.success) {
              avisado = true;
              toast.error(result.error);
              throw new Error(result.error);
            }
            return result.orderId;
          },
          onApprove: async (data) => {
            if (!data.orderID) {
              toast.error("No se recibió la orden de PayPal");
              return;
            }
            const capture = await capturePaypalAndCreateInvoice(data.orderID);
            if (!capture.success) {
              toast.error(capture.error);
              return;
            }
            window.location.assign("/billing?payment=success");
          },
          onError: (error) => {
            console.error("[Billing][PayPal][buttons][error]", error);
            if (!avisado) toast.error("No se pudo procesar el pago con PayPal");
            avisado = false;
          },
        }).render("#paypal-buttons-container");
        paypalButtonsRenderedRef.current = true;
      } catch (error) {
        console.error("[Billing][PayPal][buttons][render_error]", error);
      }
    };
    void render();
  }, [currentStep, isPaypalSdkReady]);

  useEffect(() => {
    if (currentStep === 2) return;
    paypalButtonsRenderedRef.current = false;
  }, [currentStep]);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-cyan-500/20 bg-gradient-to-r from-cyan-500/10 via-sky-500/10 to-indigo-500/10 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold"><BadgeCheck className="h-4 w-4 text-cyan-500" /> Suscripción: {props.paqueteNombre}</p>
            <p className={`mt-2 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${statusTone}`}>
              Estado: {props.subscriptionStatus}
            </p>
            {trialDaysLeft > 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">Prueba gratuita: {trialDaysLeft} día(s) restantes</p>
            ) : null}
            {props.proximoPago && trialDaysLeft === 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">Pagado hasta el {fecha(props.proximoPago)}</p>
            ) : null}
            <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground"><Globe className="h-3.5 w-3.5" /> {props.tenantSlug}.medisoftcore.com</p>
          </div>
          <div className="rounded-xl border bg-background/80 px-3 py-2 text-right">
            <p className="text-xs text-muted-foreground">Selección actual</p>
            <p className="text-sm font-semibold">{selectedPackage?.nombre ?? "Sin paquete"} · {selectedPlan}</p>
            <p className="text-lg font-bold">USD {selectedAmount.toFixed(2)}</p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border bg-card p-4">
        <p className="mb-3 text-sm font-semibold">Pagar o cambiar de plan</p>
        <div className="flex flex-wrap gap-2 text-xs">
          <button type="button" onClick={() => setCurrentStep(1)} className={`rounded-full border px-3 py-1 ${currentStep === 1 ? "border-cyan-500 text-cyan-600" : ""}`}>Paso 1: Plan</button>
          <button type="button" onClick={() => setCurrentStep(2)} className={`rounded-full border px-3 py-1 ${currentStep === 2 ? "border-cyan-500 text-cyan-600" : ""}`}>Paso 2: Facturación y pago</button>
        </div>
      </div>

      {currentStep === 1 ? <div className="rounded-2xl border bg-card p-4">
        <p className="mb-3 text-sm font-medium">1) Elige tu paquete</p>
        <div className="grid gap-3 md:grid-cols-3">
          {props.paquetesDisponibles.map((pkg) => {
            const isSelected = selectedPackage?.id === pkg.id;
            return (
              <button
                key={pkg.id}
                type="button"
                onClick={() => setSelectedPackageId(pkg.id)}
                className={`rounded-xl border p-3 text-left transition ${isSelected ? "border-cyan-500 ring-1 ring-cyan-500/40" : "hover:border-cyan-400/60"}`}
              >
                <p className="text-sm font-semibold">{pkg.nombre}</p>
                <p className="text-xs text-muted-foreground">{pkg.descripcion ?? "Sin descripción"}</p>
                <p className="mt-2 text-xs text-muted-foreground">Incluye hasta {pkg.maxUsuarios} usuarios</p>
                <p className="mt-2 text-sm font-semibold">Desde USD {pkg.precioMensual.toFixed(2)}/mes</p>
                {isSelected ? <p className="mt-1 inline-flex items-center gap-1 text-xs text-cyan-600"><Check className="h-3.5 w-3.5" /> Paquete seleccionado</p> : null}
              </button>
            );
          })}
        </div>
        <div className="mt-4">
          <Button type="button" onClick={() => setCurrentStep(2)}>Continuar a facturación</Button>
        </div>
      </div> : null}

      {currentStep === 1 ? <div className="rounded-2xl border bg-card p-4">
        <p className="mb-3 text-sm font-medium">2) Elige el período de facturación</p>
        <div className="grid gap-4 md:grid-cols-4">
          {periods.map((plan) => (
            <button
              key={plan.period}
              type="button"
              className={`rounded-2xl border bg-card p-4 text-left transition hover:border-cyan-400/60 hover:shadow-sm ${selectedPlan === plan.period ? "border-cyan-500 ring-1 ring-cyan-500/40" : ""}`}
              onClick={() => setSelectedPlan(plan.period)}
            >
              <p className="text-sm font-semibold">{plan.label}</p>
              <p className="text-xs text-muted-foreground">{plan.description}</p>
              <p className="mt-2 text-xl font-bold">USD {pricingByPeriod[plan.period].toFixed(2)}</p>
              <p className="mt-2 inline-flex items-center gap-1 text-xs text-cyan-600"><Check className="h-3.5 w-3.5" /> Seleccionar período</p>
            </button>
          ))}
        </div>
      </div> : null}

      {currentStep === 2 ? <div className="rounded-2xl border bg-card p-4">
        <p className="mb-3 flex items-center gap-2 text-sm font-medium"><ReceiptText className="h-4 w-4 text-cyan-500" /> 2) Datos de facturación</p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1"><Label>Razón social / Nombre</Label><Input value={billing.facturarNombre} onChange={(e) => setBilling((p) => ({ ...p, facturarNombre: e.target.value }))} /></div>
          <div className="space-y-1"><Label>Correo facturación</Label><Input value={billing.facturarCorreo} onChange={(e) => setBilling((p) => ({ ...p, facturarCorreo: e.target.value }))} /></div>
          <div className="space-y-1"><Label>Teléfono</Label><Input value={billing.facturarTelefono} onChange={(e) => setBilling((p) => ({ ...p, facturarTelefono: e.target.value }))} /></div>
          <div className="space-y-1"><Label>RTN / NIT / Tax ID</Label><Input value={billing.facturarTaxId} onChange={(e) => setBilling((p) => ({ ...p, facturarTaxId: e.target.value }))} /></div>
          <div className="space-y-1 md:col-span-2"><Label>Dirección</Label><Input value={billing.facturarDireccion} onChange={(e) => setBilling((p) => ({ ...p, facturarDireccion: e.target.value }))} /></div>
          <div className="space-y-1"><Label>Ciudad</Label><Input value={billing.facturarCiudad} onChange={(e) => setBilling((p) => ({ ...p, facturarCiudad: e.target.value }))} /></div>
          <div className="space-y-1"><Label>País</Label><Input value={billing.facturarPais} onChange={(e) => setBilling((p) => ({ ...p, facturarPais: e.target.value }))} /></div>
          <div className="space-y-1"><Label>Código postal</Label><Input value={billing.facturarPostal} onChange={(e) => setBilling((p) => ({ ...p, facturarPostal: e.target.value }))} /></div>
        </div>
        <div className="mt-6 border-t pt-5">
          <p className="font-semibold">
            Pagas US$ {selectedAmount.toFixed(2)} hoy{pagadoHasta ? ` y tu clínica queda activa hasta el ${pagadoHasta}` : ""}.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {cambiaDePlan
              ? `Cambias de ${props.paqueteNombre} a ${selectedPackage?.nombre}. Los días que te quedan se convierten según el precio del nuevo plan.`
              : "Los días que te quedan se suman al nuevo período. No se renueva solo: vuelve a pagar aquí antes de que venza."}
          </p>
          {props.enRevision ? <p className="mt-4 font-medium">Podrás pagar de nuevo cuando terminemos de revisar tu transferencia.</p> : null}
          {props.conTarjeta && !props.enRevision ? (
            <div className="mt-4">
              <Button type="button" variant="brand" className="h-11 w-full px-6 text-[15px] sm:w-auto" onClick={irAPagarConTarjeta} disabled={abriendo || !selectedPackage}>
                <CreditCard aria-hidden /> {abriendo ? "Abriendo el pago…" : "Pagar con tarjeta"}
              </Button>
              <p className="mt-2 text-sm text-muted-foreground">Te llevamos a la página segura de Pagadito. Nosotros nunca vemos el número de tu tarjeta.</p>
            </div>
          ) : null}
          {props.cuentas.length ? (
            <div className="mt-5">
              {transfiriendo ? (
                <PagoTransferencia cuentas={props.cuentas} dolares={selectedAmount} ocupado={abriendo} onEnviar={enviarTransferencia} onVolver={() => setTransfiriendo(false)} />
              ) : (
                <>
                  <Button type="button" variant="outline" className="h-11 w-full px-6 text-[15px] sm:w-auto" onClick={() => setTransfiriendo(true)} disabled={abriendo || !selectedPackage}>
                    <Landmark aria-hidden /> Pagar por transferencia bancaria
                  </Button>
                  <p className="mt-2 text-sm text-muted-foreground">{props.cuentas.map((cuenta) => cuenta.banco).filter((banco, indice, todos) => todos.indexOf(banco) === indice).join(" o ")}. Se revisa en 1 a 2 días hábiles.</p>
                </>
              )}
            </div>
          ) : null}
          {props.paypalClientId && !props.enRevision ? (
            <div className="mt-5 max-w-md">
              <p className="mb-2 text-sm font-medium">{props.conTarjeta ? "O paga con PayPal" : "Paga con PayPal o con tarjeta"}</p>
              {/* PayPal dibuja sus botones para fondo claro. */}
              <div id="paypal-buttons-container" className="rounded-lg dark:bg-white dark:p-3" />
            </div>
          ) : null}
        </div>
      </div> : null}

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1"><WalletCards className="h-3.5 w-3.5" /> La factura se genera al confirmarse el pago</span>
        <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> Cambias de plan sin perder lo que ya pagaste</span>
      </div>
    </div>
  );
}
