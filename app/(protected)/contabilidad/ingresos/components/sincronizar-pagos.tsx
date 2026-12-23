"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { syncIngresosFromPagos } from "../../actions";

export function SincronizarPagos() {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [faltan, setFaltan] = useState(0);

  async function sincronizar() {
    setOcupado(true);
    let total = 0;
    try {
      while (true) {
        const lote = await syncIngresosFromPagos();
        if (!lote.ok) {
          toast.error(lote.message);
          break;
        }
        total += lote.hechos;
        setFaltan(lote.faltan);
        // Sin avances no tiene sentido repetir: lo que queda tiene un problema que hay que revisar.
        if (lote.faltan && lote.hechos) continue;
        if (lote.fallidos) toast.error(`${lote.fallidos + lote.faltan} pagos no se pudieron sincronizar. Los demás quedaron al día.`);
        else if (total) toast.success(total === 1 ? "1 ingreso actualizado" : `${total} ingresos actualizados`);
        else toast.success("Todo estaba al día");
        break;
      }
    } catch {
      toast.error("Se interrumpió la sincronización. Lo que alcanzó a guardarse quedó bien; vuelve a intentarlo.");
    } finally {
      setOcupado(false);
      setFaltan(0);
      router.refresh();
    }
  }

  return (
    <Button type="button" disabled={ocupado} onClick={sincronizar}>
      {!ocupado ? "Sincronizar pagos" : faltan ? `Sincronizando, faltan ${faltan}` : "Sincronizando…"}
    </Button>
  );
}
