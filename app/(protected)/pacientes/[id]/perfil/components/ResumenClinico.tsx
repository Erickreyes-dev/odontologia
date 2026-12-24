"use client";

import { textoDia } from "@/lib/fecha-clinica";
import { describirSignos, tieneSignos } from "@/lib/signos-vitales";
import type { CitaPerfil } from "../perfil-tipos";
import { Lista, Seccion, Vacio } from "./Seccion";

/** Una fila por visita, para ver cómo cambian. Solo salen las columnas que alguna vez se llenaron. */
export function HistorialSignos({ citas }: { citas: CitaPerfil[] }) {
  const visitas = citas
    .flatMap(({ id, dia, consulta }) => (consulta && tieneSignos(consulta.signos) ? [{ id, dia, valores: new Map(describirSignos(consulta.signos)) }] : []))
    .slice(0, 12);
  const columnas = ["Presión", "Pulso", "Respiraciones", "Temperatura", "Oxígeno", "Peso", "Talla", "IMC", "Perímetro cefálico"].filter((columna) => visitas.some((visita) => visita.valores.has(columna)));
  return (
    <Seccion titulo="Signos vitales">
      {visitas.length === 0 ? (
        <Vacio>Se anotan en la consulta y aquí se ve cómo cambian en cada visita.</Vacio>
      ) : (
        <div className="overflow-x-auto border-t" tabIndex={0} role="region" aria-label="Signos vitales de cada visita">
          <table className="w-full text-left text-[15px]">
            <thead className="text-sm text-muted-foreground">
              <tr>
                <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-medium">Fecha</th>
                {columnas.map((columna) => <th key={columna} scope="col" className="whitespace-nowrap px-3 py-2.5 font-medium last:pr-5">{columna}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y border-t">
              {visitas.map((visita) => (
                <tr key={visita.id}>
                  <th scope="row" className="whitespace-nowrap px-5 py-2.5 font-medium">{textoDia(visita.dia, "d MMM yyyy")}</th>
                  {columnas.map((columna) => <td key={columna} className="whitespace-nowrap px-3 py-2.5 tabular-nums last:pr-5">{visita.valores.get(columna)?.replace(" por minuto", "") ?? <span className="text-muted-foreground">Sin dato</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Seccion>
  );
}

export function Diagnosticos({ citas }: { citas: CitaPerfil[] }) {
  const filas = citas.filter(({ consulta }) => consulta?.diagnostico?.trim() || consulta?.diagnosticos.length);
  return (
    <Seccion titulo="Diagnósticos">
      <Lista filas={filas} vacio="Todavía no tiene diagnósticos anotados." iniciales={5}>
        {(cita) => (
          <>
            <p className="w-28 shrink-0 text-[15px] font-medium">{textoDia(cita.dia, "d MMM yyyy")}</p>
            <div data-no-auto-translate="true" className="!ml-0 min-w-0 flex-1 basis-52">
              <p className="break-words text-[15px]">{cita.consulta?.diagnostico?.trim() || cita.consulta?.diagnosticos.map(({ nombre }) => nombre).join(", ")}</p>
              <p className="text-sm text-muted-foreground">{[cita.consulta?.diagnosticos.map(({ codigo }) => codigo).join(", "), cita.medico].filter(Boolean).join(" · ")}</p>
            </div>
          </>
        )}
      </Lista>
    </Seccion>
  );
}
