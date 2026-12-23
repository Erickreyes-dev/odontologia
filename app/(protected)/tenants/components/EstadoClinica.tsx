import { cn } from "@/lib/utils";
import { ESTADOS, type EstadoClinica as Estado } from "../clinicas-tipos";

const COLOR: Record<Estado, [punto: string, texto: string]> = {
  "al-dia": ["bg-emerald-600 dark:bg-emerald-400", "text-emerald-800 dark:text-emerald-300"],
  prueba: ["bg-sky-600 dark:bg-sky-400", "text-sky-800 dark:text-sky-300"],
  "por-vencer": ["bg-amber-500 dark:bg-amber-400", "text-amber-800 dark:text-amber-300"],
  vencida: ["bg-red-600 dark:bg-red-400", "text-red-700 dark:text-red-300"],
  "sin-pagar": ["bg-slate-400", "text-muted-foreground"],
  desactivada: ["bg-slate-400", "text-muted-foreground"],
};

export function EstadoClinica({ estado, className }: { estado: Estado; className?: string }) {
  const [punto, texto] = COLOR[estado];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium", texto, className)}>
      <span className={cn("size-2 shrink-0 rounded-full", punto)} aria-hidden />
      {ESTADOS[estado]}
    </span>
  );
}
