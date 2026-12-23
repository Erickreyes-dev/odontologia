"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { BotonesPanel, CampoPanel, useAccion } from "@/components/catalogo";
import { CurrencySymbol } from "@/components/tenant-currency";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { guardarProducto } from "../actions";
import { ProductoSchema, type ProductoDatos, type ProductoFila } from "../schema";

export function ProductoForm({ producto, onCerrar }: { producto: ProductoFila | null; onCerrar: () => void }) {
  const { ocupado, ejecutar } = useAccion();
  const form = useForm<ProductoDatos>({
    resolver: zodResolver(ProductoSchema),
    defaultValues: producto ?? { nombre: "", descripcion: "", tipo: "CONSUMIBLE", precioVenta: null, unidad: "", stock: 0, stockMinimo: 0 },
  });
  const { register } = form;
  const errores = form.formState.errors;
  const seVende = form.watch("tipo") === "VENTA";

  const guardar = form.handleSubmit(async (datos) => {
    if (await ejecutar(() => guardarProducto(producto?.id ?? null, datos), producto ? "Producto guardado" : "Producto creado")) onCerrar();
  });

  return (
    <form onSubmit={guardar} noValidate className="flex flex-1 flex-col gap-5">
      <CampoPanel id="producto-nombre" etiqueta="Nombre" error={errores.nombre?.message}>
        <Input id="producto-nombre" className="h-11" placeholder="Guantes de nitrilo talla M" aria-invalid={Boolean(errores.nombre)} {...register("nombre")} />
      </CampoPanel>
      <CampoPanel id="producto-tipo" etiqueta="Para qué es">
        <NativeSelect
          id="producto-tipo"
          {...register("tipo", { onChange: (event) => event.target.value === "CONSUMIBLE" && form.setValue("precioVenta", null) })}
        >
          <option value="CONSUMIBLE">Se usa en las consultas</option>
          <option value="VENTA">Se vende al paciente</option>
        </NativeSelect>
      </CampoPanel>
      {seVende ? (
        <CampoPanel id="producto-precio" etiqueta="Precio de venta" error={errores.precioVenta?.message}>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"><CurrencySymbol /></span>
            <Input id="producto-precio" type="number" inputMode="decimal" min={0} step="0.01" className="h-11 pl-12 tabular-nums" aria-invalid={Boolean(errores.precioVenta)} {...register("precioVenta", { valueAsNumber: true })} />
          </div>
        </CampoPanel>
      ) : null}
      <CampoPanel id="producto-unidad" etiqueta="Cómo se cuenta (opcional)" ayuda="Caja, unidad, frasco…" error={errores.unidad?.message}>
        <Input id="producto-unidad" className="h-11" {...register("unidad")} />
      </CampoPanel>
      <div className="grid grid-cols-2 gap-3">
        {!producto ? (
          <CampoPanel id="producto-stock" etiqueta="Cuánto tienes" error={errores.stock?.message}>
            <Input id="producto-stock" type="number" inputMode="numeric" min={0} className="h-11 tabular-nums" aria-invalid={Boolean(errores.stock)} {...register("stock", { valueAsNumber: true })} />
          </CampoPanel>
        ) : null}
        <CampoPanel id="producto-minimo" etiqueta="Avisar al llegar a" error={errores.stockMinimo?.message}>
          <Input id="producto-minimo" type="number" inputMode="numeric" min={0} className="h-11 tabular-nums" aria-invalid={Boolean(errores.stockMinimo)} {...register("stockMinimo", { valueAsNumber: true })} />
        </CampoPanel>
      </div>
      <CampoPanel id="producto-descripcion" etiqueta="Descripción (opcional)" error={errores.descripcion?.message}>
        <Textarea id="producto-descripcion" rows={2} {...register("descripcion")} />
      </CampoPanel>
      <BotonesPanel guardar={producto ? "Guardar cambios" : "Crear producto"} ocupado={ocupado} onCancelar={onCerrar} />
    </form>
  );
}
