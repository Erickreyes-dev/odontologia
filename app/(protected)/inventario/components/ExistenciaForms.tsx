"use client";

import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { BotonesPanel, CampoPanel, useAccion } from "@/components/catalogo";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ajustarExistencia, recalcularExistencia } from "../actions";
import { AjusteSchema, RecalculoSchema, type AjusteDatos, type ProductoFila, type RecalculoDatos } from "../schema";

const TIPOS = [
  { valor: "entrada", nombre: "Entró", pregunta: "¿Cuánto entró?" },
  { valor: "salida", nombre: "Salió", pregunta: "¿Cuánto salió?" },
  { valor: "conteo", nombre: "Lo conté", pregunta: "¿Cuánto hay?" },
] as const;

export function AjusteForm({ producto, puedeVerGastos, onCerrar }: { producto: ProductoFila; puedeVerGastos: boolean; onCerrar: () => void }) {
  const { ocupado, ejecutar } = useAccion();
  const form = useForm<AjusteDatos>({ resolver: zodResolver(AjusteSchema), defaultValues: { tipo: "entrada", motivo: "" } });
  const errores = form.formState.errors;
  const [tipo, cantidad] = form.watch(["tipo", "cantidad"]);
  const quedan = Number.isFinite(cantidad) ? (tipo === "conteo" ? cantidad : tipo === "entrada" ? producto.stock + cantidad : producto.stock - cantidad) : null;

  const guardar = form.handleSubmit(async (datos) => {
    if (datos.tipo === "salida" && datos.cantidad > producto.stock) {
      form.setError("cantidad", { message: `Solo quedan ${producto.stock}` });
      return;
    }
    if (await ejecutar(() => ajustarExistencia(producto.id, datos), "Existencia actualizada")) onCerrar();
  });

  return (
    <form onSubmit={guardar} noValidate className="flex flex-1 flex-col gap-5">
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Qué pasó</legend>
        <div className="grid grid-cols-3 gap-2">
          {TIPOS.map(({ valor, nombre }) => (
            <label
              key={valor}
              className={cn(
                "flex h-11 cursor-pointer items-center justify-center rounded-md border text-sm font-medium has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cyan-600",
                tipo === valor && "border-cyan-700 bg-cyan-50 text-cyan-950 ring-1 ring-cyan-700 dark:border-cyan-400 dark:bg-cyan-950 dark:text-cyan-50 dark:ring-cyan-400",
              )}
            >
              <input type="radio" value={valor} className="sr-only" {...form.register("tipo")} />
              {nombre}
            </label>
          ))}
        </div>
      </fieldset>
      <CampoPanel id="ajuste-cantidad" etiqueta={TIPOS.find((opcion) => opcion.valor === tipo)?.pregunta ?? ""} error={errores.cantidad?.message}>
        <div className="relative">
          <Input id="ajuste-cantidad" type="number" inputMode="numeric" min={0} className="h-12 pr-24 text-lg font-semibold tabular-nums md:text-lg" aria-invalid={Boolean(errores.cantidad)} {...form.register("cantidad", { valueAsNumber: true })} />
          <span data-no-auto-translate="true" className="pointer-events-none absolute right-3 top-1/2 max-w-20 -translate-y-1/2 truncate text-sm text-muted-foreground">{producto.unidad}</span>
        </div>
      </CampoPanel>
      <dl className="flex items-end gap-8 rounded-lg bg-slate-100 p-4 dark:bg-slate-900">
        <div>
          <dt className="text-sm text-muted-foreground">Tienes</dt>
          <dd className="text-xl font-semibold tabular-nums">{producto.stock}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Quedarán</dt>
          <dd aria-live="polite" className={cn("font-[family-name:var(--font-landing)] text-[1.75rem] font-bold leading-8 tabular-nums", quedan !== null && quedan < 0 && "text-red-700 dark:text-red-400")}>{quedan ?? "—"}</dd>
        </div>
      </dl>
      <CampoPanel id="ajuste-motivo" etiqueta="Motivo (opcional)" ayuda="Queda anotado en la bitácora con tu nombre." error={errores.motivo?.message}>
        <Input id="ajuste-motivo" className="h-11" placeholder={tipo === "salida" ? "Se venció" : tipo === "entrada" ? "Donación" : "Conteo del mes"} {...form.register("motivo")} />
      </CampoPanel>
      {tipo === "entrada" ? (
        <p className="text-sm text-muted-foreground">
          Si lo compraste, {puedeVerGastos ? <Link href="/contabilidad/egresos" className="font-medium text-cyan-800 underline underline-offset-2 dark:text-cyan-300">regístralo en Egresos</Link> : "pide que lo registren en Egresos"}: ahí queda el gasto y la existencia sube sola.
        </p>
      ) : null}
      <BotonesPanel guardar="Guardar" ocupado={ocupado} onCancelar={onCerrar} />
    </form>
  );
}

export function RecalculoForm({ producto, hoy, onCerrar }: { producto: ProductoFila; hoy: string; onCerrar: () => void }) {
  const { ocupado, ejecutar } = useAccion();
  const form = useForm<RecalculoDatos>({ resolver: zodResolver(RecalculoSchema), defaultValues: { desde: `${hoy.slice(0, 8)}01`, hasta: hoy } });
  const errores = form.formState.errors;

  const guardar = form.handleSubmit(async (datos) => {
    if (await ejecutar(() => recalcularExistencia(producto.id, datos), "Existencia recalculada")) onCerrar();
  });

  return (
    <form onSubmit={guardar} noValidate className="flex flex-1 flex-col gap-5">
      <p className="text-sm">
        Dinos cuánto había el primer día. Le restamos lo que se usó en las consultas y eso queda como existencia, en lugar de los <span className="font-semibold tabular-nums">{producto.stock}</span> que aparecen hoy.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <CampoPanel id="recalculo-desde" etiqueta="Desde" error={errores.desde?.message}>
          <Input id="recalculo-desde" type="date" max={hoy} className="h-11" {...form.register("desde")} />
        </CampoPanel>
        <CampoPanel id="recalculo-hasta" etiqueta="Hasta" error={errores.hasta?.message}>
          <Input id="recalculo-hasta" type="date" max={hoy} className="h-11" {...form.register("hasta")} />
        </CampoPanel>
      </div>
      <CampoPanel id="recalculo-inicial" etiqueta="Cuánto había al empezar" ayuda="Si compraste más en esos días, súmalo aquí." error={errores.inicial?.message}>
        <Input id="recalculo-inicial" type="number" inputMode="numeric" min={0} className="h-12 text-lg font-semibold tabular-nums md:text-lg" aria-invalid={Boolean(errores.inicial)} {...form.register("inicial", { valueAsNumber: true })} />
      </CampoPanel>
      <BotonesPanel guardar="Recalcular" ocupado={ocupado} onCancelar={onCerrar} />
    </form>
  );
}
