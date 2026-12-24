"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { OrdenCobroFormModal } from "@/app/(protected)/ordenes-cobro/components/OrdenCobroFormModal";
import { ExportExcelButton } from "@/components/export-excel-button";
import { Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { getFilasExcelCobros } from "../cobros-actions";
import type { FinanciamientoFila, OrdenAnulada, PaginaPagos, PermisosCobros, Pestana, PorCobrar } from "../cobros-tipos";
import { CobrarPanel } from "./CobrarPanel";
import { FinanciamientoFormModal } from "./FinanciamientoFormModal";
import { ListaFinanciamientos } from "./ListaFinanciamientos";
import { ListaPorCobrar } from "./ListaPorCobrar";
import { PagosRecibidos } from "./PagosRecibidos";
import { descargarRecibo, type ClinicaRecibo } from "./recibo";

type Props = {
  pestana: Pestana;
  hoy: string;
  buscar: string;
  porCobrar: PorCobrar[];
  cobradoHoy: number;
  financiamientos: FinanciamientoFila[];
  anuladas: OrdenAnulada[];
  pagos: PaginaPagos | null;
  /** Solo se muestra lo de este paciente, por ejemplo al venir de su ficha. */
  paciente: { id: string; nombre: string } | null;
  /** Fila que se abre al entrar, por ejemplo al finalizar una consulta. */
  cobrarAlEntrar: string | null;
  permisos: PermisosCobros;
  clinica: ClinicaRecibo;
};

const normal = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function CobrosClient({ pestana, hoy, buscar: buscarInicial, porCobrar, cobradoHoy, financiamientos, anuladas, pagos, paciente, cobrarAlEntrar, permisos, clinica }: Props) {
  const router = useRouter();
  const ancha = useMediaQuery("(min-width: 1280px)");
  const [buscar, setBuscar] = useState(buscarInicial);
  const [elegida, setElegida] = useState(permisos.cobrar ? cobrarAlEntrar : null);
  const [ordenAbierta, setOrdenAbierta] = useState(false);
  const [financiamientoAbierto, setFinanciamientoAbierto] = useState(false);

  const url = (cambios: { pestana?: Pestana; buscar?: string; paciente?: string; pagina?: number } = {}) => {
    const destino = { pestana, buscar, paciente: paciente?.id ?? "", pagina: 1, ...cambios };
    const params = new URLSearchParams();
    if (destino.pestana !== "por-cobrar") params.set("ver", destino.pestana);
    if (destino.paciente) params.set("pacienteId", destino.paciente);
    if (destino.buscar.trim()) params.set("buscar", destino.buscar.trim());
    if (destino.pagina > 1) params.set("pagina", String(destino.pagina));
    const consulta = params.toString();
    return consulta ? `/pagos?${consulta}` : "/pagos";
  };

  // Los pagos pueden ser miles y se buscan en el servidor. Lo pendiente ya está cargado y se filtra aquí.
  const urlRef = useRef(url);
  urlRef.current = url;
  useEffect(() => {
    if (pestana !== "pagos" || buscar.trim() === buscarInicial) return;
    const espera = setTimeout(() => router.replace(urlRef.current(), { scroll: false }), 350);
    return () => clearTimeout(espera);
  }, [buscar, buscarInicial, pestana, router]);

  const coincide = useMemo(() => {
    const palabras = normal(buscar).split(/\s+/).filter(Boolean);
    return (fila: { paciente: string; pacienteId: string }) =>
      (!paciente || fila.pacienteId === paciente.id) && palabras.every((palabra) => normal(fila.paciente).includes(palabra));
  }, [buscar, paciente]);

  const filas = porCobrar.filter(coincide);
  const fila = porCobrar.find((otra) => otra.clave === elegida) ?? null;
  const deuda = (paciente ? filas : porCobrar).reduce((total, otra) => total + Math.round(otra.saldo * 100), 0) / 100;
  const activos = financiamientos.filter((otro) => otro.estado !== "PAGADO" && otro.estado !== "CANCELADO" && (!paciente || otro.pacienteId === paciente.id)).length;

  // Se conserva la última fila para que el panel no se vacíe mientras se cierra.
  const [ultima, setUltima] = useState(fila);
  if (fila && fila !== ultima) setUltima(fila);

  const cerrar = () => {
    setElegida(null);
    // Se quita de la dirección lo que abrió el panel, para que actualizar la página no lo abra otra vez.
    if (cobrarAlEntrar) router.replace(url(), { scroll: false });
  };

  const cobrado = (pagoId: string) => {
    toast.success(`Pago de ${fila?.paciente ?? "paciente"} registrado`, {
      duration: 10000,
      action: { label: "Descargar recibo", onClick: () => void descargarRecibo(pagoId, clinica) },
    });
    cerrar();
    router.refresh();
  };

  const pestanas: { clave: Pestana; nombre: string; total?: number }[] = [
    { clave: "por-cobrar", nombre: "Por cobrar", total: paciente ? porCobrar.filter((otra) => otra.pacienteId === paciente.id).length : porCobrar.length },
    { clave: "pagos", nombre: "Pagos recibidos" },
    { clave: "financiamientos", nombre: "Financiamientos", total: activos },
  ];

  const panelLateral = ancha && fila !== null && pestana !== "pagos";

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="mr-auto font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight">Cobros</h1>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto [&_button]:h-10 [&_button]:flex-1 sm:[&_button]:flex-none">
          <ExportExcelButton
            data={[]}
            fileName={`cobros-${pestana}-${hoy}`}
            getData={() => getFilasExcelCobros(pestana, { buscar, pacienteId: paciente?.id ?? "" })}
          />
          {permisos.financiar ? <Button type="button" variant="outline" onClick={() => setFinanciamientoAbierto(true)}>Nuevo financiamiento</Button> : null}
          {permisos.cobrar ? (
            <Button type="button" variant="brand" onClick={() => setOrdenAbierta(true)}>
              <Plus aria-hidden />
              Nueva orden
            </Button>
          ) : null}
        </div>
      </header>

      <nav aria-label="Cobros" className="mt-3 flex gap-5 overflow-x-auto overflow-y-hidden border-b">
        {pestanas.map(({ clave, nombre, total }) => (
          <Link
            key={clave}
            href={url({ pestana: clave })}
            prefetch={false}
            scroll={false}
            aria-current={pestana === clave ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 border-transparent py-2.5 text-[15px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600",
              pestana === clave && "border-cyan-700 font-semibold text-foreground dark:border-cyan-400",
            )}
          >
            {nombre}
            {total !== undefined ? <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">{total}</span> : null}
          </Link>
        ))}
      </nav>

      <div className={cn("mt-4 grid items-start gap-4", panelLateral && "grid-cols-[minmax(0,1fr)_23rem]")}>
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-end gap-x-10 gap-y-3">
            <div>
              <p className="text-sm text-muted-foreground">{paciente ? "Debe" : "Te deben"}</p>
              <p className="font-[family-name:var(--font-landing)] text-[1.75rem] font-bold leading-9 tracking-tight tabular-nums"><Money value={deuda} /></p>
            </div>
            {!paciente ? (
              <div>
                <p className="text-sm text-muted-foreground">Cobrado hoy</p>
                <p className="font-[family-name:var(--font-landing)] text-xl font-semibold leading-9 tabular-nums"><Money value={cobradoHoy} /></p>
              </div>
            ) : null}
            {paciente ? (
              <div className="flex h-10 items-center gap-1 rounded-full border bg-background pl-4 pr-1 text-sm sm:ml-auto">
                <span>Solo <span data-no-auto-translate="true" className="font-semibold">{paciente.nombre}</span></span>
                <Link href={url({ paciente: "" })} scroll={false} aria-label="Ver todos los pacientes" className="flex size-8 items-center justify-center rounded-full hover:bg-accent">
                  <X className="size-4" aria-hidden />
                </Link>
              </div>
            ) : (
              <div className="relative w-full sm:ml-auto sm:w-60">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input type="search" aria-label="Buscar paciente" placeholder="Buscar paciente" value={buscar} onChange={(event) => setBuscar(event.target.value)} className="h-10 bg-background pl-9" />
              </div>
            )}
          </div>

          {pestana === "por-cobrar" ? (
            <ListaPorCobrar
              filas={filas}
              anuladas={paciente || buscar ? [] : anuladas}
              hoy={hoy}
              elegida={elegida}
              permisos={permisos}
              vacio={paciente ? `${paciente.nombre} no debe nada.` : buscar.trim() ? "Nadie con ese nombre debe nada." : "Nadie te debe nada."}
              onCobrar={(otra) => setElegida(otra.clave)}
              onAnulada={(otra) => otra.clave === elegida && cerrar()}
            />
          ) : pestana === "pagos" && pagos ? (
            <PagosRecibidos datos={pagos} hoy={hoy} clinica={clinica} puedeEditar={permisos.editar} onPagina={(pagina) => router.push(url({ pagina }))} />
          ) : (
            <ListaFinanciamientos filas={financiamientos.filter(coincide)} hoy={hoy} elegida={elegida} puedeCobrar={permisos.cobrar} onCobrar={setElegida} />
          )}
        </div>

        {panelLateral ? (
          <aside aria-label={`Cobrar a ${fila.paciente}`} className="sticky top-4 rounded-xl border bg-background p-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-[family-name:var(--font-landing)] text-lg font-semibold leading-tight">Cobrar a <span data-no-auto-translate="true">{fila.paciente}</span></h2>
                <p className="mt-0.5 text-sm text-muted-foreground">{fila.concepto}</p>
              </div>
              <Button type="button" variant="ghost" size="icon" className="-mr-2 -mt-1.5" aria-label="Cerrar" onClick={cerrar}>
                <X aria-hidden />
              </Button>
            </div>
            <CobrarPanel key={fila.clave} fila={fila} hoy={hoy} onCobrado={cobrado} />
          </aside>
        ) : null}
      </div>

      {!ancha ? (
        <Sheet open={fila !== null && pestana !== "pagos"} onOpenChange={(open) => !open && cerrar()}>
          <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-md">
            <SheetHeader className="space-y-0.5 pr-8 text-left">
              <SheetTitle className="font-[family-name:var(--font-landing)] text-xl font-semibold leading-tight">Cobrar a {ultima?.paciente}</SheetTitle>
              <SheetDescription>{ultima?.concepto}</SheetDescription>
            </SheetHeader>
            {ultima ? <CobrarPanel key={ultima.clave} fila={ultima} hoy={hoy} onCobrado={cobrado} /> : null}
          </SheetContent>
        </Sheet>
      ) : null}

      <OrdenCobroFormModal
        open={ordenAbierta}
        onOpenChange={setOrdenAbierta}
        pacienteId={paciente?.id}
        onSuccess={(ordenId) => {
          // Al crearla se ofrece cobrarla de una vez.
          if (pestana === "pagos") router.push(`/pagos?orden=${ordenId}`);
          else setElegida(`orden:${ordenId}`);
          router.refresh();
        }}
      />
      <FinanciamientoFormModal hoy={hoy} open={financiamientoAbierto} onOpenChange={setFinanciamientoAbierto} pacienteId={paciente?.id} onSuccess={() => router.push(url({ pestana: "financiamientos" }))} />
    </>
  );
}
