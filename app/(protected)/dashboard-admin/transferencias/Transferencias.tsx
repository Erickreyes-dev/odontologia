"use client";

import { FileText, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { BANCOS, PLAZO_DE_REVISION, TIPOS_DE_CUENTA } from "@/lib/bancos";
import type { Resultado } from "@/lib/errores-accion";
import { textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import { dolares } from "../../tenants/clinicas-tipos";
import { SUBTITULO, TITULO } from "../components/PaginaSitio";
import { cambiarEstadoCuenta, confirmarTransferencia, guardarCuenta, rechazarTransferencia, type CuentaGuardada, type TransferenciaPendiente } from "./actions";
import { cuentaSchema, motivoSchema, type CuentaInput } from "./schema";

const SIN_CONEXION = "No se pudo completar. Revisa tu conexión e intenta de nuevo.";

type Abierto = { tipo: "confirmar" | "rechazar"; pago: TransferenciaPendiente } | { tipo: "cuenta"; cuenta: CuentaGuardada | null };

export function Transferencias({ pendientes, cuentas }: { pendientes: TransferenciaPendiente[]; cuentas: CuentaGuardada[] }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<Abierto | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const hacer = async (accion: () => Promise<Resultado>, exito: string) => {
    setOcupado(true);
    try {
      const resultado = await accion();
      if (!resultado.success) return void toast.error(resultado.error);
      toast.success(exito);
      setAbierto(null);
      router.refresh();
    } catch {
      toast.error(SIN_CONEXION);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <>
      <h1 className={TITULO}>Transferencias</h1>
      <p className="mt-1 text-sm text-muted-foreground">A la clínica se le dice que la revisión toma {PLAZO_DE_REVISION}.</p>

      <section className="mt-4 overflow-hidden rounded-xl border bg-background">
        <h2 className={cn(SUBTITULO, "px-5 pb-2 pt-4")}>Por revisar</h2>
        {pendientes.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted-foreground">No hay transferencias por revisar.</p>
        ) : (
          <ul className="divide-y border-t">
            {pendientes.map((pago) => (
              <li key={pago.id} className="flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4">
                <div className="min-w-0 flex-1 basis-56">
                  <Link data-no-auto-translate="true" href={`/tenants/${pago.clinicaId}`} className="break-words text-[15px] font-semibold underline-offset-4 hover:underline">{pago.clinica}</Link>
                  <p className="text-sm text-muted-foreground">{pago.esNueva ? "Clínica nueva, " : ""}plan {pago.plan}</p>
                  <p data-no-auto-translate="true" className="break-words text-sm text-muted-foreground">{pago.nombre}{pago.correo ? `, ${pago.correo}` : ""}</p>
                </div>
                <div className="min-w-0 basis-56">
                  <p className="text-lg font-semibold tabular-nums">{pago.monto}</p>
                  <p data-no-auto-translate="true" className="break-all text-[15px]">{pago.banco}, ref. <span className="font-medium">{pago.referencia}</span></p>
                  <p className="text-sm text-muted-foreground">Enviada el {textoDia(pago.dia, "EEEE d 'de' MMMM")}</p>
                  {pago.conComprobante ? <VerComprobante id={pago.id} /> : null}
                </div>
                <div className="flex w-full gap-2 sm:w-auto">
                  <Button type="button" variant="outline" className="h-11 flex-1" onClick={() => setAbierto({ tipo: "rechazar", pago })}>No llegó</Button>
                  <Button type="button" variant="brand" className="h-11 flex-1" onClick={() => setAbierto({ tipo: "confirmar", pago })}>Confirmar pago</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-4 overflow-hidden rounded-xl border bg-background">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-4">
          <div>
            <h2 className={SUBTITULO}>Tus cuentas</h2>
            <p className="text-sm text-muted-foreground">Las ve quien va a pagar un plan. Sin ninguna activa, no se ofrece transferir.</p>
          </div>
          <Button type="button" variant="outline" className="h-11" onClick={() => setAbierto({ tipo: "cuenta", cuenta: null })}><Plus aria-hidden /> Agregar cuenta</Button>
        </div>
        {cuentas.length ? (
          <ul className="divide-y border-t">
            {cuentas.map((cuenta) => (
              <li key={cuenta.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
                <div className={cn("min-w-0 flex-1 basis-56", !cuenta.activa && "text-muted-foreground")}>
                  <p data-no-auto-translate="true" className="text-[15px] font-semibold">{cuenta.banco} <span className="break-all font-normal tabular-nums">{cuenta.numero}</span></p>
                  <p className="text-sm text-muted-foreground">
                    {TIPOS_DE_CUENTA[cuenta.tipo]} en {cuenta.moneda === "HNL" ? `lempiras, a L ${cuenta.tasa?.toFixed(2)} por dólar` : "dólares"}{cuenta.activa ? "" : ". Oculta"}
                  </p>
                  <p data-no-auto-translate="true" className="break-words text-sm text-muted-foreground">{cuenta.titular}</p>
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" className="h-11" disabled={ocupado} onClick={() => hacer(() => cambiarEstadoCuenta(cuenta.id, !cuenta.activa), cuenta.activa ? "Cuenta oculta" : "Cuenta visible")}>{cuenta.activa ? "Ocultar" : "Mostrar"}</Button>
                  <Button type="button" variant="outline" className="h-11" onClick={() => setAbierto({ tipo: "cuenta", cuenta })}>Editar</Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <Dialog open={abierto !== null} onOpenChange={(open) => !open && !ocupado && setAbierto(null)}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
          {abierto?.tipo === "confirmar" ? (
            <>
              <DialogHeader>
                <DialogTitle>¿Ya viste el dinero en tu cuenta?</DialogTitle>
                <DialogDescription>
                  Busca {abierto.pago.monto} en {abierto.pago.banco} con la referencia {abierto.pago.referencia}. Al confirmar se activa el plan de {abierto.pago.clinica} por {dolares(abierto.pago.dolares)} y se le avisa por correo.
                </DialogDescription>
              </DialogHeader>
              {abierto.pago.conComprobante ? <VerComprobante id={abierto.pago.id} /> : null}
              <Button type="button" variant="brand" className="h-11" disabled={ocupado} onClick={() => hacer(() => confirmarTransferencia(abierto.pago.id), "Pago confirmado y plan activado")}>{ocupado ? "Confirmando…" : "Sí, activar el plan"}</Button>
            </>
          ) : null}
          {abierto?.tipo === "rechazar" ? <FormularioRechazo pago={abierto.pago} ocupado={ocupado} onEnviar={(motivo) => hacer(() => rechazarTransferencia(abierto.pago.id, motivo), "Transferencia rechazada")} /> : null}
          {abierto?.tipo === "cuenta" ? <FormularioCuenta cuenta={abierto.cuenta} ocupado={ocupado} onEnviar={(datos) => hacer(() => guardarCuenta(abierto.cuenta?.id ?? null, datos), "Cuenta guardada")} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

const VerComprobante = ({ id }: { id: string }) => (
  <a href={`/api/comprobantes/${id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-cyan-800 underline-offset-4 hover:underline dark:text-cyan-300">
    <FileText className="size-4" aria-hidden />Ver comprobante
  </a>
);

const MensajeDeError = ({ children }: { children: string }) => (children ? <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{children}</p> : null);

function FormularioRechazo({ pago, ocupado, onEnviar }: { pago: TransferenciaPendiente; ocupado: boolean; onEnviar: (motivo: string) => void }) {
  const [error, setError] = useState("");
  const enviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const motivo = motivoSchema.safeParse(String(new FormData(evento.currentTarget).get("motivo") ?? ""));
    if (!motivo.success) return setError(motivo.error.issues[0].message);
    onEnviar(motivo.data);
  };
  return (
    <form onSubmit={enviar} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>La transferencia no llegó</DialogTitle>
        <DialogDescription>{pago.clinica} recibirá el motivo por correo y podrá intentarlo de nuevo.</DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5">
        <Label htmlFor="motivo">Motivo</Label>
        <Input id="motivo" name="motivo" className="h-11" maxLength={200} defaultValue="No encontramos una transferencia con ese número de referencia." />
      </div>
      <MensajeDeError>{error}</MensajeDeError>
      <Button type="submit" variant="destructive" className="h-11 w-full" disabled={ocupado}>{ocupado ? "Enviando…" : "Rechazar y avisar"}</Button>
    </form>
  );
}

function FormularioCuenta({ cuenta, ocupado, onEnviar }: { cuenta: CuentaGuardada | null; ocupado: boolean; onEnviar: (datos: CuentaInput) => void }) {
  const [moneda, setMoneda] = useState<string>(cuenta?.moneda ?? "HNL");
  const [error, setError] = useState("");
  const enviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const campos = new FormData(evento.currentTarget);
    const texto = (campo: string) => String(campos.get(campo) ?? "").trim();
    const datos = cuentaSchema.safeParse({ banco: texto("banco"), titular: texto("titular"), numero: texto("numero"), tipo: texto("tipo"), moneda, tasa: texto("tasa") ? Number(texto("tasa")) : null });
    if (!datos.success) return setError(datos.error.issues[0].message);
    setError("");
    onEnviar(datos.data);
  };
  return (
    <form onSubmit={enviar} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{cuenta ? "Editar cuenta" : "Agregar cuenta"}</DialogTitle>
        <DialogDescription>Revisa bien el número: ahí van a transferir las clínicas.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="cuenta-banco">Banco</Label>
          <NativeSelect id="cuenta-banco" name="banco" defaultValue={cuenta?.banco}>{BANCOS.map((banco) => <option key={banco}>{banco}</option>)}</NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cuenta-tipo">Tipo</Label>
          <NativeSelect id="cuenta-tipo" name="tipo" defaultValue={cuenta?.tipo}>{Object.entries(TIPOS_DE_CUENTA).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}</NativeSelect>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="cuenta-numero">Número de cuenta</Label>
          <Input id="cuenta-numero" name="numero" className="h-11" inputMode="numeric" maxLength={30} autoComplete="off" defaultValue={cuenta?.numero} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="cuenta-titular">A nombre de</Label>
          <Input id="cuenta-titular" name="titular" className="h-11" maxLength={120} autoComplete="off" defaultValue={cuenta?.titular} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cuenta-moneda">Moneda de la cuenta</Label>
          <NativeSelect id="cuenta-moneda" value={moneda} onChange={(evento) => setMoneda(evento.target.value)}><option value="HNL">Lempiras</option><option value="USD">Dólares</option></NativeSelect>
        </div>
        {moneda === "HNL" ? (
          <div className="space-y-1.5">
            <Label htmlFor="cuenta-tasa">Lempiras por dólar</Label>
            <Input id="cuenta-tasa" name="tasa" type="number" inputMode="decimal" min={15} max={60} step="0.01" className="h-11" defaultValue={cuenta?.tasa ?? ""} />
          </div>
        ) : null}
      </div>
      {moneda === "HNL" ? <p className="text-sm text-muted-foreground">Tus planes cuestan en dólares. Con esta tasa se calcula cuántos lempiras te transfieren; actualízala cuando cambie.</p> : null}
      <MensajeDeError>{error}</MensajeDeError>
      <Button type="submit" variant="brand" className="h-11 w-full" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar cuenta"}</Button>
    </form>
  );
}
