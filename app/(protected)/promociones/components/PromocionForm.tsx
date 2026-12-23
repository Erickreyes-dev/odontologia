"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { BotonesPanel, CampoPanel, Interruptor, useAccion } from "@/components/catalogo";
import { CurrencySymbol, Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { guardarPromocion } from "../actions";
import { PromocionSchema, sumarServicios, type PromocionDatos, type PromocionFila, type ServicioOpcion } from "../schema";

export function PromocionForm({ promocion, servicios, onCerrar }: { promocion: PromocionFila | null; servicios: ServicioOpcion[]; onCerrar: () => void }) {
  const { ocupado, ejecutar } = useAccion();
  const form = useForm<PromocionDatos>({
    resolver: zodResolver(PromocionSchema),
    defaultValues: promocion
      ? { ...promocion, servicios: promocion.servicios.map(({ servicioId, cantidad, precioAplicado }) => ({ servicioId, cantidad, precioAplicado })) }
      : { nombre: "", descripcion: "", desde: "", hasta: "", mostrarEnLanding: false, servicios: [{ servicioId: "", cantidad: 1, precioAplicado: 0 }] },
  });
  const { control, register, setValue } = form;
  const errores = form.formState.errors;
  const lineas = useFieldArray({ control, name: "servicios" });
  const elegidos = useWatch({ control, name: "servicios" }) ?? [];
  const precio = useWatch({ control, name: "precioPromocional" });
  const enPagina = useWatch({ control, name: "mostrarEnLanding" });

  // Los servicios que ya estaban en la promoción siguen en la lista aunque hoy estén inactivos.
  const opciones = [
    ...servicios,
    ...(promocion?.servicios ?? []).filter((servicio) => !servicios.some((otro) => otro.id === servicio.servicioId)).map((servicio) => ({ id: servicio.servicioId, nombre: servicio.nombre, precioBase: servicio.precioAplicado })),
  ];
  const normal = sumarServicios(elegidos);
  const ahorro = normal - precio;

  const guardar = form.handleSubmit(async (datos) => {
    if (await ejecutar(() => guardarPromocion(promocion?.id ?? null, datos), promocion ? "Promoción guardada" : "Promoción creada")) onCerrar();
  });

  return (
    <form onSubmit={guardar} noValidate className="flex flex-1 flex-col gap-5">
      <CampoPanel id="promocion-nombre" etiqueta="Nombre" error={errores.nombre?.message}>
        <Input id="promocion-nombre" className="h-11" placeholder="Limpieza y blanqueamiento" aria-invalid={Boolean(errores.nombre)} {...register("nombre")} />
      </CampoPanel>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Qué incluye</legend>
        {opciones.length ? (
          <>
            <ul className="space-y-2">
              {lineas.fields.map((linea, indice) => {
                const error = errores.servicios?.[indice];
                const campo = register(`servicios.${indice}.servicioId`);
                return (
                  <li key={linea.id} className="rounded-lg border p-3">
                    <div className="flex gap-2">
                      <div className="min-w-0 flex-1">
                        <NativeSelect
                          aria-label={`Servicio ${indice + 1}`}
                          aria-invalid={Boolean(error?.servicioId)}
                          {...campo}
                          onChange={(event) => {
                            void campo.onChange(event);
                            const servicio = opciones.find((opcion) => opcion.id === event.target.value);
                            setValue(`servicios.${indice}.precioAplicado`, servicio?.precioBase ?? 0);
                          }}
                        >
                          <option value="">Elige un servicio</option>
                          {opciones.map((opcion) => <option key={opcion.id} value={opcion.id}>{opcion.nombre}</option>)}
                        </NativeSelect>
                      </div>
                      {lineas.fields.length > 1 ? (
                        <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Quitar servicio ${indice + 1}`} onClick={() => lineas.remove(indice)}>
                          <Trash2 aria-hidden />
                        </Button>
                      ) : null}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <label className="text-sm text-muted-foreground">
                        Cantidad
                        <Input type="number" inputMode="numeric" min={1} className="mt-1 h-10 tabular-nums text-foreground" aria-invalid={Boolean(error?.cantidad)} {...register(`servicios.${indice}.cantidad`, { valueAsNumber: true })} />
                      </label>
                      <label className="text-sm text-muted-foreground">
                        Precio cada uno
                        <Input type="number" inputMode="decimal" min={0} step="0.01" className="mt-1 h-10 tabular-nums text-foreground" aria-invalid={Boolean(error?.precioAplicado)} {...register(`servicios.${indice}.precioAplicado`, { valueAsNumber: true })} />
                      </label>
                    </div>
                    {error ? <p role="alert" className="mt-1.5 text-sm text-red-700 dark:text-red-400">{error.servicioId?.message ?? error.cantidad?.message ?? error.precioAplicado?.message}</p> : null}
                  </li>
                );
              })}
            </ul>
            <Button type="button" variant="outline" className="mt-2 h-10 w-full" onClick={() => lineas.append({ servicioId: "", cantidad: 1, precioAplicado: 0 })}>
              <Plus aria-hidden />
              Agregar otro servicio
            </Button>
          </>
        ) : (
          <p className="rounded-lg border px-3 py-4 text-sm text-muted-foreground">Primero crea los servicios que vas a incluir.</p>
        )}
      </fieldset>

      <div className="rounded-lg bg-slate-100 p-4 dark:bg-slate-900">
        <p className="flex justify-between text-sm"><span>Precio normal</span><span className="tabular-nums"><Money value={normal} /></span></p>
        <CampoPanel id="promocion-precio" etiqueta="Precio de la promoción" className="mt-3" error={errores.precioPromocional?.message}>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"><CurrencySymbol /></span>
            <Input id="promocion-precio" type="number" inputMode="decimal" min={0} step="0.01" className="h-12 bg-background pl-12 text-lg font-semibold tabular-nums md:text-lg" aria-invalid={Boolean(errores.precioPromocional)} {...register("precioPromocional", { valueAsNumber: true })} />
          </div>
        </CampoPanel>
        {normal > 0 && ahorro > 0 ? (
          <p className="mt-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">El paciente ahorra <Money value={ahorro} /> ({Math.round((ahorro / normal) * 100)} %)</p>
        ) : normal > 0 && ahorro < 0 ? (
          <p className="mt-2 text-sm font-medium text-amber-900 dark:text-amber-200">Cuesta más que los servicios por separado.</p>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <CampoPanel id="promocion-desde" etiqueta="Desde (opcional)" error={errores.desde?.message}>
          <Input id="promocion-desde" type="date" className="h-11" {...register("desde")} />
        </CampoPanel>
        <CampoPanel id="promocion-hasta" etiqueta="Hasta (opcional)" error={errores.hasta?.message}>
          <Input id="promocion-hasta" type="date" className="h-11" aria-invalid={Boolean(errores.hasta)} {...register("hasta")} />
        </CampoPanel>
        <p className="col-span-2 -mt-1 text-sm text-muted-foreground">Fuera de esas fechas no se puede aplicar ni aparece en tu página.</p>
      </div>

      <CampoPanel id="promocion-descripcion" etiqueta="Descripción (opcional)" error={errores.descripcion?.message}>
        <Textarea id="promocion-descripcion" rows={2} {...register("descripcion")} />
      </CampoPanel>
      <div className="border-y">
        <Interruptor id="promocion-pagina" titulo="Mostrar en tu página" ayuda="Los pacientes la ven con el precio y lo que ahorran." valor={enPagina} onCambio={(valor) => setValue("mostrarEnLanding", valor)} />
      </div>

      <BotonesPanel guardar={promocion ? "Guardar cambios" : "Crear promoción"} ocupado={ocupado} onCancelar={onCerrar} />
    </form>
  );
}
