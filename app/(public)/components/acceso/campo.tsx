"use client";

import { Eye, EyeOff } from "lucide-react";
import { forwardRef, useId, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const estilo = "h-11 bg-background text-base focus-visible:ring-2 focus-visible:ring-cyan-600 md:text-[15px]";

type Props = Omit<ComponentPropsWithoutRef<"input">, "id"> & { etiqueta: string; ayuda?: ReactNode; error?: string; sufijo?: string };

/** Campo con etiqueta, ayuda y error unidos, para que un lector de pantalla los lea juntos. */
export const Campo = forwardRef<HTMLInputElement, Props>(({ etiqueta, ayuda, error, sufijo, className, ...props }, ref) => {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {etiqueta}
      </label>
      <div className="relative">
        <Input
          {...props}
          ref={ref}
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={ayuda || error ? `${id}-nota` : undefined}
          className={cn(estilo, error && "border-red-600 dark:border-red-500", sufijo && "pr-[9.75rem]", className)}
        />
        {sufijo ? (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">{sufijo}</span>
        ) : null}
      </div>
      <Nota id={`${id}-nota`} error={error} ayuda={ayuda} />
    </div>
  );
});
Campo.displayName = "Campo";

type ClaveProps = Omit<Props, "type" | "sufijo"> & { textos: { mostrar: string; ocultar: string } };

export const CampoClave = forwardRef<HTMLInputElement, ClaveProps>(({ etiqueta, ayuda, error, textos, className, ...props }, ref) => {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {etiqueta}
      </label>
      <div className="relative">
        <Input
          {...props}
          ref={ref}
          id={id}
          type={visible ? "text" : "password"}
          aria-invalid={Boolean(error)}
          aria-describedby={ayuda || error ? `${id}-nota` : undefined}
          className={cn(estilo, "pr-12", error && "border-red-600 dark:border-red-500", className)}
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? textos.ocultar : textos.mostrar}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600"
        >
          {visible ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
        </button>
      </div>
      <Nota id={`${id}-nota`} error={error} ayuda={ayuda} />
    </div>
  );
});
CampoClave.displayName = "CampoClave";

function Nota({ id, error, ayuda }: { id: string; error?: string; ayuda?: ReactNode }) {
  if (error) {
    return (
      <p id={id} role="alert" className="text-sm text-red-700 dark:text-red-400">
        {error}
      </p>
    );
  }
  return ayuda ? (
    <p id={id} className="text-sm text-muted-foreground">
      {ayuda}
    </p>
  ) : null;
}

export function Separador({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      {children}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
