"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { ArrowLeft, DollarSign, Receipt } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cancelarFinanciamiento } from "../actions";
import type { FinanciamientoDetalle } from "../schema";
import { ESTADOS_FINANCIAMIENTO } from "../schema";
import { OrdenCobroFormModal } from "@/app/(protected)/ordenes-cobro/components/OrdenCobroFormModal";
import { useTenantCurrency } from "@/hooks/use-tenant-currency";
import { formatMoneyAmount } from "@/lib/currency-format";

interface FinanciamientoDetalleClientProps {
  financiamiento: FinanciamientoDetalle;
  puedeCobrar: boolean;
  puedeCancelar: boolean;
}

const getEstadoBadge = (estado: string) => {
  const info = ESTADOS_FINANCIAMIENTO.find((e) => e.value === estado);
  switch (estado) {
    case "ACTIVO":
      return (
        <Badge variant="outline" className="">
          {info?.label ?? estado}
        </Badge>
      );
    case "PAGADO":
      return (
        <Badge variant="outline" className="">
          {info?.label ?? estado}
        </Badge>
      );
    default:
      return <Badge variant="outline">{info?.label ?? estado}</Badge>;
  }
};

export function FinanciamientoDetalleClient({
  financiamiento,
  puedeCobrar,
  puedeCancelar,
}: FinanciamientoDetalleClientProps) {
  const router = useRouter();
  const currency = useTenantCurrency();
  const [ordenModalOpen, setOrdenModalOpen] = useState(false);

  const [confirmar, setConfirmar] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  const cancelar = async () => {
    setCancelando(true);
    try {
      const resultado = await cancelarFinanciamiento(financiamiento.id);
      if (!resultado.success) {
        toast.error(resultado.error);
        return;
      }
      toast.success("Financiamiento cancelado");
      setConfirmar(false);
      router.refresh();
    } catch {
      toast.error("No se pudo cancelar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setCancelando(false);
    }
  };

  const cuotas = financiamiento.cuotasLista ?? [];
  const totalPagado = financiamiento.totalPagado ?? financiamiento.anticipo;
  const montoFinanciado = financiamiento.montoTotal - financiamiento.anticipo;
  const interesMonto = montoFinanciado * (financiamiento.interes / 100);
  const totalConInteres = montoFinanciado + interesMonto;

  const porCobrar = puedeCobrar && financiamiento.estado !== "CANCELADO" && cuotas.some((cuota) => !cuota.pagada);

  const cancelable = puedeCancelar && financiamiento.estado === "ACTIVO" && cuotas.every((cuota) => !cuota.pagada);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/pagos?ver=financiamientos" aria-label="Volver a Financiamientos">
          <Button variant="ghost" size="icon">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold">
                {financiamiento.pacienteNombre}
              </h2>
              <p className="text-sm text-muted-foreground">
                Inicio: {format(financiamiento.fechaInicio, "PPP", { locale: es })}
              </p>
              {getEstadoBadge(financiamiento.estado)}
            </div>
            {porCobrar ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setOrdenModalOpen(true)}>
                  <Receipt className="h-4 w-4 mr-2" />
                  Generar orden de cobro
                </Button>
                <Button asChild variant="brand">
                  <Link href={`/pagos?financiamiento=${financiamiento.id}`}>
                    <DollarSign className="h-4 w-4 mr-2" />
                    Registrar pago
                  </Link>
                </Button>
              </div>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <div>
              <p className="text-sm text-muted-foreground">Monto total</p>
              <p className="font-mono font-medium">
                {formatMoneyAmount(financiamiento.montoTotal, currency)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Anticipo</p>
              <p className="font-mono font-medium">
                {formatMoneyAmount(financiamiento.anticipo, currency)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Saldo pendiente</p>
              <p className="font-mono font-medium text-amber-600">
                {formatMoneyAmount(financiamiento.saldo, currency)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total pagado</p>
              <p className="font-mono font-medium text-green-600">
                {formatMoneyAmount(totalPagado, currency)}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 border-t pt-4">
            <div>
              <p className="text-sm text-muted-foreground">Monto financiado</p>
              <p className="font-mono font-medium">
                {formatMoneyAmount(montoFinanciado, currency)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Plazo</p>
              <p className="font-mono font-medium">{financiamiento.cuotas} cuotas</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Interés</p>
              <p className="font-mono font-medium">
                {financiamiento.interes}% · {formatMoneyAmount(interesMonto, currency)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total con intereses</p>
              <p className="font-mono font-medium">
                {formatMoneyAmount(totalConInteres, currency)}
              </p>
            </div>
          </div>

          <h3 className="font-medium mb-2">Cuotas</h3>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Monto</TableHead>
                  <TableHead>Vencimiento</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cuotas.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{c.numero}</TableCell>
                    <TableCell className="font-mono">
                      {formatMoneyAmount(c.monto, currency)}
                    </TableCell>
                    <TableCell>
                      {format(c.fechaVencimiento, "PP", { locale: es })}
                    </TableCell>
                    <TableCell>
                      {c.pagada ? (
                        <Badge
                          variant="outline"
                          className="bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200"
                        >
                          Pagada
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="bg-slate-100 dark:bg-slate-900 dark:text-slate-200"
                        >
                          Pendiente
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {cancelable ? (
        <div className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">Si se creó con un error, cancélalo para poder hacer otro. Solo se puede mientras no tenga pagos.</p>
          <Button variant="outline" className="shrink-0 text-red-700 hover:text-red-700 dark:text-red-400 dark:hover:text-red-400" onClick={() => setConfirmar(true)}>
            Cancelar financiamiento
          </Button>
        </div>
      ) : null}

      <AlertDialog open={confirmar} onOpenChange={(open) => !cancelando && setConfirmar(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cancelar el financiamiento de {financiamiento.pacienteNombre}?</AlertDialogTitle>
            <AlertDialogDescription>
              Sus {financiamiento.cuotas} cuotas dejan de cobrarse y sus órdenes pendientes se anulan. El registro se conserva como cancelado y no se puede reactivar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelando}>No cancelar</AlertDialogCancel>
            <Button className="bg-red-700 text-white hover:bg-red-800" disabled={cancelando} onClick={cancelar}>
              {cancelando ? "Cancelando…" : "Sí, cancelar"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <OrdenCobroFormModal
        open={ordenModalOpen}
        onOpenChange={setOrdenModalOpen}
        pacienteId={financiamiento.pacienteId}
        financiamientoId={financiamiento.id}
        onSuccess={() => router.refresh()}
      />
    </div>
  );
}
