"use client";

import { useState } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { EDADES, type ServicioHecho } from "../inicio-tipos";
import { Barras } from "./Barras";

const VISIBLES = 6;

export function ServiciosHechos({ servicios }: { servicios: ServicioHecho[] }) {
  const [grupo, setGrupo] = useState("");
  const filas = servicios
    .map((servicio) => ({ nombre: servicio.nombre, cantidad: grupo === "" ? servicio.total : servicio.porEdad[Number(grupo)] }))
    .filter((fila) => fila.cantidad > 0)
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, "es"));
  return (
    <>
      <div className="mb-4 mt-2 sm:w-56">
        <NativeSelect aria-label="Edad de los pacientes" value={grupo} onChange={(event) => setGrupo(event.target.value)} className="h-10">
          <option value="">Todas las edades</option>
          {EDADES.map((nombre, i) => <option key={nombre} value={i}>{nombre} años</option>)}
        </NativeSelect>
      </div>
      <Barras filas={filas.slice(0, VISIBLES)} vacio="No hay servicios hechos en estas fechas." />
    </>
  );
}
