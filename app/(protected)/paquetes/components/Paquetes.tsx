"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { precioDelPeriodo } from "@/lib/precio-paquete";
import { cn } from "@/lib/utils";
import { dolares, PERIODOS } from "../../tenants/clinicas-tipos";
import { cambiarEstadoPaquete, crearPaquetesSugeridos, guardarPaquete, type Paquete } from "../actions";
import { paqueteSchema } from "../schema";

const SIN_CONEXION = "No se pudo completar. Revisa tu conexión e intenta de nuevo.";

const PRECIOS = [
  { campo: "precioTrimestral", label: "3 meses", meses: 3 },
  { campo: "precioSemestral", label: "6 meses", meses: 6 },
  { campo: "precioAnual", label: "1 año", meses: 12 },
] as const;

export function Paquetes({ paquetes, puedeGestionar }: { paquetes: Paquete[]; puedeGestionar: boolean }) {
  const router = useRouter();
  const [editando, setEditando] = useState<Paquete | "nuevo" | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const hacer = async (accion: () => Promise<{ success: true } | { success: false; error: string }>, exito: string) => {
    setOcupado(true);
    try {
      const resultado = await accion();
      if (!resultado.success) return void toast.error(resultado.error);
      toast.success(exito);
      router.refresh();
    } catch {
      toast.error(SIN_CONEXION);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight">Paquetes</h1>
          <p className="mt-1 text-sm text-muted-foreground">Lo que puede contratar una clínica. Los precios nuevos valen desde el próximo pago.</p>
        </div>
        {puedeGestionar ? (
          <Button type="button" variant="brand" className="h-10" onClick={() => setEditando("nuevo")}>
            <Plus aria-hidden />
            Nuevo paquete
          </Button>
        ) : null}
      </header>

      {paquetes.length === 0 ? (
        <div className="mt-4 rounded-xl border bg-background px-5 py-12 text-center">
          <p className="text-[15px]">Todavía no hay paquetes, así que nadie puede registrarse.</p>
          {puedeGestionar ? <Button type="button" variant="outline" className="mt-4 h-11" disabled={ocupado} onClick={() => hacer(crearPaquetesSugeridos, "Paquetes creados")}>Crear tres paquetes de ejemplo</Button> : null}
        </div>
      ) : (
        <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {paquetes.map((paquete) => (
            <li key={paquete.id} className={cn("flex flex-col rounded-xl border bg-background p-5", !paquete.activo && "border-dashed bg-transparent")}>
              <div className="flex items-baseline justify-between gap-3">
                <h2 data-no-auto-translate="true" className="font-[family-name:var(--font-landing)] text-lg font-semibold tracking-tight">{paquete.nombre}</h2>
                <p className="shrink-0 text-sm text-muted-foreground">{paquete.activo ? `${paquete.clinicas} ${paquete.clinicas === 1 ? "clínica" : "clínicas"}` : "Oculto"}</p>
              </div>
              <p className="mt-2 font-[family-name:var(--font-landing)] text-[1.75rem] font-bold leading-9 tracking-tight tabular-nums">
                {dolares(paquete.precio)} <span className="text-sm font-normal tracking-normal text-muted-foreground">al mes</span>
              </p>
              <p className="mt-2 text-sm text-muted-foreground">Hasta {paquete.maxUsuarios} {paquete.maxUsuarios === 1 ? "usuario" : "usuarios"}, {paquete.trialDias ? `${paquete.trialDias} días de prueba` : "sin prueba gratis"}</p>
              <dl className="mt-4 space-y-1.5 border-t pt-4 text-[15px]">
                {PERIODOS.slice(1).map((periodo) => {
                  const precio = precioDelPeriodo(paquete, periodo.value);
                  const ahorro = paquete.precio > 0 ? Math.round((1 - precio / (paquete.precio * periodo.meses)) * 100) : 0;
                  return (
                    <div key={periodo.value} className="flex items-baseline justify-between gap-3">
                      <dt className="text-muted-foreground">{periodo.meses === 12 ? "1 año" : `${periodo.meses} meses`}</dt>
                      <dd className="tabular-nums">
                        {ahorro > 0 ? <span className="mr-2 text-sm text-emerald-700 dark:text-emerald-400">ahorra {ahorro}%</span> : null}
                        <span className="font-medium">{dolares(precio)}</span>
                      </dd>
                    </div>
                  );
                })}
              </dl>
              {paquete.descripcion ? <p className="mt-4 text-sm text-muted-foreground">{paquete.descripcion}</p> : null}
              {puedeGestionar ? (
                <div className="mt-auto flex gap-2 pt-5">
                  <Button type="button" variant="outline" className="h-10 flex-1" onClick={() => setEditando(paquete)}>Editar</Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-10 flex-1"
                    disabled={ocupado}
                    title={paquete.activo ? "Deja de ofrecerse. Quienes ya lo tienen lo conservan." : undefined}
                    onClick={() => hacer(() => cambiarEstadoPaquete(paquete.id, !paquete.activo), paquete.activo ? "Paquete oculto. Quienes ya lo tienen lo conservan." : "Paquete disponible")}
                  >
                    {paquete.activo ? "Dejar de ofrecer" : "Volver a ofrecer"}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={editando !== null} onOpenChange={(open) => !open && setEditando(null)}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
          {editando ? (
            <FormularioPaquete
              paquete={editando === "nuevo" ? null : editando}
              onGuardado={() => {
                setEditando(null);
                router.refresh();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function FormularioPaquete({ paquete, onGuardado }: { paquete: Paquete | null; onGuardado: () => void }) {
  const [mensual, setMensual] = useState(paquete ? String(paquete.precio) : "");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  const guardar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const campos = new FormData(event.currentTarget);
    const texto = (campo: string) => String(campos.get(campo) ?? "").trim();
    const numero = (campo: string) => (texto(campo) ? Number(texto(campo)) : NaN);
    const opcional = (campo: string) => (texto(campo) ? Number(texto(campo)) : null);

    const revisado = paqueteSchema.safeParse({
      nombre: texto("nombre"),
      descripcion: texto("descripcion"),
      precio: numero("precio"),
      precioTrimestral: opcional("precioTrimestral"),
      precioSemestral: opcional("precioSemestral"),
      precioAnual: opcional("precioAnual"),
      maxUsuarios: numero("maxUsuarios"),
      trialDias: opcional("trialDias") ?? 0,
    });
    if (!revisado.success) return setError(revisado.error.issues[0].message);

    setError("");
    setGuardando(true);
    try {
      const resultado = await guardarPaquete(paquete?.id ?? null, revisado.data);
      if (!resultado.success) return setError(resultado.error);
      toast.success(paquete ? "Paquete guardado" : "Paquete creado");
      onGuardado();
    } catch {
      setError(SIN_CONEXION);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={guardar} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle className="font-[family-name:var(--font-landing)] text-xl">{paquete ? `Editar ${paquete.nombre}` : "Nuevo paquete"}</DialogTitle>
        <DialogDescription>{paquete?.clinicas ? `Lo ${paquete.clinicas === 1 ? "usa 1 clínica" : `usan ${paquete.clinicas} clínicas`}.` : "Los precios son en dólares."}</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="paquete-nombre">Nombre</Label>
          <Input id="paquete-nombre" name="nombre" className="h-11" defaultValue={paquete?.nombre} autoComplete="off" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="paquete-precio">Precio al mes (US$)</Label>
          <Input id="paquete-precio" name="precio" type="number" inputMode="decimal" min={0} step="0.01" className="h-11" value={mensual} onChange={(event) => setMensual(event.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="paquete-usuarios">Usuarios que permite</Label>
          <Input id="paquete-usuarios" name="maxUsuarios" type="number" inputMode="numeric" min={1} className="h-11" defaultValue={paquete?.maxUsuarios} />
        </div>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">Precio si paga por adelantado (US$)</legend>
        <div className="mt-2 grid grid-cols-3 gap-3">
          {PRECIOS.map(({ campo, label, meses }) => (
            <div key={campo} className="space-y-1.5">
              <Label htmlFor={`paquete-${campo}`} className="font-normal text-muted-foreground">{label}</Label>
              <Input
                id={`paquete-${campo}`}
                name={campo}
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className="h-11"
                defaultValue={paquete?.[campo] ?? ""}
                placeholder={Number(mensual) > 0 ? String(Math.round(Number(mensual) * meses * 100) / 100) : ""}
              />
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-sm text-muted-foreground">Déjalo vacío si no hay descuento.</p>
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="paquete-prueba">Días de prueba gratis</Label>
        <Input id="paquete-prueba" name="trialDias" type="number" inputMode="numeric" min={0} max={60} className="h-11" defaultValue={paquete?.trialDias ?? 14} aria-describedby="paquete-prueba-ayuda" />
        <p id="paquete-prueba-ayuda" className="text-sm text-muted-foreground">Con 0, la clínica paga al registrarse.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="paquete-descripcion">Descripción</Label>
        <Input id="paquete-descripcion" name="descripcion" className="h-11" defaultValue={paquete?.descripcion} autoComplete="off" />
      </div>
      {error ? <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
      <Button type="submit" variant="brand" className="h-11 w-full" disabled={guardando}>{guardando ? "Guardando…" : paquete ? "Guardar cambios" : "Crear paquete"}</Button>
    </form>
  );
}
