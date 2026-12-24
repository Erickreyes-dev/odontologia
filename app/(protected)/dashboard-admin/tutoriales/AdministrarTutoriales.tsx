"use client";

import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import type { Resultado } from "@/lib/errores-accion";
import { duracionTexto, MAXIMO_VIDEO, MODULOS_TUTORIAL, moduloDeArchivo, moduloTutorial, VIDEO_MUY_GRANDE } from "@/lib/tutoriales";
import type { Tutorial } from "@/lib/tutoriales-datos";
import { cn } from "@/lib/utils";
import { SUBTITULO, TITULO } from "../components/PaginaSitio";
import { eliminarTutorial, guardarTutorial, publicarTutorial } from "./actions";
import { tutorialSchema } from "./schema";
import { leerVideo, subirVideo } from "./subir";

const SIN_CONEXION = "No se pudo completar. Revisa tu conexión e intenta de nuevo.";
const mensaje = (error: unknown) => (error instanceof Error && error.message ? error.message : SIN_CONEXION);

type Carga = { archivo: File; modulo: string; estado: "espera" | "subiendo" | "listo" | "error"; avance: number; error?: string };
type Abierto = { tipo: "editar" | "eliminar"; tutorial: Tutorial };

/** Sube el archivo y prepara lo que se guarda con él. */
async function prepararVideo(archivo: File, avance: (porcentaje: number) => void) {
  const { duracion, imagen } = await leerVideo(archivo);
  return { videoKey: await subirVideo(archivo, avance), duracion, imagen };
}

export function AdministrarTutoriales({ tutoriales }: { tutoriales: Tutorial[] }) {
  const router = useRouter();
  const elegir = useRef<HTMLInputElement>(null);
  const [cargas, setCargas] = useState<Carga[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const [abierto, setAbierto] = useState<Abierto | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const faltan = MODULOS_TUTORIAL.filter(({ key }) => !tutoriales.some(({ modulo }) => modulo === key));

  // Cerrar la página corta la subida: el navegador lo advierte.
  useEffect(() => {
    if (!subiendo && !ocupado) return;
    const avisar = (evento: BeforeUnloadEvent) => evento.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [subiendo, ocupado]);

  const cambiar = (indice: number, datos: Partial<Carga>) => setCargas((actuales) => actuales.map((carga, i) => (i === indice ? { ...carga, ...datos } : carga)));

  const agregar = (archivos: FileList | null) => {
    const nuevas = [...(archivos ?? [])].map((archivo): Carga => {
      const error = !/\.mp4$/i.test(archivo.name) ? "Solo se aceptan videos MP4." : archivo.size > MAXIMO_VIDEO ? VIDEO_MUY_GRANDE : undefined;
      return { archivo, modulo: moduloDeArchivo(archivo.name)?.key ?? "", estado: error ? "error" : "espera", avance: 0, error };
    });
    setCargas((actuales) => [...actuales.filter(({ estado }) => estado !== "listo"), ...nuevas]);
    if (elegir.current) elegir.current.value = "";
  };

  const subirTodos = async () => {
    const pendientes = cargas.map((carga, indice) => ({ ...carga, indice })).filter(({ estado }) => estado === "espera");
    if (pendientes.some(({ modulo }) => !modulo)) return void toast.error("Elige el módulo de cada video.");
    setSubiendo(true);
    let listos = 0;
    // Uno por uno: así cada video usa toda la conexión y termina antes.
    for (const { archivo, modulo, indice } of pendientes) {
      cambiar(indice, { estado: "subiendo", avance: 0 });
      try {
        const video = await prepararVideo(archivo, (avance) => cambiar(indice, { avance }));
        const { titulo, descripcion } = moduloTutorial(modulo)!;
        const existente = tutoriales.find((tutorial) => tutorial.modulo === modulo);
        const resultado = await guardarTutorial(existente?.id ?? null, { modulo, titulo: existente?.titulo ?? titulo, descripcion: existente?.descripcion ?? descripcion, ...video });
        if (!resultado.success) throw new Error(resultado.error);
        cambiar(indice, { estado: "listo", avance: 100 });
        listos++;
      } catch (error) {
        cambiar(indice, { estado: "error", error: mensaje(error) });
      }
    }
    setSubiendo(false);
    router.refresh();
    if (listos) toast.success(listos === 1 ? "Video guardado" : `${listos} videos guardados`);
  };

  const hacer = async (accion: () => Promise<Resultado>, exito: string) => {
    setOcupado(true);
    try {
      const resultado = await accion();
      if (!resultado.success) return void toast.error(resultado.error);
      toast.success(exito);
      setAbierto(null);
      router.refresh();
    } catch (error) {
      toast.error(mensaje(error));
    } finally {
      setOcupado(false);
    }
  };

  const enEspera = cargas.filter(({ estado }) => estado === "espera").length;

  return (
    <>
      <h1 className={TITULO}>Tutoriales</h1>
      <p className="mt-1 text-sm text-muted-foreground">Las clínicas con suscripción vigente los ven en su menú, en Tutoriales.</p>

      <section className="mt-4 rounded-xl border bg-background p-5">
        <h2 className={SUBTITULO}>Subir videos</h2>
        <label
          onDragOver={(evento) => evento.preventDefault()}
          onDrop={(evento) => {
            evento.preventDefault();
            if (!subiendo) agregar(evento.dataTransfer.files);
          }}
          className={cn("mt-3 flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed px-4 py-7 text-center hover:border-cyan-600 has-[:focus-visible]:border-cyan-600", subiendo && "pointer-events-none opacity-60")}
        >
          <Upload className="size-6 text-cyan-700 dark:text-cyan-300" aria-hidden />
          <span className="font-medium">Elige los videos o arrástralos aquí</span>
          <span className="text-sm text-muted-foreground">MP4 de hasta 500 MB. Puedes elegir varios a la vez.</span>
          <input ref={elegir} type="file" accept="video/mp4,.mp4" multiple disabled={subiendo} className="sr-only" onChange={(evento) => agregar(evento.target.files)} />
        </label>

        {cargas.length ? (
          <>
            <ul className="mt-4 divide-y border-y">
              {cargas.map((carga, indice) => {
                const reemplaza = carga.estado === "espera" && tutoriales.some(({ modulo }) => modulo === carga.modulo);
                return (
                  <li key={`${carga.archivo.name}-${indice}`} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
                    <div className="min-w-0 flex-1 basis-56">
                      <p data-no-auto-translate="true" className="truncate text-[15px] font-medium">{carga.archivo.name}</p>
                      <p role={carga.estado === "error" ? "alert" : undefined} className={cn("text-sm text-muted-foreground", carga.estado === "error" && "font-medium text-red-700 dark:text-red-400")}>
                        {carga.estado === "error" ? carga.error : carga.estado === "listo" ? "Guardado" : carga.estado === "subiendo" ? `Subiendo, ${carga.avance}%` : `${(carga.archivo.size / 1048576).toFixed(1)} MB${reemplaza ? ". Cambia el video que ya tiene este módulo." : ""}`}
                      </p>
                      {carga.estado === "subiendo" ? <Progress value={carga.avance} aria-label={`Avance de ${carga.archivo.name}`} className="mt-2 h-2" /> : null}
                    </div>
                    {carga.estado === "espera" ? (
                      <div className="w-full sm:w-56">
                        <NativeSelect aria-label={`Módulo de ${carga.archivo.name}`} value={carga.modulo} disabled={subiendo} onChange={(evento) => cambiar(indice, { modulo: evento.target.value })}>
                          <option value="">Elige el módulo</option>
                          {MODULOS_TUTORIAL.map(({ key, nombre }) => <option key={key} value={key}>{nombre}</option>)}
                        </NativeSelect>
                      </div>
                    ) : null}
                    {carga.estado === "error" && /\.mp4$/i.test(carga.archivo.name) && carga.archivo.size <= MAXIMO_VIDEO ? (
                      <Button type="button" variant="outline" className="h-11" disabled={subiendo} onClick={() => cambiar(indice, { estado: "espera", error: undefined })}>Reintentar</Button>
                    ) : null}
                    {carga.estado === "espera" || carga.estado === "error" ? (
                      <Button type="button" variant="ghost" className="h-11" disabled={subiendo} onClick={() => setCargas((actuales) => actuales.filter((_, i) => i !== indice))}>Quitar</Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {enEspera || subiendo ? (
              <Button type="button" variant="brand" className="mt-4 h-11" disabled={subiendo} onClick={subirTodos}>
                {subiendo ? "Subiendo, no cierres esta página…" : enEspera === 1 ? "Subir 1 video" : `Subir ${enEspera} videos`}
              </Button>
            ) : null}
          </>
        ) : null}
      </section>

      <section className="mt-4 overflow-hidden rounded-xl border bg-background">
        <div className="px-5 pb-3 pt-4">
          <h2 className={SUBTITULO}>Videos guardados</h2>
          {faltan.length ? <p className="text-sm text-muted-foreground">Sin video todavía: {faltan.map(({ nombre }) => nombre).join(", ")}.</p> : null}
        </div>
        {tutoriales.length ? (
          <ul className="divide-y border-t">
            {tutoriales.map((tutorial) => (
              <li key={tutorial.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
                <a href={tutorial.video} target="_blank" rel="noreferrer" aria-label={`Ver ${tutorial.titulo}`} className="block aspect-video w-32 shrink-0 overflow-hidden rounded-md border bg-slate-900">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {tutorial.imagen ? <img src={tutorial.imagen} alt="" loading="lazy" className="size-full object-cover" /> : null}
                </a>
                <div className={cn("min-w-0 flex-1 basis-56", !tutorial.publicado && "text-muted-foreground")}>
                  <p className="text-[15px] font-semibold">{tutorial.titulo}</p>
                  <p className="text-sm text-muted-foreground">
                    {moduloTutorial(tutorial.modulo)?.nombre ?? tutorial.modulo}{tutorial.duracion ? `, ${duracionTexto(tutorial.duracion)}` : ""}{tutorial.publicado ? "" : ". Oculto"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="ghost" className="h-11" disabled={ocupado} onClick={() => hacer(() => publicarTutorial(tutorial.id, !tutorial.publicado), tutorial.publicado ? "Video oculto" : "Video visible")}>{tutorial.publicado ? "Ocultar" : "Mostrar"}</Button>
                  <Button type="button" variant="ghost" className="h-11" onClick={() => setAbierto({ tipo: "eliminar", tutorial })}>Eliminar</Button>
                  <Button type="button" variant="outline" className="h-11" onClick={() => setAbierto({ tipo: "editar", tutorial })}>Editar</Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-foreground">Todavía no hay videos.</p>
        )}
      </section>

      <Dialog open={abierto !== null} onOpenChange={(open) => !open && !ocupado && setAbierto(null)}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
          {abierto?.tipo === "editar" ? <FormularioTutorial tutorial={abierto.tutorial} ocupado={ocupado} hacer={hacer} /> : null}
          {abierto?.tipo === "eliminar" ? (
            <>
              <DialogHeader>
                <DialogTitle>¿Eliminar este video?</DialogTitle>
                <DialogDescription>“{abierto.tutorial.titulo}” se borra para todas las clínicas y no se puede recuperar. Si solo quieres que no se vea, ocúltalo.</DialogDescription>
              </DialogHeader>
              <Button type="button" variant="destructive" className="h-11" disabled={ocupado} onClick={() => hacer(() => eliminarTutorial(abierto.tutorial.id), "Video eliminado")}>{ocupado ? "Eliminando…" : "Sí, eliminar"}</Button>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function FormularioTutorial({ tutorial, ocupado, hacer }: { tutorial: Tutorial; ocupado: boolean; hacer: (accion: () => Promise<Resultado>, exito: string) => Promise<void> }) {
  const [error, setError] = useState("");
  const [avance, setAvance] = useState<number | null>(null);

  const enviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const campos = new FormData(evento.currentTarget);
    const archivo = campos.get("video");
    const datos = tutorialSchema.safeParse({ modulo: campos.get("modulo"), titulo: campos.get("titulo"), descripcion: campos.get("descripcion"), videoKey: null, imagen: null, duracion: null });
    if (!datos.success) return setError(datos.error.issues[0].message);
    setError("");
    void hacer(async () => {
      if (!(archivo instanceof File) || !archivo.size) return guardarTutorial(tutorial.id, datos.data);
      setAvance(0);
      try {
        return await guardarTutorial(tutorial.id, { ...datos.data, ...(await prepararVideo(archivo, setAvance)) });
      } finally {
        setAvance(null);
      }
    }, "Tutorial guardado");
  };

  return (
    <form onSubmit={enviar} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>Editar tutorial</DialogTitle>
        <DialogDescription>Es lo que las clínicas ven y lo que se usa para buscar.</DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5">
        <Label htmlFor="tutorial-modulo">Módulo</Label>
        <NativeSelect id="tutorial-modulo" name="modulo" defaultValue={tutorial.modulo}>{MODULOS_TUTORIAL.map(({ key, nombre }) => <option key={key} value={key}>{nombre}</option>)}</NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="tutorial-titulo">Título</Label>
        <Input id="tutorial-titulo" name="titulo" className="h-11" maxLength={120} defaultValue={tutorial.titulo} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="tutorial-descripcion">Descripción</Label>
        <Textarea id="tutorial-descripcion" name="descripcion" rows={3} maxLength={1000} defaultValue={tutorial.descripcion} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="tutorial-video">Cambiar el video (opcional)</Label>
        <Input id="tutorial-video" name="video" type="file" accept="video/mp4,.mp4" className="h-11" />
      </div>
      {avance !== null ? <Progress value={avance} aria-label="Avance del video" className="h-2" /> : null}
      {error ? <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
      <Button type="submit" variant="brand" className="h-11 w-full" disabled={ocupado}>{avance !== null ? `Subiendo, ${avance}%` : ocupado ? "Guardando…" : "Guardar"}</Button>
    </form>
  );
}
