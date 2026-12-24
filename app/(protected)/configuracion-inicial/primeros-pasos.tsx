"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Check, Plus } from "lucide-react";
import { CampoPanel, useAccion } from "@/components/catalogo";
import { CurrencySymbol } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { guardarConsultorio, guardarProfesional, guardarServicios } from "./actions";
import { ProfesionalSchema, type ProfesionalDatos } from "./schema";

type Props = {
  odontologia: boolean;
  hecho: { profesional: string | null; consultorio: string | null; servicios: number };
  sugerido: { nombre: string; apellido: string };
};

const PROFESIONES_GENERAL = ["Medicina general", "Medicina familiar", "Medicina interna", "Pediatría", "Ginecología"];
const SERVICIOS_GENERAL: [nombre: string, minutos: number][] = [
  ["Consulta general", 30],
  ["Consulta de control", 20],
  ["Consulta pediátrica", 30],
  ["Curación", 20],
  ["Aplicación de inyección", 10],
  ["Certificado médico", 15],
];
const ESPECIALIDADES = ["Odontología general", "Ortodoncia", "Endodoncia", "Periodoncia", "Odontopediatría", "Cirugía maxilofacial", "Rehabilitación oral"];
const SERVICIOS: [nombre: string, minutos: number][] = [
  ["Consulta y valoración", 30],
  ["Limpieza dental", 45],
  ["Resina", 45],
  ["Extracción simple", 45],
  ["Endodoncia", 90],
  ["Blanqueamiento", 60],
];

export function PrimerosPasos({ odontologia, hecho, sugerido }: Props) {
  const pasos = [
    {
      titulo: "¿Quién atiende a los pacientes?",
      listo: hecho.profesional,
      formulario: <Profesional sugerido={sugerido} especialidades={odontologia ? ESPECIALIDADES : PROFESIONES_GENERAL} />,
      ruta: "/medicos",
    },
    { titulo: "¿Dónde atiende?", listo: hecho.consultorio, formulario: <Consultorio />, ruta: "/consultorios" },
    {
      titulo: "¿Qué servicios ofrecen?",
      listo: hecho.servicios ? (hecho.servicios === 1 ? "1 servicio" : `${hecho.servicios} servicios`) : null,
      formulario: <Servicios sugeridos={odontologia ? SERVICIOS : SERVICIOS_GENERAL} />,
      ruta: "/servicios",
    },
  ];
  const siguiente = pasos.findIndex((paso) => !paso.listo);
  const [abierto, setAbierto] = useState<number | null>(null);
  const actual = abierto !== null && !pasos[abierto].listo ? abierto : siguiente;

  return (
    <>
      <ol className="mt-6 space-y-3">
        {pasos.map((paso, indice) => (
          <li key={paso.titulo} className="rounded-lg border bg-background dark:bg-card">
            <div className="flex items-center gap-3 p-4">
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold",
                  paso.listo ? "border-emerald-700 bg-emerald-700 text-white" : indice === actual ? "border-cyan-700 text-cyan-800 dark:border-cyan-400 dark:text-cyan-300" : "text-muted-foreground",
                )}
              >
                {paso.listo ? <Check className="size-4" aria-label="Listo" /> : indice + 1}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">{paso.titulo}</h2>
                {paso.listo ? <p className="break-words text-sm text-muted-foreground">{paso.listo}</p> : null}
              </div>
              {paso.listo ? (
                <Button asChild variant="ghost" size="sm">
                  <Link href={paso.ruta}>Ver</Link>
                </Button>
              ) : indice !== actual ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => setAbierto(indice)}>
                  Abrir
                </Button>
              ) : null}
            </div>
            {!paso.listo && indice === actual ? <div className="border-t p-4 sm:pl-14">{paso.formulario}</div> : null}
          </li>
        ))}
      </ol>
      {siguiente === -1 ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
          <div>
            <p className="font-semibold">Tu clínica está lista para atender</p>
            <p className="text-sm">Al agendar puedes registrar al paciente ahí mismo.</p>
          </div>
          <Button asChild variant="brand" className="h-10">
            <Link href="/citas?nueva=1">Agendar la primera cita</Link>
          </Button>
        </div>
      ) : null}
    </>
  );
}

function Guardar({ ocupado, children }: { ocupado: boolean; children: ReactNode }) {
  return (
    <Button type="submit" variant="brand" disabled={ocupado} className="h-10 w-full sm:w-auto">
      {ocupado ? "Guardando…" : children}
    </Button>
  );
}

function Profesional({ sugerido, especialidades }: { sugerido: Props["sugerido"]; especialidades: string[] }) {
  const { ocupado, ejecutar } = useAccion();
  const [datos, setDatos] = useState<ProfesionalDatos>({ ...sugerido, identidad: "", profesion: especialidades[0], soyYo: true });
  const [errores, setErrores] = useState<Partial<Record<keyof ProfesionalDatos, string>>>({});
  const cambiar = (parte: Partial<ProfesionalDatos>) => {
    setDatos((antes) => ({ ...antes, ...parte }));
    setErrores({});
  };

  const guardar = (evento: FormEvent) => {
    evento.preventDefault();
    const revisados = ProfesionalSchema.safeParse(datos);
    if (!revisados.success) return setErrores(Object.fromEntries(revisados.error.issues.map((falla) => [falla.path[0], falla.message])));
    void ejecutar(() => guardarProfesional(revisados.data));
  };
  const campo = (id: "nombre" | "apellido" | "identidad" | "profesion", etiqueta: string, extra?: React.ComponentProps<typeof Input>) => (
    <CampoPanel id={id} etiqueta={etiqueta} error={errores[id]}>
      <Input id={id} value={datos[id]} onChange={(evento) => cambiar({ [id]: evento.target.value })} aria-invalid={Boolean(errores[id])} className="h-10" {...extra} />
    </CampoPanel>
  );

  return (
    <form onSubmit={guardar} noValidate className="space-y-4">
      <div className="flex items-center gap-2">
        <Checkbox
          id="soyYo"
          checked={datos.soyYo}
          onCheckedChange={(valor) => cambiar(valor === true ? { soyYo: true, ...sugerido } : { soyYo: false, nombre: "", apellido: "" })}
        />
        <Label htmlFor="soyYo">Soy yo</Label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {campo("nombre", "Nombre", { maxLength: 100 })}
        {campo("apellido", "Apellido", { maxLength: 100 })}
        {campo("identidad", "Número de identidad", { maxLength: 50 })}
        {campo("profesion", "Especialidad", { maxLength: 100, list: "especialidades" })}
      </div>
      <datalist id="especialidades">
        {especialidades.map((nombre) => (
          <option key={nombre} value={nombre} />
        ))}
      </datalist>
      <p className="text-sm text-muted-foreground">Si atienden más personas, las agregas después en Médicos.</p>
      <Guardar ocupado={ocupado}>Guardar y seguir</Guardar>
    </form>
  );
}

function Consultorio() {
  const { ocupado, ejecutar } = useAccion();
  const [nombre, setNombre] = useState("Consultorio 1");
  return (
    <form
      onSubmit={(evento) => {
        evento.preventDefault();
        void ejecutar(() => guardarConsultorio(nombre));
      }}
      className="space-y-4"
    >
      <CampoPanel id="consultorio" etiqueta="Nombre del consultorio" ayuda="Si tienes un solo espacio, déjalo así.">
        <Input id="consultorio" value={nombre} onChange={(evento) => setNombre(evento.target.value)} maxLength={50} required className="h-10 max-w-sm" />
      </CampoPanel>
      <Guardar ocupado={ocupado}>Guardar y seguir</Guardar>
    </form>
  );
}

type Fila = { id: number; nombre: string; minutos: number; precio: string; elegido: boolean; propio?: boolean };

function Servicios({ sugeridos }: { sugeridos: [nombre: string, minutos: number][] }) {
  const { ocupado, ejecutar } = useAccion();
  const siguienteId = useRef(sugeridos.length);
  const [filas, setFilas] = useState<Fila[]>(() => sugeridos.map(([nombre, minutos], id) => ({ id, nombre, minutos, precio: "", elegido: id === 0 })));
  const [error, setError] = useState<string | null>(null);
  const cambiar = (id: number, parte: Partial<Fila>) => {
    setError(null);
    setFilas((antes) => antes.map((fila) => (fila.id === id ? { ...fila, ...parte } : fila)));
  };

  const guardar = (evento: FormEvent) => {
    evento.preventDefault();
    const elegidos = filas.filter((fila) => fila.elegido);
    if (!elegidos.length) return setError("Elige al menos un servicio.");
    if (elegidos.some((fila) => !fila.nombre.trim())) return setError("Escribe el nombre de cada servicio elegido.");
    const sinPrecio = elegidos.find((fila) => fila.precio.trim() === "" || !(Number(fila.precio) >= 0));
    if (sinPrecio) return setError(`Escribe el precio de "${sinPrecio.nombre.trim()}". Si es gratis, pon 0.`);
    void ejecutar(() => guardarServicios(elegidos.map((fila) => ({ nombre: fila.nombre.trim(), precioBase: Number(fila.precio), duracionMin: fila.minutos }))));
  };

  return (
    <form onSubmit={guardar} noValidate className="space-y-4">
      <p className="text-sm text-muted-foreground">Marca los que ofreces y pon tu precio. Después puedes cambiarlos o agregar más.</p>
      <ul className="divide-y rounded-lg border">
        {filas.map((fila) => (
          <li key={fila.id} className="flex items-center gap-3 px-3 py-2">
            <Checkbox id={`servicio-${fila.id}`} checked={fila.elegido} onCheckedChange={(valor) => cambiar(fila.id, { elegido: valor === true })} aria-label={fila.nombre || "Servicio nuevo"} />
            {fila.propio ? (
              <Input aria-label="Nombre del servicio" placeholder="Nombre del servicio" value={fila.nombre} onChange={(evento) => cambiar(fila.id, { nombre: evento.target.value, elegido: true })} maxLength={150} autoFocus className="h-10 min-w-0 flex-1" />
            ) : (
              <Label htmlFor={`servicio-${fila.id}`} className="min-w-0 flex-1 cursor-pointer py-2 leading-5">
                {fila.nombre}
              </Label>
            )}
            <div className="relative w-32 shrink-0">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                <CurrencySymbol />
              </span>
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                aria-label={`Precio de ${fila.nombre || "este servicio"}`}
                placeholder="Precio"
                value={fila.precio}
                onChange={(evento) => cambiar(fila.id, { precio: evento.target.value, elegido: evento.target.value !== "" || fila.elegido })}
                className="h-10 pl-12 text-right tabular-nums"
              />
            </div>
          </li>
        ))}
      </ul>
      <Button type="button" variant="ghost" size="sm" className="flex" onClick={() => setFilas((antes) => [...antes, { id: siguienteId.current++, nombre: "", minutos: 30, precio: "", elegido: true, propio: true }])}>
        <Plus aria-hidden /> Agregar otro
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}
      <Guardar ocupado={ocupado}>Guardar servicios</Guardar>
    </form>
  );
}
