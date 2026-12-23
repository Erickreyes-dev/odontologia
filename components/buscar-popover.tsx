"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type BuscarItem = {
  id: string;
  label: string;
  /** Agrupa la lista. Sin grupo, sale corrida. */
  group?: string;
  icon?: ReactNode;
  detail?: ReactNode;
  /** Texto que también se busca pero no se muestra completo, como la identidad. */
  keywords?: string;
  disabled?: boolean;
  selected?: boolean;
};

/** Con miles de pacientes, dibujar toda la lista trabaría el buscador. */
const MAX_VISIBLE = 60;

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Lista con buscador: se abre, se escriben unas letras y Enter elige la primera. */
export function BuscarPopover({
  trigger,
  items,
  placeholder,
  emptyText = "Sin resultados",
  onPick,
}: {
  trigger: ReactNode;
  items: BuscarItem[];
  placeholder: string;
  emptyText?: string;
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);

  const groups = useMemo(() => {
    const query = normalize(search.trim());
    const found = items
      .filter((item) => normalize(`${item.group ?? ""} ${item.label} ${item.keywords ?? ""}`).includes(query))
      .slice(0, MAX_VISIBLE);
    return Array.from(new Set(found.map((item) => item.group ?? ""))).map((group) => ({
      group,
      items: found.filter((item) => (item.group ?? "") === group),
    }));
  }, [items, search]);

  const change = (next: boolean) => {
    // Un panel o ventana no deja escribir ni desplazarse fuera de él, así que la lista se dibuja adentro.
    if (next) setContainer(triggerRef.current?.closest<HTMLElement>("[role=dialog]") ?? null);
    setOpen(next);
    if (!next) setSearch("");
  };

  const pick = (id: string) => {
    onPick(id);
    change(false);
  };

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger ref={triggerRef} asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        className="w-[min(20rem,calc(100vw-2rem))] p-0"
        container={container ?? undefined}
        align="start"
        collisionPadding={8}
        // El panel que la contiene atiende Escape primero y la lista no se entera, así que se cierra aquí.
        onKeyDown={(event) => event.key === "Escape" && change(false)}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus();
        }}
      >
        <div className="border-b p-2">
          <Input
            ref={inputRef}
            aria-label={placeholder}
            placeholder={placeholder}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              const first = groups.flatMap((group) => group.items).find((item) => !item.disabled);
              if (first) pick(first.id);
            }}
          />
        </div>
        <div className="max-h-64 overflow-y-auto p-1">
          {groups.map(({ group, items: groupItems }) => (
            <div key={group} role="group" aria-label={group || placeholder}>
              {group ? <p className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">{group}</p> : null}
              {groupItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  aria-pressed={item.selected}
                  onClick={() => pick(item.id)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
                    item.selected && "bg-accent font-medium",
                  )}
                >
                  {item.icon}
                  <span className="min-w-0 flex-1">{item.label}</span>
                  {item.detail ? <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{item.detail}</span> : null}
                </button>
              ))}
            </div>
          ))}
          {groups.length === 0 ? <p className="px-2 py-3 text-sm text-muted-foreground">{emptyText}</p> : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
