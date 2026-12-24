"use client";

import { ArrowRight, Check, Play, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { duracionTexto, moduloTutorial, sinTildes } from "@/lib/tutoriales";
import type { Tutorial } from "@/lib/tutoriales-datos";
import { cn } from "@/lib/utils";

const TITULO = "font-[family-name:var(--font-landing)] font-semibold tracking-tight";
const VISTOS = "tutoriales-vistos";

export function Tutoriales({ tutoriales, abribles, inicial }: { tutoriales: Tutorial[]; abribles: string[]; inicial: string | null }) {
  const [busqueda, setBusqueda] = useState("");
  const [abierto, setAbierto] = useState(() => tutoriales.find((tutorial) => tutorial.id === inicial || tutorial.modulo === inicial)?.id ?? null);
  const [vistos, setVistos] = useState<string[]>([]);
  const reproductor = useRef<HTMLElement>(null);

  useEffect(() => {
    try {
      const guardados = JSON.parse(localStorage.getItem(VISTOS) ?? "[]");
      if (Array.isArray(guardados)) setVistos(guardados);
    } catch {
      // Sin memoria del navegador, solo no se marcan los ya vistos.
    }
  }, []);

  const encontrados = useMemo(() => {
    const palabras = sinTildes(busqueda).split(/\s+/).filter(Boolean);
    if (!palabras.length) return tutoriales;
    return tutoriales.filter((tutorial) => {
      const modulo = moduloTutorial(tutorial.modulo);
      const texto = sinTildes([modulo?.nombre, modulo?.palabras, tutorial.titulo, tutorial.descripcion].join(" "));
      return palabras.every((palabra) => texto.includes(palabra));
    });
  }, [busqueda, tutoriales]);

  const actual = tutoriales.find((tutorial) => tutorial.id === abierto);
  const siguiente = actual ? tutoriales[tutoriales.indexOf(actual) + 1] : undefined;
  const modulo = actual ? moduloTutorial(actual.modulo) : undefined;

  const abrir = (id: string | null) => {
    setAbierto(id);
    window.history.replaceState(null, "", id ? `/tutoriales?ver=${id}` : "/tutoriales");
    if (id) requestAnimationFrame(() => reproductor.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  const marcarVisto = (id: string) => {
    const nuevos = [...new Set([...vistos, id])];
    setVistos(nuevos);
    try {
      localStorage.setItem(VISTOS, JSON.stringify(nuevos));
    } catch {
      // Igual que arriba.
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-2 py-6 sm:px-4">
      <h1 className={cn(TITULO, "text-3xl")}>Tutoriales</h1>
      <p className="mt-1 text-muted-foreground">Videos cortos que te enseñan qué hacer en cada parte del sistema.</p>

      {actual ? (
        <section ref={reproductor} aria-label={actual.titulo} className="mt-6 scroll-mt-20 overflow-hidden rounded-xl border bg-background">
          <video
            key={actual.id}
            src={actual.video}
            poster={actual.imagen ?? undefined}
            controls
            autoPlay
            playsInline
            controlsList="nodownload"
            onEnded={() => marcarVisto(actual.id)}
            className="aspect-video max-h-[70svh] w-full bg-slate-950"
          />
          <div className="flex flex-wrap items-start justify-between gap-4 p-5">
            <div className="min-w-0 flex-1 basis-80">
              <h2 className={cn(TITULO, "text-xl")}>{actual.titulo}</h2>
              <p className="mt-1 max-w-[65ch] whitespace-pre-line text-muted-foreground">{actual.descripcion}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {modulo && abribles.includes(modulo.key) ? (
                <Button asChild variant="brand" className="h-11"><Link href={modulo.url}>Ir a {modulo.nombre}</Link></Button>
              ) : null}
              {siguiente ? (
                <Button type="button" variant="outline" className="h-11" onClick={() => abrir(siguiente.id)}>Siguiente video <ArrowRight aria-hidden /></Button>
              ) : null}
              <Button type="button" variant="ghost" className="h-11" onClick={() => abrir(null)}>Cerrar</Button>
            </div>
          </div>
        </section>
      ) : null}

      {tutoriales.length ? (
        <>
          <div className="relative mt-6 max-w-xl">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              value={busqueda}
              onChange={(evento) => setBusqueda(evento.target.value)}
              aria-label="Buscar un tutorial"
              placeholder="¿Qué quieres aprender?"
              className="h-12 bg-background pl-11 pr-11 text-base [&::-webkit-search-cancel-button]:hidden"
            />
            {busqueda ? (
              <button type="button" aria-label="Borrar la búsqueda" onClick={() => setBusqueda("")} className="absolute right-1 top-1 grid size-10 place-items-center rounded-md text-muted-foreground hover:text-foreground">
                <X className="size-4" aria-hidden />
              </button>
            ) : null}
          </div>
          <p className="sr-only" role="status">{busqueda ? `${encontrados.length} videos encontrados` : ""}</p>

          {encontrados.length ? (
            <ul className="mt-6 grid gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
              {encontrados.map((tutorial) => (
                <li key={tutorial.id}>
                  <button type="button" onClick={() => abrir(tutorial.id)} aria-current={tutorial.id === abierto || undefined} className="group block w-full rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-600">
                    <span className={cn("relative block aspect-video overflow-hidden rounded-xl border bg-slate-900", tutorial.id === abierto && "ring-2 ring-cyan-600 ring-offset-2 ring-offset-background")}>
                      {/* La imagen llega con un enlace que vence: no se puede optimizar ni guardar en caché. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {tutorial.imagen ? <img src={tutorial.imagen} alt="" loading="lazy" className="size-full object-cover" /> : null}
                      <span className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-white text-slate-950 shadow-md transition-transform group-hover:scale-110 motion-reduce:transition-none">
                        <Play className="size-5 translate-x-px fill-current" aria-hidden />
                      </span>
                      {tutorial.duracion ? <span className="absolute bottom-3 right-3 rounded-md bg-slate-950/80 px-2 py-0.5 text-sm font-medium tabular-nums text-white">{duracionTexto(tutorial.duracion)}</span> : null}
                    </span>
                    <span className="mt-3 flex items-center gap-2">
                      <span className={cn(TITULO, "text-lg group-hover:underline group-hover:underline-offset-4")}>{moduloTutorial(tutorial.modulo)?.nombre ?? tutorial.titulo}</span>
                      {vistos.includes(tutorial.id) ? <span className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><Check className="size-4" aria-hidden />Visto</span> : null}
                    </span>
                    <span className="mt-0.5 block text-[15px] text-muted-foreground">{tutorial.titulo}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-8">
              <p className="font-medium">No hay un video sobre “{busqueda.trim()}”.</p>
              <p className="mt-1 text-muted-foreground">Prueba con otra palabra, como cita, cobro o paciente.</p>
              <Button type="button" variant="outline" className="mt-4 h-11" onClick={() => setBusqueda("")}>Ver todos los videos</Button>
            </div>
          )}
        </>
      ) : (
        <p className="mt-8 text-muted-foreground">Estamos preparando los videos. Vuelve pronto.</p>
      )}
    </div>
  );
}
