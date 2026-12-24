import { precioDelPeriodo } from "@/lib/precio-paquete";
import HeaderComponent from "@/components/HeaderComponent";
import { Clock, CreditCard } from "lucide-react";
import { redirect } from "next/navigation";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveSubscriptionStatus } from "@/lib/subscription-status";
import { tienePermiso } from "@/lib/authz";
import { pagaditoActivo } from "@/lib/pagadito";
import { PLAZO_DE_REVISION, textoMonto } from "@/lib/bancos";
import { cuentasParaPagar } from "@/lib/transferencias";
import { zonaHorariaDePais } from "@/lib/zona-horaria";
import { capturePaypalAndCreateInvoice, consultarPago, getTenantBilling } from "./actions";
import { BillingClient } from "./billing-client";
import { EstadoPago } from "./estado-pago";

const ESTADOS: Record<string, string> = {
  pagada: "Pagada",
  pendiente: "Pendiente",
  verificando: "Confirmando el pago",
  en_revision: "En revisión",
  por_revisar: "Transferencia en revisión",
  rechazada: "Rechazada",
  cancelada: "Cancelada",
  expirada: "Sin completar",
};

export default async function BillingPage(
  props: {
    searchParams?: Promise<| { [key: string]: string | string[] | undefined }
    | Promise<{ [key: string]: string | string[] | undefined }>>;
  }
) {
  const searchParams = await props.searchParams;
  const params = searchParams ? await Promise.resolve(searchParams) : undefined;
  const paypalState = typeof params?.paypal === "string" ? params.paypal : undefined;
  const paypalToken = typeof params?.token === "string" ? params.token : undefined;
  const subscriptionRequired = params?.subscription === "required";
  const paymentState = typeof params?.payment === "string" ? params.payment : undefined;
  let paymentStatusMessage: { type: "ok" | "error"; message: string } | null = null;

  if (paypalState === "success" && paypalToken) {
    const result = await capturePaypalAndCreateInvoice(paypalToken);
    if (result.success) {
      redirect("/billing?payment=success");
    }
    redirect(`/billing?payment=error&reason=${encodeURIComponent(result.error)}`);
  }

  if (paypalState === "cancelled") {
    redirect("/billing?payment=cancelled");
  }

  if (paymentState === "success") {
    paymentStatusMessage = { type: "ok", message: "Pago confirmado. Tu plan está activo y la factura ya aparece en el historial." };
  }

  if (paymentState === "cancelled") {
    paymentStatusMessage = { type: "error", message: "Pago cancelado en PayPal. No se generó factura." };
  }

  if (paymentState === "error") {
    const reason = typeof params?.reason === "string" ? params.reason : "";
    paymentStatusMessage = { type: "error", message: reason || "No se pudo confirmar el pago en PayPal. Intenta nuevamente." };
  }

  if (subscriptionRequired) {
    paymentStatusMessage = {
      type: "error",
      message: "Se requiere una suscripción activa para usar los módulos. Completa el pago para reactivar el acceso.",
    };
  }

  const puedePagar = await tienePermiso("editar_tenant");
  // De vuelta de Pagadito: la dirección solo dice qué factura es; el resultado se le pregunta a Pagadito.
  const facturaDeRegreso = puedePagar && typeof params?.factura === "string" ? params.factura : null;
  const estadoDeRegreso = facturaDeRegreso ? await consultarPago(facturaDeRegreso) : null;
  if (estadoDeRegreso === "pagada") redirect("/billing?payment=success");

  const data = await getTenantBilling();

  if (!data) return <div className="p-4">No se encontró información de facturación.</div>;
  const latestInvoice = data.tenantInvoices[0];
  const enVerificacion = data.tenantInvoices.find((factura) => factura.pasarela === "pagadito" && factura.estado === "verificando");
  const seguimiento =
    facturaDeRegreso && estadoDeRegreso
      ? { factura: facturaDeRegreso, estado: estadoDeRegreso }
      : puedePagar && enVerificacion
        ? { factura: enVerificacion.id, estado: "verificando" as const }
        : null;
  const transferencia = data.tenantInvoices.find((factura) => factura.estado === "por_revisar");
  const cuentas = puedePagar && !transferencia ? await cuentasParaPagar() : [];
  const periodoPlanActual = ["mensual", "trimestral", "semestral", "anual"].includes(data.periodoPlan)
    ? (data.periodoPlan as "mensual" | "trimestral" | "semestral" | "anual")
    : "mensual";

  const subscriptionStatus = resolveSubscriptionStatus({
    tenantActivo: data.activo,
    trialEndsAt: data.trialEndsAt,
    fechaExpiracion: data.fechaExpiracion,
    proximoPago: data.proximoPago,
  });

  return (
    <div className="container mx-auto py-2 space-y-6">
      <HeaderComponent Icon={CreditCard} screenName="Facturación" description="Tu plan de MediSoftCore, los pagos y las facturas." />

      {paymentStatusMessage ? (
        <div className={`rounded-md border p-3 text-sm ${paymentStatusMessage.type === "ok" ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700" : "border-rose-500/50 bg-rose-500/10 text-rose-700"}`}>
          {paymentStatusMessage.message}
        </div>
      ) : null}

      {seguimiento ? <EstadoPago key={seguimiento.factura} factura={seguimiento.factura} inicial={seguimiento.estado} /> : null}

      {transferencia ? (
        <div role="status" className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
          <Clock className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p className="font-semibold">Estamos revisando tu transferencia</p>
            <p className="break-words text-sm">
              {textoMonto(Number(transferencia.transferenciaMonto), transferencia.transferenciaMoneda ?? "HNL")} a {transferencia.transferenciaBanco}, referencia {transferencia.transferenciaReferencia}. Toma {PLAZO_DE_REVISION}. Tu plan se activa al confirmarla y te avisamos por correo; no transfieras de nuevo.
            </p>
          </div>
        </div>
      ) : null}

      <BillingClient
        conTarjeta={pagaditoActivo()}
        cuentas={cuentas}
        enRevision={Boolean(transferencia)}
        ahora={new Date().toISOString()}
        zona={zonaHorariaDePais(data.paisCodigo)}
        mensualActual={data.paquete ? Number(data.paquete.precio ?? 0) : null}
        fechaExpiracion={data.fechaExpiracion ? data.fechaExpiracion.toISOString() : null}
        paypalClientId={process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ?? process.env.PAYPAL_CLIENT_ID ?? ""}
        tenantSlug={data.slug}
        paqueteNombre={data.paquete?.nombre ?? "Sin paquete"}
        paqueteActualId={data.paqueteId ?? null}
        periodoPlanActual={periodoPlanActual}
        subscriptionStatus={subscriptionStatus}
        trialEndsAt={data.trialEndsAt ? data.trialEndsAt.toISOString() : null}
        proximoPago={data.proximoPago ? data.proximoPago.toISOString() : null}
        paquetesDisponibles={data.paquetesDisponibles.map((pkg) => ({
          id: pkg.id,
          nombre: pkg.nombre,
          descripcion: pkg.descripcion,
          maxUsuarios: pkg.maxUsuarios,
          precioMensual: Number(pkg.precio ?? 0),
          precioTrimestral: precioDelPeriodo(pkg, "trimestral"),
          precioSemestral: precioDelPeriodo(pkg, "semestral"),
          precioAnual: precioDelPeriodo(pkg, "anual"),
        }))}
        facturarNombre={latestInvoice?.facturarNombre ?? data.contactoNombre ?? ""}
        facturarCorreo={latestInvoice?.facturarCorreo ?? data.contactoCorreo ?? ""}
        facturarTelefono={latestInvoice?.facturarTelefono ?? data.telefono ?? ""}
        facturarTaxId={latestInvoice?.facturarTaxId ?? ""}
        facturarDireccion={latestInvoice?.facturarDireccion ?? ""}
        facturarCiudad={latestInvoice?.facturarCiudad ?? ""}
        facturarPais={latestInvoice?.facturarPais ?? data.paisCodigo ?? ""}
        facturarPostal={latestInvoice?.facturarPostal ?? ""}
      />

      <Card>
        <CardHeader><CardTitle>Historial</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2 text-sm">
            {data.tenantInvoices.map((invoice) => (
              <div key={invoice.id} className="rounded border p-2">
                <p>{invoice.periodoPlan} · USD {Number(invoice.total ?? invoice.monto).toFixed(2)} · {ESTADOS[invoice.estado] ?? invoice.estado}</p>
                <p className="text-xs text-muted-foreground">
                  {invoice.numeroFactura ?? "Sin número"} · {invoice.facturarNombre ?? "Sin nombre"} · {invoice.facturarCorreo ?? "Sin correo"}
                </p>
                {invoice.estado === "rechazada" && invoice.motivoRechazo ? <p className="mt-1 text-sm">Motivo: {invoice.motivoRechazo}</p> : null}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
