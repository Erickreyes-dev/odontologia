import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** Estado de una cita en texto. El color solo acompaña: siempre se lee la palabra. */
export function EstadoCita({ estado, className }: { estado: string; className?: string }) {
  if (estado === "atendida") {
    return (
      <span className={cn("inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400", className)}>
        <Check className="size-3.5" aria-hidden />
        Atendida
      </span>
    );
  }
  if (estado === "cancelada") return <span className={cn("text-xs font-medium text-muted-foreground", className)}>Cancelada</span>;
  return <span className={cn("text-xs font-medium text-cyan-800 dark:text-cyan-300", className)}>Programada</span>;
}
