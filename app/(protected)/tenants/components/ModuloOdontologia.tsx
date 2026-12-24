"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cambiarOdontologia } from "../actions";

export function ModuloOdontologia({ id, activo }: { id: string; activo: boolean }) {
  const router = useRouter();
  const [puesto, setPuesto] = useState(activo);
  const [guardando, setGuardando] = useState(false);

  const cambiar = async (nuevo: boolean) => {
    setPuesto(nuevo);
    setGuardando(true);
    try {
      const resultado = await cambiarOdontologia(id, nuevo);
      if (!resultado.success) {
        setPuesto(!nuevo);
        return void toast.error(resultado.error);
      }
      toast.success(nuevo ? "Odontología activada" : "Ahora es un consultorio general");
      router.refresh();
    } catch {
      setPuesto(!nuevo);
      toast.error("No se pudo completar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <Label htmlFor="modulo-odontologia" className="text-[15px]">Odontología</Label>
        <p id="modulo-odontologia-ayuda" className="mt-1 max-w-prose text-sm text-muted-foreground">
          {puesto
            ? "Tiene odontograma y preguntas de la boca. En Médicos se elige quién atiende odontología."
            : "Es un consultorio general. Al activarla aparece el odontograma para los médicos que se marquen en Médicos."}
        </p>
      </div>
      <Switch id="modulo-odontologia" aria-describedby="modulo-odontologia-ayuda" className="mt-0.5" checked={puesto} disabled={guardando} onCheckedChange={cambiar} />
    </div>
  );
}
