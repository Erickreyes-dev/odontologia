"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Controller, useFieldArray, useWatch, type UseFormReturn } from "react-hook-form";
import { Loader2, Minus, Plus, Trash2, X } from "lucide-react";
import { CurrencySymbol, Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { Consulta } from "../schema";
import { BuscarPopover } from "@/components/buscar-popover";
import type { ConsultaFormProps } from "./ConsultaForm";

export type OrdenActiva = { id: string; monto: number; estado: "PENDIENTE" | "PAGADA"; /** Lo que ya está en órdenes de esta consulta, sin contar cuotas. */ ordenado: number };

const NINGUNO = "none";

function AddButton({ children, ...props }: React.ComponentPropsWithRef<"button">) {
  return (
    <button
      type="button"
      {...props}
      className="flex min-h-9 items-center gap-2 rounded-md text-left text-sm font-medium text-cyan-700 hover:text-cyan-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 disabled:pointer-events-none disabled:opacity-50 dark:text-cyan-300 dark:hover:text-cyan-100"
    >
      <Plus className="size-4 shrink-0" aria-hidden />
      {children}
    </button>
  );
}

function Stepper({ value, max, label, onChange }: { value: number; max?: number; label: string; onChange: (value: number) => void }) {
  const button =
    "flex size-9 items-center justify-center hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600 disabled:opacity-40";
  return (
    <div role="group" aria-label={label} className="inline-flex items-center overflow-hidden rounded-md border">
      <button type="button" className={button} aria-label="Quitar uno" disabled={value <= 1} onClick={() => onChange(value - 1)}>
        <Minus className="size-4" />
      </button>
      <span aria-live="polite" className="w-8 text-center text-sm tabular-nums">
        {value}
      </span>
      <button type="button" className={button} aria-label="Agregar uno" disabled={max !== undefined && value >= max} onClick={() => onChange(value + 1)}>
        <Plus className="size-4" />
      </button>
    </div>
  );
}

function Linea({
  nombre,
  detalle,
  monto,
  abierta,
  onToggle,
  onRemove,
  children,
}: {
  nombre: string;
  detalle: ReactNode;
  monto: ReactNode;
  abierta: boolean;
  onToggle: () => void;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3 text-sm">
        <span className="min-w-0 font-medium">{nombre}</span>
        <span className="shrink-0 font-medium tabular-nums">{monto}</span>
      </div>
      <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <span>{detalle}</span>
        <button
          type="button"
          aria-expanded={abierta}
          aria-label={`${abierta ? "Cerrar" : "Cambiar"} ${nombre}`}
          onClick={onToggle}
          className="rounded px-1 py-1 font-medium text-foreground underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600"
        >
          {abierta ? "Listo" : "Cambiar"}
        </button>
      </div>
      {abierta ? (
        <div className="mt-2 flex items-end gap-2">
          {children}
          <Button type="button" variant="ghost" size="icon" className="ml-auto" aria-label={`Quitar ${nombre}`} onClick={onRemove}>
            <Trash2 className="text-red-600 dark:text-red-400" />
          </Button>
        </div>
      ) : null}
    </li>
  );
}

export function CuentaConsulta({
  form,
  consulta,
  servicios,
  productos,
  seguimientos,
  financiamientos,
  promociones,
  orden,
  puedeCobrar,
  busy,
  onGuardar,
  onFinalizar,
  fecha,
}: Pick<ConsultaFormProps, "consulta" | "servicios" | "productos" | "seguimientos" | "financiamientos" | "promociones" | "puedeCobrar"> & {
  form: UseFormReturn<Consulta>;
  orden: OrdenActiva | null;
  busy: "guardar" | "finalizar" | null;
  onGuardar: () => void;
  onFinalizar: () => void;
  fecha: ReactNode;
}) {
  const { control, setValue, getValues } = form;
  const lineasServicio = useFieldArray({ control, name: "servicios", keyName: "key" });
  const lineasProducto = useFieldArray({ control, name: "productos", keyName: "key" });

  const serviciosWatch = useWatch({ control, name: "servicios" }) ?? [];
  const productosWatch = useWatch({ control, name: "productos" }) ?? [];
  const seguimientoId = useWatch({ control, name: "seguimientoId" });
  const financiamientoId = useWatch({ control, name: "financiamientoId" });
  const promocionId = useWatch({ control, name: "promocionId" });
  const descuento = Number(useWatch({ control, name: "descuento" }) ?? 0);

  const [lineaAbierta, setLineaAbierta] = useState<string | null>(null);
  const [cambiarEtapa, setCambiarEtapa] = useState(false);
  const [verDescuento, setVerDescuento] = useState(Boolean(promocionId) || descuento > 0);
  const [otraOrden, setOtraOrden] = useState(false);

  // ---- Catálogos
  const nombreServicio = (id: string, guardado?: string) => servicios.find((item) => item.id === id)?.nombre ?? guardado ?? "Servicio";
  const productoDe = (id: string) => productos.find((item) => item.id === id);
  // El inventario ya descontó lo que esta consulta tenía guardado, así que sigue disponible para ella.
  const disponible = (id: string) =>
    (productoDe(id)?.stock ?? 0) +
    (consulta?.productos ?? []).reduce((total, item) => total + (item.productoId === id ? item.cantidad : 0), 0);
  const cuotaDe = (id: string) => financiamientos.find((item) => item.id === id)?.cuotasLista?.find((cuota) => !cuota.pagada);
  const conCuota = financiamientos.filter((item) => cuotaDe(item.id) || item.id === financiamientoId);

  // ---- Totales. Son los mismos pasos que `finalizarConsulta`, para que se cobre lo que se ve.
  const totalServicios = serviciosWatch.reduce((total, item) => total + (item.precioAplicado || 0) * (item.cantidad || 0), 0);
  const totalProductos = productosWatch.reduce((total, item) => {
    const producto = productoDe(item.productoId);
    return producto?.tipo === "VENTA" ? total + (producto.precioVenta ?? 0) * (item.cantidad || 0) : total;
  }, 0);
  const promocion = promociones.find((item) => item.id === promocionId);
  const subtotal = (promocion ? promocion.precioPromocional : totalServicios) + totalProductos;
  const montoDescuento = subtotal * (descuento / 100);
  const cuota = financiamientoId ? cuotaDe(financiamientoId) : undefined;
  const total = financiamientoId ? (cuota?.monto ?? 0) : Math.max(subtotal - montoDescuento, 0);
  const hayLineas = lineasServicio.fields.length + lineasProducto.fields.length > 0;

  // ---- Acciones
  const dirty = { shouldDirty: true, shouldValidate: true } as const;

  const agregarServicio = (id: string) => {
    const index = getValues("servicios")?.findIndex((item) => item.servicioId === id) ?? -1;
    if (index >= 0) {
      setValue(`servicios.${index}.cantidad`, (getValues(`servicios.${index}.cantidad`) || 0) + 1, dirty);
      return;
    }
    const servicio = servicios.find((item) => item.id === id);
    if (servicio) {
      lineasServicio.append({ servicioId: id, precioAplicado: servicio.precioBase, cantidad: 1, servicioNombre: servicio.nombre }, { shouldFocus: false });
    }
  };

  const agregarProducto = (id: string) => {
    const index = getValues("productos")?.findIndex((item) => item.productoId === id) ?? -1;
    if (index >= 0) {
      const cantidad = (getValues(`productos.${index}.cantidad`) || 0) + 1;
      setValue(`productos.${index}.cantidad`, Math.min(cantidad, disponible(id)), dirty);
      return;
    }
    lineasProducto.append({ productoId: id, cantidad: 1, productoNombre: productoDe(id)?.nombre }, { shouldFocus: false });
  };

  const elegirEtapa = (id: string) => {
    const seguimiento = seguimientos.find((item) => item.id === id);
    setValue("seguimientoId", seguimiento?.id ?? null, dirty);
    setCambiarEtapa(false);
    if (!seguimiento?.servicios?.length) return;
    const delPlan = seguimiento.servicios.map(({ servicioId, precioAplicado, cantidad, servicioNombre }) => ({ servicioId, precioAplicado, cantidad, servicioNombre }));
    const extras = (getValues("servicios") ?? []).filter((item) => !delPlan.some((plan) => plan.servicioId === item.servicioId));
    lineasServicio.replace([...delPlan, ...extras]);
  };

  const elegirPromocion = (id: string) => {
    const elegida = promociones.find((item) => item.id === id);
    setValue("promocionId", elegida?.id ?? null, dirty);
    if (!elegida) return;
    lineasServicio.replace(
      elegida.servicios.map((item) => ({
        servicioId: item.servicioId,
        cantidad: item.cantidad || 1,
        precioAplicado: item.precioAplicado ?? servicios.find((servicio) => servicio.id === item.servicioId)?.precioBase ?? 0,
        servicioNombre: item.servicioNombre,
      })),
    );
  };

  const quitarDescuento = () => {
    setValue("promocionId", null, dirty);
    setValue("descuento", 0, dirty);
    setVerDescuento(false);
  };

  // ---- Plan de tratamiento
  const etapa = seguimientos.find((item) => item.id === seguimientoId);
  const planes = Array.from(new Set(seguimientos.map((item) => item.planNombre || "Plan sin nombre")));
  const selectorEtapa = (
    <Select value={etapa?.id ?? NINGUNO} onValueChange={elegirEtapa}>
      <SelectTrigger aria-label="Etapa del plan" className="mt-2 bg-background">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NINGUNO}>Sin plan</SelectItem>
        {planes.map((plan) => (
          <SelectGroup key={plan}>
            <SelectLabel>{plan}</SelectLabel>
            {seguimientos
              .filter((item) => (item.planNombre || "Plan sin nombre") === plan)
              .map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.etapaNombre || "Etapa"}
                </SelectItem>
              ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );

  const finalizarPrimero = !orden || otraOrden;
  // Una orden nueva cobra solo lo que se agregó después de la anterior. Con financiamiento cobra la cuota.
  const porCobrar = financiamientoId ? total : Math.round((total - (orden?.ordenado ?? 0)) * 100) / 100;
  // Al finalizar, la orden aparece mientras los archivos aún se suben: el botón visible debe decir que sigue trabajando.
  const guardando = busy === "guardar" || (busy !== null && !finalizarPrimero);

  return (
    <aside
      aria-labelledby="cuenta-titulo"
      className="flex flex-col rounded-xl border bg-background p-4 xl:sticky xl:top-4 xl:max-h-[calc(100svh-10.5rem)] xl:min-h-[min(44rem,calc(100svh-10.5rem))]"
    >
      <h2 id="cuenta-titulo" className="font-semibold">
        Cuenta de la consulta
      </h2>

      <div className="-mx-4 min-h-0 flex-1 px-4 xl:overflow-y-auto">
        {etapa || (seguimientoId && !etapa) || cambiarEtapa ? (
          <div className="mt-3 rounded-lg bg-cyan-50 p-3 text-sm text-cyan-950 dark:bg-cyan-950/50 dark:text-cyan-50">
            {etapa ? (
              <>
                <p className="font-semibold">{etapa.planNombre || "Plan"}</p>
                <p>
                  {etapa.etapaNombre || "Etapa"}, agregada del plan.{" "}
                  {cambiarEtapa ? null : (
                    <button type="button" onClick={() => setCambiarEtapa(true)} className="rounded py-1 font-medium underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600">
                      Cambiar
                    </button>
                  )}
                </p>
              </>
            ) : seguimientoId ? (
              <p>Esta consulta ya completó una etapa del plan de tratamiento.</p>
            ) : (
              <p className="font-semibold">Etapa del plan</p>
            )}
            {cambiarEtapa ? selectorEtapa : null}
          </div>
        ) : null}

        {hayLineas ? (
          <ul className="divide-y border-b">
            {lineasServicio.fields.map((linea, index) => {
              const actual = serviciosWatch[index] ?? linea;
              const nombre = nombreServicio(actual.servicioId, actual.servicioNombre);
              return (
                <Linea
                  key={linea.key}
                  nombre={nombre}
                  detalle={`Cantidad ${actual.cantidad}`}
                  monto={<Money value={(actual.precioAplicado || 0) * (actual.cantidad || 0)} />}
                  abierta={lineaAbierta === linea.key}
                  onToggle={() => setLineaAbierta((prev) => (prev === linea.key ? null : linea.key))}
                  onRemove={() => lineasServicio.remove(index)}
                >
                  <Stepper
                    label={`Cantidad de ${nombre}`}
                    value={actual.cantidad || 1}
                    onChange={(cantidad) => setValue(`servicios.${index}.cantidad`, cantidad, dirty)}
                  />
                  <Controller
                    name={`servicios.${index}.precioAplicado`}
                    control={control}
                    render={({ field }) => (
                      <div className="relative w-32">
                        <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-muted-foreground">
                          <CurrencySymbol />
                        </span>
                        <Input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          aria-label={`Precio de ${nombre}`}
                          className="pl-9 tabular-nums"
                          name={field.name}
                          ref={field.ref}
                          onBlur={field.onBlur}
                          value={field.value ?? ""}
                          onFocus={(event) => event.target.select()}
                          onChange={(event) => field.onChange(Math.max(0, parseFloat(event.target.value) || 0))}
                        />
                      </div>
                    )}
                  />
                </Linea>
              );
            })}
            {lineasProducto.fields.map((linea, index) => {
              const actual = productosWatch[index] ?? linea;
              const producto = productoDe(actual.productoId);
              const nombre = producto?.nombre ?? actual.productoNombre ?? "Producto";
              const max = Math.max(1, disponible(actual.productoId));
              return (
                <Linea
                  key={linea.key}
                  nombre={nombre}
                  detalle={`Cantidad ${actual.cantidad}`}
                  monto={
                    producto?.tipo === "VENTA" ? (
                      <Money value={(producto.precioVenta ?? 0) * (actual.cantidad || 0)} />
                    ) : (
                      <span className="font-normal text-muted-foreground">No se cobra</span>
                    )
                  }
                  abierta={lineaAbierta === linea.key}
                  onToggle={() => setLineaAbierta((prev) => (prev === linea.key ? null : linea.key))}
                  onRemove={() => lineasProducto.remove(index)}
                >
                  <Stepper
                    label={`Cantidad de ${nombre}`}
                    value={actual.cantidad || 1}
                    max={max}
                    onChange={(cantidad) => setValue(`productos.${index}.cantidad`, cantidad, dirty)}
                  />
                  <span className="self-center text-[13px] text-muted-foreground">
                    Hay {disponible(actual.productoId)}
                    {producto?.unidad ? ` ${producto.unidad}` : ""}
                  </span>
                </Linea>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 border-b pb-3 text-sm text-muted-foreground">Agrega lo que hiciste hoy para calcular el total.</p>
        )}

        <div className="flex flex-col items-start py-2">
          <BuscarPopover
            placeholder="Buscar servicio"
            emptyText={servicios.length ? "Sin resultados" : "Todavía no hay servicios en el catálogo."}
            items={servicios.map((item) => ({ id: item.id, label: item.nombre, detail: <Money value={item.precioBase} /> }))}
            onPick={agregarServicio}
            trigger={<AddButton>Agregar servicio</AddButton>}
          />
          <BuscarPopover
            placeholder="Buscar producto"
            emptyText={productos.length ? "Sin resultados" : "Todavía no hay productos en el inventario."}
            items={productos.map((item) => {
              const usado = productosWatch.reduce((suma, linea) => suma + (linea.productoId === item.id ? linea.cantidad : 0), 0);
              const queda = disponible(item.id) - usado;
              return { id: item.id, label: item.nombre, detail: queda > 0 ? `Hay ${queda}` : "Agotado", disabled: queda <= 0 };
            })}
            onPick={agregarProducto}
            trigger={<AddButton>Agregar producto</AddButton>}
          />
          {seguimientos.length && !seguimientoId && !cambiarEtapa ? (
            <AddButton onClick={() => setCambiarEtapa(true)}>Usar una etapa del plan</AddButton>
          ) : null}
          {!verDescuento && !financiamientoId ? (
            <AddButton onClick={() => setVerDescuento(true)}>
              {promociones.length ? "Aplicar descuento o promoción" : "Aplicar descuento"}
            </AddButton>
          ) : null}
          {conCuota.length && !financiamientoId ? (
            <AddButton onClick={() => setValue("financiamientoId", conCuota[0].id, dirty)}>Cobrar una cuota</AddButton>
          ) : null}
        </div>

        {verDescuento && !financiamientoId ? (
          <div className="mb-3 space-y-3 rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">{promociones.length ? "Descuento o promoción" : "Descuento"}</p>
              <Button type="button" variant="ghost" size="icon" className="-my-2 -mr-2" aria-label="Quitar descuento" onClick={quitarDescuento}>
                <X />
              </Button>
            </div>
            {promociones.length ? (
              <Select value={promocionId ?? NINGUNO} onValueChange={elegirPromocion}>
                <SelectTrigger aria-label="Promoción">
                  <SelectValue>{promocion?.nombre ?? "Sin promoción"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NINGUNO}>Sin promoción</SelectItem>
                  {promociones.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.nombre} · <Money value={item.precioPromocional} />
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <Controller
              name="descuento"
              control={control}
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Label htmlFor="descuento" className="font-normal">
                    Descuento
                  </Label>
                  <Input
                    id="descuento"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    step="0.01"
                    className="ml-auto w-24 text-right tabular-nums"
                    value={field.value ?? 0}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => field.onChange(Math.min(100, Math.max(0, Number(event.target.value || 0))))}
                  />
                  <span className="text-sm">%</span>
                </div>
              )}
            />
          </div>
        ) : null}

        {financiamientoId ? (
          <div className="mb-3 space-y-2 rounded-lg border p-3 text-sm">
            <div className="flex items-center justify-between">
              <p className="font-medium">{cuota ? `Cuota ${cuota.numero}` : "Cuota"}</p>
              <Button type="button" variant="ghost" size="icon" className="-my-2 -mr-2" aria-label="No cobrar cuota" onClick={() => setValue("financiamientoId", null, dirty)}>
                <X />
              </Button>
            </div>
            {conCuota.length > 1 ? (
              <Select value={financiamientoId} onValueChange={(id) => setValue("financiamientoId", id, dirty)}>
                <SelectTrigger aria-label="Financiamiento">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {conCuota.map((item) => {
                    const siguiente = cuotaDe(item.id);
                    return (
                      <SelectItem key={item.id} value={item.id}>
                        Fin. #{item.id.slice(0, 8)}
                        {siguiente ? (
                          <>
                            {" "}
                            · cuota {siguiente.numero} · <Money value={siguiente.monto} />
                          </>
                        ) : null}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            ) : null}
            <p className="text-muted-foreground">
              {cuota
                ? "Se cobra solo la cuota. Los servicios quedan registrados, pero no se suman."
                : "Este financiamiento no tiene cuotas pendientes."}
            </p>
          </div>
        ) : null}
      </div>

      <div className="border-t pt-3">
        {!financiamientoId && (promocion || descuento > 0) ? (
          <dl className="mb-2 space-y-1 text-sm text-muted-foreground">
            {promocion ? (
              <div className="flex justify-between gap-3">
                <dt className="min-w-0 truncate">{promocion.nombre}</dt>
                <dd className="shrink-0 tabular-nums">
                  <Money value={promocion.precioPromocional} />
                </dd>
              </div>
            ) : null}
            {promocion && totalProductos > 0 ? (
              <div className="flex justify-between gap-3">
                <dt>Productos</dt>
                <dd className="tabular-nums">
                  <Money value={totalProductos} />
                </dd>
              </div>
            ) : null}
            {descuento > 0 ? (
              <div className="flex justify-between gap-3">
                <dt>Descuento {descuento} %</dt>
                <dd className="tabular-nums">
                  −<Money value={montoDescuento} />
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        <div className="flex items-baseline justify-between gap-3">
          <span className="font-semibold">Total</span>
          <output aria-live="polite" className="font-[family-name:var(--font-landing)] text-[1.75rem] font-bold leading-9 tracking-tight tabular-nums">
            <Money value={total} />
          </output>
        </div>

        {orden ? (
          <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
            Esta consulta ya tiene una orden de cobro {orden.estado === "PAGADA" ? "pagada" : "pendiente"} por <Money value={orden.monto} />.
            Guardar cambios no la modifica.{" "}
            {puedeCobrar ? (
              <Link href={orden.estado === "PAGADA" ? "/pagos?ver=pagos" : `/pagos?orden=${orden.id}`} className="font-medium underline underline-offset-2">
                {orden.estado === "PAGADA" ? "Ver pagos" : "Cobrar"}
              </Link>
            ) : null}
          </p>
        ) : null}

        <div className="mt-3 flex flex-col gap-2">
          {finalizarPrimero ? (
            <>
              <Button
                type="button"
                onClick={onFinalizar}
                disabled={busy !== null || porCobrar <= 0}
                className="h-12 w-full whitespace-normal bg-cyan-700 text-[15px] font-semibold text-white hover:bg-cyan-800 focus-visible:ring-2 focus-visible:ring-cyan-600 focus-visible:ring-offset-2 dark:bg-cyan-400 dark:text-slate-950 dark:hover:bg-cyan-300"
              >
                {busy === "finalizar" ? <Loader2 className="animate-spin" /> : null}
                {busy === "finalizar" ? "Finalizando..." : otraOrden ? "Crear otra orden de cobro" : puedeCobrar ? "Finalizar y cobrar" : "Finalizar y enviar a cobro"}
              </Button>
              {porCobrar <= 0 ? (
                <p className="text-center text-[13px] text-muted-foreground">{total > 0 ? "Todo ya está en una orden de cobro. Agrega un servicio para cobrarlo aparte." : "Agrega un servicio para poder cobrar."}</p>
              ) : orden && !financiamientoId ? (
                <p className="text-center text-[13px] text-muted-foreground">La nueva orden será por <Money value={porCobrar} />, lo que falta cobrar.</p>
              ) : null}
            </>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={onGuardar}
            disabled={busy !== null}
            className={cn(
              "h-11 w-full",
              !finalizarPrimero &&
                "h-12 border-transparent bg-cyan-700 text-[15px] font-semibold text-white hover:bg-cyan-800 hover:text-white dark:bg-cyan-400 dark:text-slate-950 dark:hover:bg-cyan-300 dark:hover:text-slate-950",
            )}
          >
            {guardando ? <Loader2 className="animate-spin" /> : null}
            {guardando ? "Guardando..." : orden || consulta ? "Guardar cambios" : "Guardar y seguir después"}
          </Button>
          {orden && !otraOrden && total > 0 ? (
            <button
              type="button"
              onClick={() => setOtraOrden(true)}
              className="min-h-9 rounded text-[13px] text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600"
            >
              Necesito otra orden de cobro
            </button>
          ) : null}
        </div>

        {fecha}
      </div>
    </aside>
  );
}
