"use client";

import Link from "next/link";
import { useTransition } from "react";
import { Check, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import { marcarSolicitudRespondida } from "../agenda-actions";
import type { Solicitud } from "../agenda-tipos";

type Props = { solicitudes: Solicitud[]; hoy: string; puedeCrear: boolean; puedeMarcar: boolean; onAgendar: (solicitud: Solicitud) => void };

export function SolicitudesWeb({ solicitudes, hoy, puedeCrear, puedeMarcar, onAgendar }: Props) {
  const router = useRouter();
  const [guardando, startTransition] = useTransition();

  const marcar = (solicitud: Solicitud, respondida: boolean) =>
    startTransition(async () => {
      const resultado = await marcarSolicitudRespondida(solicitud.id, respondida);
      if (!resultado.success) {
        toast.error(resultado.error);
        return;
      }
      router.refresh();
      if (respondida) {
        toast.success(`Solicitud de ${solicitud.nombre} respondida`, { action: { label: "Deshacer", onClick: () => marcar(solicitud, false) } });
      }
    });

  return (
    <section id="solicitudes" aria-label="Solicitudes de tu página" className="scroll-mt-4 rounded-xl border bg-background p-4">
      <h2 className="font-semibold">Solicitudes de tu página</h2>
      <p className="text-sm text-muted-foreground">
        {solicitudes.length === 0
          ? "Nadie espera respuesta."
          : solicitudes.length === 1
            ? "1 paciente espera respuesta"
            : `${solicitudes.length} pacientes esperan respuesta`}
      </p>
      {solicitudes.length > 0 ? (
        <ul className="mt-2 max-h-[26rem] divide-y overflow-y-auto border-t">
          {solicitudes.map((solicitud) => {
            const vencida = solicitud.dia < hoy;
            return (
              <li key={solicitud.id} className="flex items-center gap-1 py-3 last:pb-0">
                <div className="min-w-0 flex-1 text-sm">
                  <h3 data-no-auto-translate="true" className="truncate font-semibold">{solicitud.nombre}</h3>
                  <p className="line-clamp-2 text-muted-foreground">{solicitud.motivo}</p>
                  <p className={cn("text-muted-foreground", vencida && "font-medium text-amber-800 dark:text-amber-300")}>
                    {vencida ? "Pidió" : "Pide"} {textoDia(solicitud.dia, "EEE d 'de' MMM")}
                  </p>
                </div>
                {puedeCrear ? (
                  <Button type="button" variant="outline" size="sm" className="h-9 text-sm" onClick={() => onAgendar(solicitud)}>
                    Agendar
                  </Button>
                ) : null}
                {puedeMarcar ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="ghost" size="icon" className="-mr-2" disabled={guardando} aria-label={`Más opciones de ${solicitud.nombre}`}>
                        <MoreHorizontal aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem asChild>
                        <a href={`tel:${solicitud.telefono.replace(/[^\d+]/g, "")}`}>Llamar al {solicitud.telefono}</a>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <a href={`mailto:${solicitud.correo}`}>Escribir a {solicitud.correo}</a>
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => marcar(solicitud, true)}>
                        <Check aria-hidden />
                        Ya le respondí
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <Link href="/reservaciones-citas" prefetch={false} className="mt-3 inline-block text-sm font-medium text-cyan-800 hover:underline dark:text-cyan-300">
        Ver todas las solicitudes
      </Link>
    </section>
  );
}
