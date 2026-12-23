"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Aviso, BuscadorCatalogo, Cifra, coincide, EncabezadoCatalogo, ListaCatalogo, MenuFila, PanelCatalogo, useAccion, usePanel } from "@/components/catalogo";
import { ExportExcelButton } from "@/components/export-excel-button";
import { Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { textoDia } from "@/lib/fecha-clinica";
import { cambiarPromocion } from "../actions";
import type { PromocionFila, ServicioOpcion } from "../schema";
import { PromocionForm } from "./PromocionForm";

type Props = { promociones: PromocionFila[]; servicios: ServicioOpcion[]; permisos: { crear: boolean; editar: boolean }; pedido: string | null };

const dia = (valor: string) => textoDia(valor, "d 'de' MMM yyyy");

function fechas({ situacion, desde, hasta }: PromocionFila) {
  if (situacion === "vencida") return `Terminó el ${dia(hasta)}`;
  if (situacion === "programada") return `Empieza el ${dia(desde)}`;
  return hasta ? `Hasta el ${dia(hasta)}` : "Sin fecha de fin";
}

export function PromocionesClient({ promociones, servicios, permisos, pedido }: Props) {
  const [buscar, setBuscar] = useState("");
  const { ejecutar } = useAccion();
  const pedidoValido = pedido === "nuevo" ? (permisos.crear ? pedido : null) : permisos.editar && promociones.some((promocion) => promocion.id === pedido) ? pedido : null;
  const panel = usePanel("/promociones", pedidoValido);
  const editando = promociones.find((promocion) => promocion.id === panel.dato) ?? null;

  const vigentes = promociones.filter((promocion) => promocion.activo && promocion.situacion === "vigente");
  const filas = promociones.filter((promocion) => coincide(buscar, promocion.nombre, promocion.descripcion, ...promocion.servicios.map((servicio) => servicio.nombre)));

  return (
    <>
      <EncabezadoCatalogo titulo="Promociones">
        <ExportExcelButton
          fileName="promociones"
          data={promociones.map((promocion) => ({
            Promoción: promocion.nombre,
            Descripción: promocion.descripcion,
            Incluye: promocion.servicios.map((servicio) => `${servicio.cantidad} × ${servicio.nombre}`).join(", "),
            "Precio normal": promocion.precioReferencial,
            "Precio de la promoción": promocion.precioPromocional,
            Desde: promocion.desde,
            Hasta: promocion.hasta,
            "En la página de la clínica": promocion.mostrarEnLanding ? "Sí" : "No",
            Estado: promocion.activo ? "Activa" : "Inactiva",
          }))}
        />
        {permisos.crear ? (
          <Button type="button" variant="brand" onClick={() => panel.abrir("nuevo")}>
            <Plus aria-hidden />
            Nueva promoción
          </Button>
        ) : null}
      </EncabezadoCatalogo>

      <div className="mb-3 mt-4 flex flex-wrap items-end gap-x-10 gap-y-3">
        <Cifra titulo="Vigentes hoy" principal>{vigentes.length}</Cifra>
        <Cifra titulo="En tu página">{vigentes.filter((promocion) => promocion.mostrarEnLanding).length}</Cifra>
        <BuscadorCatalogo etiqueta="Buscar promoción" valor={buscar} onCambio={setBuscar} />
      </div>

      <ListaCatalogo filas={filas} buscando={Boolean(buscar.trim())} vacio="Junta varios servicios con un precio especial. Al atender, se aplica con un toque.">
        {(promocion) => {
          const ahorro = promocion.precioReferencial - promocion.precioPromocional;
          return (
            <li key={promocion.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2 px-4 py-3.5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_9rem_auto_2.25rem]">
              <div className="col-span-3 min-w-0 md:col-span-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 data-no-auto-translate="true" className="min-w-0 break-words text-[15px] font-semibold">{promocion.nombre}</h3>
                  {promocion.activo && promocion.mostrarEnLanding && promocion.situacion === "vigente" ? <Aviso tono="cian">En tu página</Aviso> : null}
                </div>
                <p data-no-auto-translate="true" className="text-sm text-muted-foreground">
                  {promocion.servicios.map((servicio) => (servicio.cantidad > 1 ? `${servicio.cantidad} × ${servicio.nombre}` : servicio.nombre)).join(" + ")}
                </p>
              </div>
              <div className="col-span-3 text-sm md:col-span-1">
                {promocion.situacion === "vigente" ? <span className="text-muted-foreground">{fechas(promocion)}</span> : <Aviso tono={promocion.situacion === "vencida" ? "ambar" : "gris"}>{fechas(promocion)}</Aviso>}
              </div>
              <div className="md:text-right">
                <p className="text-[15px] font-semibold tabular-nums"><Money value={promocion.precioPromocional} /></p>
                {ahorro > 0 ? (
                  <p className="text-sm tabular-nums text-muted-foreground">
                    <span className="sr-only">Precio normal </span><s><Money value={promocion.precioReferencial} /></s>{" "}
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">−{Math.round((ahorro / promocion.precioReferencial) * 100)} %</span>
                  </p>
                ) : null}
              </div>
              {permisos.editar ? (
                <>
                  <Button type="button" variant="outline" aria-label={`Editar ${promocion.nombre}`} onClick={() => panel.abrir(promocion.id)}>Editar</Button>
                  <MenuFila nombre={promocion.nombre}>
                    {promocion.activo ? (
                      <DropdownMenuItem
                        onSelect={() =>
                          void ejecutar(
                            () => cambiarPromocion(promocion.id, { mostrarEnLanding: !promocion.mostrarEnLanding }),
                            promocion.mostrarEnLanding ? "Ya no aparece en tu página" : promocion.situacion === "vigente" ? "Ahora aparece en tu página" : "Aparecerá en tu página cuando esté vigente",
                          )
                        }
                      >
                        {promocion.mostrarEnLanding ? "Quitar de tu página" : "Mostrar en tu página"}
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem onSelect={() => void ejecutar(() => cambiarPromocion(promocion.id, { activo: !promocion.activo }), promocion.activo ? "Promoción desactivada" : "Promoción activada")}>
                      {promocion.activo ? "Desactivar" : "Activar"}
                    </DropdownMenuItem>
                  </MenuFila>
                </>
              ) : null}
            </li>
          );
        }}
      </ListaCatalogo>

      <PanelCatalogo
        abierto={panel.abierto}
        titulo={editando ? "Editar promoción" : "Nueva promoción"}
        descripcion={editando ? "Lo ya cobrado no cambia." : "Elige qué incluye y cuánto cuesta todo junto."}
        onCerrar={panel.cerrar}
      >
        <PromocionForm key={panel.vez} promocion={editando} servicios={servicios} onCerrar={panel.cerrar} />
      </PanelCatalogo>
    </>
  );
}
