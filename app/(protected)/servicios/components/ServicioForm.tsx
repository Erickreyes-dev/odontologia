"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { BotonesPanel, CampoPanel, Interruptor, useAccion } from "@/components/catalogo";
import { CurrencySymbol } from "@/components/tenant-currency";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { guardarServicio } from "../actions";
import { ServicioSchema, type Profesional, type ServicioDatos, type ServicioFila } from "../schema";

export function ServicioForm({ servicio, profesionales, onCerrar }: { servicio: ServicioFila | null; profesionales: Profesional[]; onCerrar: () => void }) {
  const { ocupado, ejecutar } = useAccion();
  const form = useForm<ServicioDatos>({
    resolver: zodResolver(ServicioSchema),
    defaultValues: servicio
      ? { ...servicio, medicos: servicio.medicos.map(({ idEmpleado, porcentajeHonorario }) => ({ idEmpleado, porcentajeHonorario })) }
      : { nombre: "", descripcion: "", duracionMin: 30, mostrarEnLanding: false, mostrarPrecio: true, requiereLaboratorio: false, medicos: [] },
  });
  const errores = form.formState.errors;
  const [medicos, enPagina, conPrecio, laboratorio] = form.watch(["medicos", "mostrarEnLanding", "mostrarPrecio", "requiereLaboratorio"]);

  // Quien ya estaba asignado sigue en la lista aunque hoy esté inactivo.
  const inactivos = (servicio?.medicos ?? []).filter((medico) => !profesionales.some((otro) => otro.idEmpleado === medico.idEmpleado));
  const lista = [...profesionales.map((medico) => ({ ...medico, inactivo: false })), ...inactivos.map((medico) => ({ ...medico, inactivo: true }))];

  const guardar = form.handleSubmit(async (datos) => {
    if (await ejecutar(() => guardarServicio(servicio?.id ?? null, datos), servicio ? "Servicio guardado" : "Servicio creado")) onCerrar();
  });

  return (
    <form onSubmit={guardar} noValidate className="flex flex-1 flex-col gap-5">
      <CampoPanel id="servicio-nombre" etiqueta="Nombre" error={errores.nombre?.message}>
        <Input id="servicio-nombre" className="h-11" aria-invalid={Boolean(errores.nombre)} placeholder="Consulta de valoración" {...form.register("nombre")} />
      </CampoPanel>
      <div className="grid grid-cols-2 gap-3">
        <CampoPanel id="servicio-precio" etiqueta="Precio" error={errores.precioBase?.message}>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"><CurrencySymbol /></span>
            <Input id="servicio-precio" type="number" inputMode="decimal" min={0} step="0.01" className="h-11 pl-12 tabular-nums" aria-invalid={Boolean(errores.precioBase)} {...form.register("precioBase", { valueAsNumber: true })} />
          </div>
        </CampoPanel>
        <CampoPanel id="servicio-duracion" etiqueta="Duración" error={errores.duracionMin?.message}>
          <div className="relative">
            <Input id="servicio-duracion" type="number" inputMode="numeric" min={1} step={5} className="h-11 pr-12 tabular-nums" aria-invalid={Boolean(errores.duracionMin)} {...form.register("duracionMin", { valueAsNumber: true })} />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">min</span>
          </div>
        </CampoPanel>
      </div>
      <CampoPanel id="servicio-descripcion" etiqueta="Descripción (opcional)" error={errores.descripcion?.message}>
        <Textarea id="servicio-descripcion" rows={2} {...form.register("descripcion")} />
      </CampoPanel>

      <fieldset>
        <legend className="text-sm font-medium">Quién lo hace</legend>
        <p className="text-sm text-muted-foreground">Si gana un porcentaje por este servicio, escríbelo. Con 0 no se calculan honorarios.</p>
        {lista.length ? (
          <ul className="mt-2 divide-y rounded-lg border">
            {lista.map((medico) => {
              const indice = medicos.findIndex((otro) => otro.idEmpleado === medico.idEmpleado);
              const error = indice >= 0 ? errores.medicos?.[indice]?.porcentajeHonorario?.message : undefined;
              return (
                <li key={medico.idEmpleado} className="px-3 py-2">
                  <div className="flex min-h-10 items-center gap-3">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm">
                      <Checkbox
                        checked={indice >= 0}
                        onCheckedChange={(marcado) =>
                          form.setValue("medicos", marcado ? [...medicos, { idEmpleado: medico.idEmpleado, porcentajeHonorario: 0 }] : medicos.filter((otro) => otro.idEmpleado !== medico.idEmpleado))
                        }
                      />
                      <span className="min-w-0"><span data-no-auto-translate="true">{medico.nombre}</span>{medico.inactivo ? <span className="text-muted-foreground"> (inactivo)</span> : null}</span>
                    </label>
                    {indice >= 0 ? (
                      <div className="relative w-24 shrink-0">
                        <Input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100}
                          step="0.01"
                          aria-label={`Porcentaje de ${medico.nombre}`}
                          className="h-10 pr-8 text-right tabular-nums"
                          value={Number.isNaN(medicos[indice].porcentajeHonorario) ? "" : medicos[indice].porcentajeHonorario}
                          onChange={(event) => form.setValue("medicos", medicos.map((otro, i) => (i === indice ? { ...otro, porcentajeHonorario: event.target.valueAsNumber } : otro)))}
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
                      </div>
                    ) : null}
                  </div>
                  {error ? <p role="alert" className="pb-1 text-right text-sm text-red-700 dark:text-red-400">{error}</p> : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 rounded-lg border px-3 py-4 text-sm text-muted-foreground">Todavía no tienes profesionales. Puedes guardar el servicio y asignarlos después.</p>
        )}
      </fieldset>

      <div className="divide-y border-y">
        <Interruptor id="servicio-pagina" titulo="Mostrar en tu página" ayuda="Los pacientes lo ven en la página de tu clínica." valor={enPagina} onCambio={(valor) => form.setValue("mostrarEnLanding", valor)} />
        {enPagina ? <Interruptor id="servicio-ver-precio" titulo="Mostrar también el precio" valor={conPrecio} onCambio={(valor) => form.setValue("mostrarPrecio", valor)} /> : null}
        <Interruptor id="servicio-laboratorio" titulo="Necesita laboratorio" ayuda="Para registrar el gasto del laboratorio con la consulta." valor={laboratorio} onCambio={(valor) => form.setValue("requiereLaboratorio", valor)} />
      </div>

      <BotonesPanel guardar={servicio ? "Guardar cambios" : "Crear servicio"} ocupado={ocupado} onCancelar={onCerrar} />
    </form>
  );
}
