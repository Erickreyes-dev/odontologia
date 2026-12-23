"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Aviso, BuscadorCatalogo, Cifra, coincide, EncabezadoCatalogo, ListaCatalogo, MenuFila, PanelCatalogo, useAccion, usePanel } from "@/components/catalogo";
import { ExportExcelButton } from "@/components/export-excel-button";
import { Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cambiarServicio } from "../actions";
import type { Profesional, ServicioFila } from "../schema";
import { ServicioForm } from "./ServicioForm";

type Props = { servicios: ServicioFila[]; profesionales: Profesional[]; permisos: { crear: boolean; editar: boolean }; pedido: string | null };

export function ServiciosClient({ servicios, profesionales, permisos, pedido }: Props) {
  const [buscar, setBuscar] = useState("");
  const { ejecutar } = useAccion();
  const pedidoValido = pedido === "nuevo" ? (permisos.crear ? pedido : null) : permisos.editar && servicios.some((servicio) => servicio.id === pedido) ? pedido : null;
  const panel = usePanel("/servicios", pedidoValido);
  const editando = servicios.find((servicio) => servicio.id === panel.dato) ?? null;

  const activos = servicios.filter((servicio) => servicio.activo);
  const sinAsignar = activos.filter((servicio) => !servicio.medicos.some((medico) => medico.activo)).length;
  const filas = servicios.filter((servicio) => coincide(buscar, servicio.nombre, servicio.descripcion, ...servicio.medicos.map((medico) => medico.nombre)));

  return (
    <>
      <EncabezadoCatalogo titulo="Servicios">
        <ExportExcelButton
          fileName="servicios"
          data={servicios.map((servicio) => ({
            Servicio: servicio.nombre,
            Descripción: servicio.descripcion,
            Precio: servicio.precioBase,
            Minutos: servicio.duracionMin,
            "Quién lo hace": servicio.medicos.map((medico) => medico.nombre).join(", "),
            "En la página de la clínica": servicio.mostrarEnLanding ? "Sí" : "No",
            Laboratorio: servicio.requiereLaboratorio ? "Sí" : "No",
            Estado: servicio.activo ? "Activo" : "Inactivo",
          }))}
        />
        {permisos.crear ? (
          <Button type="button" variant="brand" onClick={() => panel.abrir("nuevo")}>
            <Plus aria-hidden />
            Nuevo servicio
          </Button>
        ) : null}
      </EncabezadoCatalogo>

      <div className="mb-3 mt-4 flex flex-wrap items-end gap-x-10 gap-y-3">
        <Cifra titulo="Servicios activos" principal>{activos.length}</Cifra>
        <Cifra titulo="En tu página">{activos.filter((servicio) => servicio.mostrarEnLanding).length}</Cifra>
        {sinAsignar ? <Cifra titulo="Sin nadie asignado">{sinAsignar}</Cifra> : null}
        <BuscadorCatalogo etiqueta="Buscar servicio" valor={buscar} onCambio={setBuscar} />
      </div>

      <ListaCatalogo filas={filas} buscando={Boolean(buscar.trim())} vacio="Agrega lo que ofreces, con su precio y duración, para usarlo en citas, planes y cobros.">
        {(servicio) => (
          <li
            key={servicio.id}
            className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_4.5rem_7.5rem_auto_2.25rem]"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h3 data-no-auto-translate="true" className="min-w-0 break-words text-[15px] font-semibold">{servicio.nombre}</h3>
                {servicio.activo && servicio.mostrarEnLanding ? <Aviso tono="cian">En tu página</Aviso> : null}
                {servicio.requiereLaboratorio ? <Aviso>Laboratorio</Aviso> : null}
              </div>
              {servicio.descripcion ? <p data-no-auto-translate="true" className="line-clamp-2 text-sm text-muted-foreground">{servicio.descripcion}</p> : null}
            </div>
            <div className="col-start-1 row-start-2 min-w-0 text-sm md:col-start-auto md:row-start-auto">
              <span className="text-muted-foreground md:hidden">{servicio.duracionMin} min · </span>
              {servicio.medicos.length ? (
                <span data-no-auto-translate="true" className="text-muted-foreground">{servicio.medicos.map((medico) => medico.nombre).join(", ")}</span>
              ) : (
                <Aviso tono="ambar">Sin nadie asignado</Aviso>
              )}
            </div>
            <p className="hidden text-right text-sm tabular-nums text-muted-foreground md:block">{servicio.duracionMin} min</p>
            <p className="col-span-2 text-right text-[15px] font-semibold tabular-nums md:col-span-1"><Money value={servicio.precioBase} /></p>
            {permisos.editar ? (
              <>
                <Button type="button" variant="outline" className="col-start-2 row-start-2 md:col-start-auto md:row-start-auto" aria-label={`Editar ${servicio.nombre}`} onClick={() => panel.abrir(servicio.id)}>
                  Editar
                </Button>
                <MenuFila nombre={servicio.nombre} className="col-start-3 row-start-2 md:col-start-auto md:row-start-auto">
                  {servicio.activo ? (
                    <DropdownMenuItem
                      onSelect={() =>
                        void ejecutar(
                          () => cambiarServicio(servicio.id, { mostrarEnLanding: !servicio.mostrarEnLanding }),
                          servicio.mostrarEnLanding ? "Ya no aparece en tu página" : "Ahora aparece en tu página",
                        )
                      }
                    >
                      {servicio.mostrarEnLanding ? "Quitar de tu página" : "Mostrar en tu página"}
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem onSelect={() => void ejecutar(() => cambiarServicio(servicio.id, { activo: !servicio.activo }), servicio.activo ? "Servicio desactivado" : "Servicio activado")}>
                    {servicio.activo ? "Desactivar" : "Activar"}
                  </DropdownMenuItem>
                </MenuFila>
              </>
            ) : null}
          </li>
        )}
      </ListaCatalogo>

      <PanelCatalogo
        abierto={panel.abierto}
        titulo={editando ? "Editar servicio" : "Nuevo servicio"}
        descripcion={editando ? "Lo ya cobrado no cambia: el precio nuevo se usa de aquí en adelante." : "Podrás usarlo en consultas, planes, cotizaciones y cobros."}
        onCerrar={panel.cerrar}
      >
        <ServicioForm key={panel.vez} servicio={editando} profesionales={profesionales} onCerrar={panel.cerrar} />
      </PanelCatalogo>
    </>
  );
}
