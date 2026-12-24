"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Aviso, BuscadorCatalogo, Cifra, coincide, EncabezadoCatalogo, ListaCatalogo, MenuFila, PanelCatalogo, useAccion, usePanel } from "@/components/catalogo";
import { ExportExcelButton } from "@/components/export-excel-button";
import { Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { activarProducto } from "../actions";
import type { ProductoFila, UsoProducto } from "../schema";
import { AjusteForm, RecalculoForm } from "./ExistenciaForms";
import { ProductoForm } from "./ProductoForm";
import { UsoEnConsultas } from "./UsoEnConsultas";

type Props = {
  productos: ProductoFila[];
  /** Solo se carga en la pestaña de uso. */
  uso: UsoProducto[] | null;
  desde: string;
  hasta: string;
  hoy: string;
  permisos: { crear: boolean; editar: boolean; gastos: boolean };
  pedido: string | null;
};

const porReponer = (producto: ProductoFila) => producto.activo && producto.stock <= producto.stockMinimo;

export function InventarioClient({ productos, uso, desde, hasta, hoy, permisos, pedido }: Props) {
  const [buscar, setBuscar] = useState("");
  const { ejecutar } = useAccion();
  const pedidoValido = pedido === "nuevo" ? (permisos.crear ? pedido : null) : permisos.editar && productos.some((producto) => producto.id === pedido) ? pedido : null;
  const panel = usePanel<string>("/inventario", pedidoValido);
  const existencia = usePanel<{ id: string; modo: "ajustar" | "recalcular" }>("/inventario", null);
  const editando = productos.find((producto) => producto.id === panel.dato) ?? null;
  const ajustando = productos.find((producto) => producto.id === existencia.dato?.id) ?? null;

  const faltan = productos.filter(porReponer).length;
  // Lo que falta va primero.
  const filas = productos.filter((producto) => coincide(buscar, producto.nombre, producto.descripcion)).sort((a, b) => Number(porReponer(b)) - Number(porReponer(a)));

  return (
    <>
      <EncabezadoCatalogo titulo="Inventario">
        <ExportExcelButton
          fileName={uso ? `inventario-uso-${desde}-${hasta}` : "inventario"}
          data={
            uso
              ? uso.map((producto) => ({ Producto: producto.nombre, Usado: producto.total, Unidad: producto.unidad, Consultas: producto.consultas, Servicios: producto.servicios.map((servicio) => `${servicio.nombre}: ${servicio.cantidad}`).join(", ") }))
              : productos.map((producto) => ({
                  Producto: producto.nombre,
                  Descripción: producto.descripcion,
                  Existencia: producto.stock,
                  Unidad: producto.unidad,
                  Mínimo: producto.stockMinimo,
                  "Por reponer": porReponer(producto) ? "Sí" : "No",
                  Tipo: producto.tipo === "VENTA" ? "Venta al paciente" : "Uso en consultas",
                  "Precio de venta": producto.precioVenta ?? "",
                  Estado: producto.activo ? "Activo" : "Inactivo",
                }))
          }
        />
        {permisos.crear ? (
          <Button type="button" variant="brand" onClick={() => panel.abrir("nuevo")}>
            <Plus aria-hidden />
            Nuevo producto
          </Button>
        ) : null}
      </EncabezadoCatalogo>

      <nav aria-label="Inventario" className="mt-3 flex gap-5 overflow-x-auto overflow-y-hidden border-b">
        {[
          { href: "/inventario", nombre: "Productos", activa: !uso },
          { href: "/inventario?ver=uso", nombre: "Uso en consultas", activa: Boolean(uso) },
        ].map(({ href, nombre, activa }) => (
          <Link
            key={href}
            href={href}
            prefetch={false}
            scroll={false}
            aria-current={activa ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 border-transparent py-2.5 text-[15px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600",
              activa && "border-cyan-700 font-semibold text-foreground dark:border-cyan-400",
            )}
          >
            {nombre}
          </Link>
        ))}
      </nav>

      {uso ? (
        <UsoEnConsultas uso={uso} desde={desde} hasta={hasta} hoy={hoy} />
      ) : (
        <>
          <div className="mb-3 mt-4 flex flex-wrap items-end gap-x-10 gap-y-3">
            <Cifra titulo="Por reponer" principal>{faltan}</Cifra>
            <Cifra titulo="Productos activos">{productos.filter((producto) => producto.activo).length}</Cifra>
            <BuscadorCatalogo etiqueta="Buscar producto" valor={buscar} onCambio={setBuscar} />
          </div>

          <ListaCatalogo filas={filas} buscando={Boolean(buscar.trim())} vacio="Agrega tus materiales y lo que vendes. Al usarlos en una consulta se descuentan solos.">
            {(producto) => (
              <li key={producto.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_8rem_9.5rem_auto_2.25rem]">
                <div className="min-w-0">
                  <h3 data-no-auto-translate="true" className="break-words text-[15px] font-semibold">{producto.nombre}</h3>
                  {producto.descripcion ? <p data-no-auto-translate="true" className="line-clamp-2 text-sm text-muted-foreground">{producto.descripcion}</p> : null}
                </div>
                <p className="hidden text-sm text-muted-foreground md:block">
                  {producto.tipo === "VENTA" ? <>Se vende a <span className="tabular-nums text-foreground"><Money value={producto.precioVenta ?? 0} /></span></> : "Uso en consultas"}
                </p>
                <div className="col-start-1 row-start-2 md:col-start-auto md:row-start-auto">
                  {porReponer(producto) ? <Aviso tono="ambar">{producto.stock === 0 ? "Agotado" : "Por agotarse"}</Aviso> : <span className="text-sm text-muted-foreground md:hidden">{producto.tipo === "VENTA" ? <Money value={producto.precioVenta ?? 0} /> : "Uso en consultas"}</span>}
                </div>
                <div className="col-span-2 text-right md:col-span-1">
                  <p className="text-sm">
                    <span className="font-[family-name:var(--font-landing)] text-lg font-semibold tabular-nums">{producto.stock}</span>
                    {producto.unidad ? <span data-no-auto-translate="true" className="text-muted-foreground"> {producto.unidad}</span> : null}
                  </p>
                  {producto.stockMinimo > 0 ? <p className="text-xs tabular-nums text-muted-foreground">mínimo {producto.stockMinimo}</p> : null}
                </div>
                {permisos.editar ? (
                  <>
                    <Button type="button" variant="outline" className="col-start-2 row-start-2 md:col-start-auto md:row-start-auto" aria-label={`Ajustar ${producto.nombre}`} onClick={() => existencia.abrir({ id: producto.id, modo: "ajustar" })}>
                      Ajustar
                    </Button>
                    <MenuFila nombre={producto.nombre} className="col-start-3 row-start-2 md:col-start-auto md:row-start-auto">
                      <DropdownMenuItem onSelect={() => setTimeout(() => panel.abrir(producto.id))}>Editar producto</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setTimeout(() => existencia.abrir({ id: producto.id, modo: "recalcular" }))}>Recalcular con lo usado</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void ejecutar(() => activarProducto(producto.id, !producto.activo), producto.activo ? "Producto desactivado" : "Producto activado")}>
                        {producto.activo ? "Desactivar" : "Activar"}
                      </DropdownMenuItem>
                    </MenuFila>
                  </>
                ) : null}
              </li>
            )}
          </ListaCatalogo>
        </>
      )}

      <PanelCatalogo
        abierto={panel.abierto}
        titulo={editando ? "Editar producto" : "Nuevo producto"}
        descripcion={editando ? `Tienes ${editando.stock} ${editando.unidad}`.trim() + ". Para cambiar la existencia usa Ajustar." : "Al usarlo en una consulta se descuenta solo."}
        onCerrar={panel.cerrar}
      >
        <ProductoForm key={panel.vez} producto={editando} onCerrar={panel.cerrar} />
      </PanelCatalogo>

      <PanelCatalogo
        abierto={existencia.abierto}
        titulo={existencia.dato?.modo === "recalcular" ? "Recalcular con lo usado" : "Ajustar existencia"}
        descripcion={<span data-no-auto-translate="true">{ajustando?.nombre}</span>}
        onCerrar={existencia.cerrar}
      >
        {ajustando ? (
          existencia.dato?.modo === "recalcular" ? (
            <RecalculoForm key={existencia.vez} producto={ajustando} hoy={hoy} onCerrar={existencia.cerrar} />
          ) : (
            <AjusteForm key={existencia.vez} producto={ajustando} puedeVerGastos={permisos.gastos} onCerrar={existencia.cerrar} />
          )
        ) : null}
      </PanelCatalogo>
    </>
  );
}
