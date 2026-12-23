"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { diasEntre, esDia, sumarMeses, textoDia } from "@/lib/fecha-clinica";
import { guardarPlanClinica } from "../actions";
import { dolares, periodoDe, PERIODOS, type PaqueteOpcion, type Periodo } from "../clinicas-tipos";

type Plan = { id: string; paqueteId: string | null; periodo: string; vence: string | null; enPrueba: boolean; hoy: string; usuarios: number };

export function PlanClinica({ plan, paquetes }: { plan: Plan; paquetes: PaqueteOpcion[] }) {
  const router = useRouter();
  const inicial = {
    paqueteId: plan.paqueteId ?? "",
    periodoPlan: periodoDe(plan.periodo).value as Periodo,
    vence: plan.vence ?? plan.hoy,
    enPrueba: plan.enPrueba,
  };
  const [datos, setDatos] = useState(inicial);
  const [guardando, setGuardando] = useState(false);

  const paquete = paquetes.find((opcion) => opcion.id === datos.paqueteId);
  const cambiado = JSON.stringify(datos) !== JSON.stringify(inicial);
  const dias = esDia(datos.vence) ? diasEntre(plan.hoy, datos.vence) : null;
  // Al renovar, el tiempo se suma a lo que le queda; si ya venció, cuenta desde hoy.
  const sumar = (meses: number) => {
    const base = plan.vence && plan.vence > plan.hoy ? plan.vence : plan.hoy;
    setDatos((previos) => ({ ...previos, vence: sumarMeses(base, meses), enPrueba: false }));
  };

  const guardar = async (event: FormEvent) => {
    event.preventDefault();
    setGuardando(true);
    try {
      const resultado = await guardarPlanClinica({ id: plan.id, ...datos });
      if (!resultado.success) return void toast.error(resultado.error);
      if (resultado.aviso) toast.warning(resultado.aviso);
      else toast.success("Plan guardado");
      router.refresh();
    } catch {
      toast.error("No se pudo completar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={guardar} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="plan-paquete">Paquete</Label>
          <NativeSelect id="plan-paquete" value={datos.paqueteId} onChange={(event) => setDatos((previos) => ({ ...previos, paqueteId: event.target.value }))}>
            {datos.paqueteId ? null : <option value="">Elegir paquete</option>}
            {paquetes.filter((opcion) => opcion.activo || opcion.id === plan.paqueteId).map((opcion) => (
              <option key={opcion.id} value={opcion.id}>{opcion.nombre}, hasta {opcion.maxUsuarios} usuarios</option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="plan-periodo">Paga cada</Label>
          <NativeSelect id="plan-periodo" value={datos.periodoPlan} onChange={(event) => setDatos((previos) => ({ ...previos, periodoPlan: event.target.value as Periodo }))}>
            {PERIODOS.map((periodo) => (
              <option key={periodo.value} value={periodo.value}>
                {periodo.meses === 1 ? "Mes" : `${periodo.meses} meses`}{paquete ? `: ${dolares(paquete.precios[periodo.value])}` : ""}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="plan-vence">Tiene acceso hasta</Label>
        <div className="flex flex-wrap gap-2">
          <Input id="plan-vence" type="date" className="h-11 w-44" value={datos.vence} onChange={(event) => setDatos((previos) => ({ ...previos, vence: event.target.value }))} />
          {PERIODOS.map((periodo) => (
            <Button key={periodo.value} type="button" variant="outline" className="h-11" onClick={() => sumar(periodo.meses)}>
              +{periodo.meses === 12 ? "1 año" : periodo.meses === 1 ? "1 mes" : `${periodo.meses} meses`}
            </Button>
          ))}
        </div>
        <p className={dias !== null && dias < 0 ? "text-sm font-medium text-red-700 dark:text-red-400" : "text-sm text-muted-foreground"}>
          {dias === null
            ? "Elige una fecha."
            : dias < 0
              ? "Con esa fecha queda vencida y su equipo solo podrá abrir la pantalla de pago."
              : `Podrá entrar hasta el ${textoDia(datos.vence, "d 'de' MMMM 'de' yyyy")} inclusive.`}
        </p>
      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
        <Switch checked={datos.enPrueba} onCheckedChange={(enPrueba) => setDatos((previos) => ({ ...previos, enPrueba }))} />
        Está en prueba gratis
      </label>

      {paquete && plan.usuarios > paquete.maxUsuarios ? (
        <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Tiene {plan.usuarios} usuarios activos y este paquete permite {paquete.maxUsuarios}. Nadie pierde el acceso, pero no podrá agregar más.</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="brand" className="h-11" disabled={guardando || !cambiado || !datos.paqueteId || dias === null}>{guardando ? "Guardando…" : "Guardar plan"}</Button>
        {cambiado ? <Button type="button" variant="ghost" className="h-11" onClick={() => setDatos(inicial)}>Descartar</Button> : null}
      </div>
    </form>
  );
}
