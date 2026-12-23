"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { useForm } from "react-hook-form";
import { BotonesPanel, BuscadorCatalogo, CampoPanel, Cifra, coincide, EncabezadoCatalogo, ListaCatalogo, MenuFila, PanelCatalogo, useAccion, usePanel } from "@/components/catalogo";
import { ExportExcelButton } from "@/components/export-excel-button";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { activarSeguro, eliminarSeguro, guardarSeguro } from "../actions";
import { SeguroSchema, type SeguroDatos, type SeguroFila } from "../schema";

const pacientes = (cuantos: number) => (cuantos === 0 ? "Ningún paciente" : cuantos === 1 ? "1 paciente" : `${cuantos} pacientes`);

export function SegurosClient({ seguros, permisos, pedido }: { seguros: SeguroFila[]; permisos: { crear: boolean; editar: boolean }; pedido: string | null }) {
  const [buscar, setBuscar] = useState("");
  const [eliminar, setEliminar] = useState<SeguroFila | null>(null);
  const { ocupado, ejecutar } = useAccion();
  const pedidoValido = pedido === "nuevo" ? (permisos.crear ? pedido : null) : permisos.editar && seguros.some((seguro) => seguro.id === pedido) ? pedido : null;
  const panel = usePanel("/seguros", pedidoValido);
  const editando = seguros.find((seguro) => seguro.id === panel.dato) ?? null;
  const filas = seguros.filter((seguro) => coincide(buscar, seguro.nombre, seguro.descripcion));

  return (
    <>
      <EncabezadoCatalogo titulo="Seguros">
        <ExportExcelButton fileName="seguros" data={seguros.map((seguro) => ({ Seguro: seguro.nombre, Notas: seguro.descripcion, Pacientes: seguro.pacientes, Estado: seguro.activo ? "Activo" : "Inactivo" }))} />
        {permisos.crear ? (
          <Button type="button" variant="brand" onClick={() => panel.abrir("nuevo")}>
            <Plus aria-hidden />
            Nuevo seguro
          </Button>
        ) : null}
      </EncabezadoCatalogo>

      <div className="mb-3 mt-4 flex flex-wrap items-end gap-x-10 gap-y-3">
        <Cifra titulo="Pacientes con seguro" principal>{seguros.reduce((total, seguro) => total + seguro.pacientes, 0)}</Cifra>
        <Cifra titulo="Seguros activos">{seguros.filter((seguro) => seguro.activo).length}</Cifra>
        <BuscadorCatalogo etiqueta="Buscar seguro" valor={buscar} onCambio={setBuscar} />
      </div>

      <ListaCatalogo filas={filas} buscando={Boolean(buscar.trim())} vacio="Agrega las aseguradoras con las que trabajas para ponerlas en la ficha de cada paciente.">
        {(seguro) => (
          <li key={seguro.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[minmax(0,1fr)_9rem_auto_2.25rem]">
            <div className="min-w-0">
              <h3 data-no-auto-translate="true" className="break-words text-[15px] font-semibold">{seguro.nombre}</h3>
              {seguro.descripcion ? <p data-no-auto-translate="true" className="line-clamp-2 text-sm text-muted-foreground">{seguro.descripcion}</p> : null}
            </div>
            <p className={`col-start-1 row-start-2 text-sm tabular-nums md:col-start-auto md:row-start-auto ${seguro.pacientes ? "" : "text-muted-foreground"}`}>{pacientes(seguro.pacientes)}</p>
            {permisos.editar ? (
              <>
                <Button type="button" variant="outline" className="col-start-2 row-span-2 row-start-1 md:col-start-auto md:row-span-1 md:row-start-auto" aria-label={`Editar ${seguro.nombre}`} onClick={() => panel.abrir(seguro.id)}>
                  Editar
                </Button>
                <MenuFila nombre={seguro.nombre} className="col-start-3 row-span-2 row-start-1 md:col-start-auto md:row-span-1 md:row-start-auto">
                  <DropdownMenuItem onSelect={() => void ejecutar(() => activarSeguro(seguro.id, !seguro.activo), seguro.activo ? "Seguro desactivado" : "Seguro activado")}>
                    {seguro.activo ? "Desactivar" : "Activar"}
                  </DropdownMenuItem>
                  {seguro.pacientes === 0 ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-red-700 focus:text-red-700 dark:text-red-400 dark:focus:text-red-400" onSelect={() => setTimeout(() => setEliminar(seguro))}>
                        Eliminar
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </MenuFila>
              </>
            ) : null}
          </li>
        )}
      </ListaCatalogo>

      <PanelCatalogo
        abierto={panel.abierto}
        titulo={editando ? "Editar seguro" : "Nuevo seguro"}
        descripcion={editando?.pacientes ? `Lo tienen ${editando.pacientes === 1 ? "1 paciente" : `${editando.pacientes} pacientes`}. El cambio se verá en sus fichas.` : "Después lo eliges en la ficha del paciente."}
        onCerrar={panel.cerrar}
      >
        <SeguroForm key={panel.vez} seguro={editando} onCerrar={panel.cerrar} />
      </PanelCatalogo>

      <AlertDialog open={eliminar !== null} onOpenChange={(open) => !open && setEliminar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar {eliminar?.nombre}?</AlertDialogTitle>
            <AlertDialogDescription>Ningún paciente lo tiene. Esto no se puede deshacer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <Button
              type="button"
              className="bg-red-700 text-white hover:bg-red-800"
              disabled={ocupado}
              onClick={async () => {
                if (eliminar && (await ejecutar(() => eliminarSeguro(eliminar.id), "Seguro eliminado"))) setEliminar(null);
              }}
            >
              {ocupado ? "Eliminando…" : "Eliminar seguro"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SeguroForm({ seguro, onCerrar }: { seguro: SeguroFila | null; onCerrar: () => void }) {
  const { ocupado, ejecutar } = useAccion();
  const form = useForm<SeguroDatos>({ resolver: zodResolver(SeguroSchema), defaultValues: { nombre: seguro?.nombre ?? "", descripcion: seguro?.descripcion ?? "" } });
  const errores = form.formState.errors;
  const guardar = form.handleSubmit(async (datos) => {
    if (await ejecutar(() => guardarSeguro(seguro?.id ?? null, datos), seguro ? "Seguro guardado" : "Seguro creado")) onCerrar();
  });

  return (
    <form onSubmit={guardar} noValidate className="flex flex-1 flex-col gap-5">
      <CampoPanel id="seguro-nombre" etiqueta="Aseguradora" error={errores.nombre?.message}>
        <Input id="seguro-nombre" className="h-11" aria-invalid={Boolean(errores.nombre)} {...form.register("nombre")} />
      </CampoPanel>
      <CampoPanel id="seguro-descripcion" etiqueta="Notas (opcional)" ayuda="Por ejemplo, qué cubre o a quién llamar para autorizar." error={errores.descripcion?.message}>
        <Textarea id="seguro-descripcion" rows={4} {...form.register("descripcion")} />
      </CampoPanel>
      <BotonesPanel guardar={seguro ? "Guardar cambios" : "Crear seguro"} ocupado={ocupado} onCancelar={onCerrar} />
    </form>
  );
}
