"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, MoreHorizontal, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import type { Resultado } from "@/lib/errores-accion";
import { cn, hayListaAbierta } from "@/lib/utils";

/* Piezas que comparten Servicios, Promociones, Inventario y Seguros. */

const normal = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Busca sin distinguir mayúsculas ni acentos. */
export const coincide = (buscar: string, ...textos: (string | null | undefined)[]) => normal(textos.join(" ")).includes(normal(buscar.trim()));

export function PaginaCatalogo({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-2 -mb-2 min-h-[calc(100svh-3.75rem)] bg-slate-100/70 p-4 dark:bg-transparent">
      <div className="mx-auto max-w-[90rem]">{children}</div>
    </div>
  );
}

export function EncabezadoCatalogo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <h1 className="mr-auto font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight">{titulo}</h1>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto [&_button]:h-10 [&_button]:flex-1 sm:[&_button]:flex-none">{children}</div>
    </header>
  );
}

export function Cifra({ titulo, principal, children }: { titulo: string; principal?: boolean; children: ReactNode }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{titulo}</p>
      <p
        className={cn(
          "font-[family-name:var(--font-landing)] tabular-nums",
          principal ? "text-[1.75rem] font-bold leading-9 tracking-tight" : "text-xl font-semibold leading-9",
        )}
      >
        {children}
      </p>
    </div>
  );
}

export function BuscadorCatalogo({ etiqueta, valor, onCambio }: { etiqueta: string; valor: string; onCambio: (valor: string) => void }) {
  return (
    <div className="relative w-full sm:ml-auto sm:w-60">
      <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input type="search" aria-label={etiqueta} placeholder={etiqueta} value={valor} onChange={(event) => onCambio(event.target.value)} className="h-10 bg-background pl-9" />
    </div>
  );
}

export function Aviso({ tono = "gris", children }: { tono?: "gris" | "ambar" | "cian"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium",
        tono === "ambar" && "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
        tono === "cian" && "bg-cyan-50 text-cyan-900 dark:bg-cyan-950 dark:text-cyan-200",
        tono === "gris" && "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
      )}
    >
      {children}
    </span>
  );
}

/** Lista con los inactivos guardados aparte. Al buscar se muestran también. */
export function ListaCatalogo<T extends { id: string; activo: boolean }>({
  filas,
  buscando,
  vacio,
  children,
}: {
  filas: T[];
  buscando: boolean;
  vacio: ReactNode;
  children: (fila: T) => ReactNode;
}) {
  const [verInactivos, setVerInactivos] = useState(false);
  const activos = filas.filter((fila) => fila.activo);
  const inactivos = filas.filter((fila) => !fila.activo);
  const caja = "divide-y overflow-hidden rounded-xl border bg-background";

  return (
    <>
      {activos.length ? (
        <ul className={caja}>{activos.map(children)}</ul>
      ) : !inactivos.length || !buscando ? (
        <div className="rounded-xl border bg-background px-4 py-12 text-center text-sm text-muted-foreground">
          {buscando ? "Nada coincide con tu búsqueda." : vacio}
        </div>
      ) : null}
      {inactivos.length ? (
        <section className={activos.length || !buscando ? "mt-4" : undefined}>
          <Button type="button" variant="ghost" className="-ml-2 px-2 text-muted-foreground" aria-expanded={verInactivos || buscando} disabled={buscando} onClick={() => setVerInactivos(!verInactivos)}>
            Inactivos <span className="tabular-nums">{inactivos.length}</span>
            <ChevronDown className={cn("transition-transform", (verInactivos || buscando) && "rotate-180")} aria-hidden />
          </Button>
          {verInactivos || buscando ? <ul className={cn(caja, "mt-1")}>{inactivos.map(children)}</ul> : null}
        </section>
      ) : null}
    </>
  );
}

export function MenuFila({ nombre, className, children }: { nombre: string; className?: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className={cn("-mr-2", className)} aria-label={`Más opciones de ${nombre}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Panel lateral de una pantalla. Guarda lo último que mostró para que no se vacíe mientras se cierra,
 * y se abre solo cuando la dirección lo pide (`?nuevo=1` o `?editar=…`).
 */
export function usePanel<T>(ruta: string, pedido: T | null) {
  const [panel, setPanel] = useState({ abierto: pedido !== null, dato: pedido, vez: 0 });
  const anterior = useRef(pedido !== null);

  const abrir = (dato: T) => setPanel((actual) => ({ abierto: true, dato, vez: actual.vez + 1 }));
  const cerrar = () => {
    setPanel((actual) => ({ ...actual, abierto: false }));
    if (/[?&](nuevo|editar)=/.test(window.location.search)) window.history.replaceState(null, "", ruta);
  };

  useEffect(() => {
    if (pedido !== null && !anterior.current) setPanel((actual) => ({ abierto: true, dato: pedido, vez: actual.vez + 1 }));
    anterior.current = pedido !== null;
  }, [pedido]);

  return { ...panel, abrir, cerrar };
}

export function PanelCatalogo({ abierto, titulo, descripcion, onCerrar, children }: { abierto: boolean; titulo: ReactNode; descripcion: ReactNode; onCerrar: () => void; children: ReactNode }) {
  return (
    <Sheet open={abierto} onOpenChange={(open) => !open && !hayListaAbierta() && onCerrar()}>
      <SheetContent className="flex w-full flex-col gap-5 overflow-y-auto p-5 sm:max-w-md">
        <SheetHeader className="space-y-1 pr-8 text-left">
          <SheetTitle className="font-[family-name:var(--font-landing)] text-xl font-semibold leading-tight">{titulo}</SheetTitle>
          <SheetDescription>{descripcion}</SheetDescription>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}

export function CampoPanel({ id, etiqueta, ayuda, error, className, children }: { id: string; etiqueta: string; ayuda?: ReactNode; error?: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{etiqueta}</Label>
      {children}
      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>
      ) : ayuda ? (
        <p className="text-sm text-muted-foreground">{ayuda}</p>
      ) : null}
    </div>
  );
}

export function Interruptor({ id, titulo, ayuda, valor, onCambio }: { id: string; titulo: string; ayuda?: string; valor: boolean; onCambio: (valor: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <Label htmlFor={id} className="leading-5">{titulo}</Label>
        {ayuda ? <p className="text-sm text-muted-foreground">{ayuda}</p> : null}
      </div>
      <Switch id={id} checked={valor} onCheckedChange={onCambio} className="data-[state=checked]:bg-cyan-700 dark:data-[state=checked]:bg-cyan-400" />
    </div>
  );
}

export function BotonesPanel({ guardar, ocupado, onCancelar }: { guardar: string; ocupado: boolean; onCancelar: () => void }) {
  return (
    <div className="sticky -bottom-5 -mx-5 -mb-5 mt-auto flex gap-2 border-t bg-background p-5 dark:bg-neutral-950 [&>button]:h-11 [&>button]:flex-1">
      <Button type="button" variant="outline" onClick={onCancelar}>Cancelar</Button>
      <Button type="submit" variant="brand" disabled={ocupado}>{ocupado ? "Guardando…" : guardar}</Button>
    </div>
  );
}

/**
 * Ejecuta una acción del servidor, avisa cómo salió y actualiza la pantalla. Ignora los clics repetidos.
 * Sin el texto `listo` no avisa del éxito: es para pantallas donde el resultado ya se ve.
 */
export function useAccion() {
  const router = useRouter();
  const enCurso = useRef(false);
  const [ocupado, setOcupado] = useState(false);

  const ejecutar = async (accion: () => Promise<Resultado>, listo?: string) => {
    if (enCurso.current) return false;
    enCurso.current = true;
    setOcupado(true);
    try {
      const resultado = await accion();
      if (!resultado.success) {
        toast.error(resultado.error);
        return false;
      }
      if (listo) toast.success(listo);
      router.refresh();
      return true;
    } catch {
      toast.error("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
      return false;
    } finally {
      enCurso.current = false;
      setOcupado(false);
    }
  };

  return { ocupado, ejecutar };
}
