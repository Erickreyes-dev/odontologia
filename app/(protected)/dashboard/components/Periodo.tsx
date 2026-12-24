"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { format, parseISO } from "date-fns";
import { CalendarDays } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import { rangosRapidos, type Rango } from "../inicio-tipos";

const url = ({ desde, hasta }: Rango) => `/dashboard?desde=${desde}&hasta=${hasta}`;
const aDia = (fecha: Date) => format(fecha, "yyyy-MM-dd");

export function Periodo({ rango, hoy }: { rango: Rango; hoy: string }) {
  const router = useRouter();
  const celular = useIsMobile();
  const [abierto, setAbierto] = useState(false);
  const [elegido, setElegido] = useState<DateRange | undefined>();
  const rapidos = rangosRapidos(hoy);
  const actual = rapidos.find((opcion) => opcion.desde === rango.desde && opcion.hasta === rango.hasta);

  const abrir = (abre: boolean) => {
    if (abre) setElegido({ from: parseISO(rango.desde), to: parseISO(rango.hasta) });
    setAbierto(abre);
  };
  const ver = () => {
    if (!elegido?.from) return;
    setAbierto(false);
    router.push(url({ desde: aDia(elegido.from), hasta: aDia(elegido.to ?? elegido.from) }), { scroll: false });
  };

  return (
    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <nav aria-label="Período" className="grid flex-1 grid-cols-4 gap-1 rounded-lg border bg-background p-1 sm:flex sm:flex-none">
        {rapidos.map((opcion) => (
          <Link
            key={opcion.nombre}
            href={url(opcion)}
            scroll={false}
            prefetch={false}
            aria-current={actual === opcion ? "true" : undefined}
            className={cn(
              "flex h-8 items-center justify-center whitespace-nowrap rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 sm:px-3",
              actual === opcion && "bg-cyan-50 font-semibold text-cyan-900 dark:bg-cyan-950 dark:text-cyan-100",
            )}
          >
            {opcion.nombre}
          </Link>
        ))}
      </nav>
      <Popover open={abierto} onOpenChange={abrir}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" className={cn("h-10 w-full sm:w-auto", !actual && "border-cyan-700 dark:border-cyan-400")}>
            <CalendarDays aria-hidden />
            {actual ? "Otras fechas" : `${textoDia(rango.desde, "d MMM")} al ${textoDia(rango.hasta, "d MMM")}`}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="end">
          <Calendar mode="range" defaultMonth={elegido?.from} selected={elegido} onSelect={setElegido} numberOfMonths={celular ? 1 : 2} disabled={{ after: parseISO(hoy) }} />
          <div className="border-t p-3">
            <Button type="button" variant="brand" className="h-10 w-full" disabled={!elegido?.from} onClick={ver}>Ver estas fechas</Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
