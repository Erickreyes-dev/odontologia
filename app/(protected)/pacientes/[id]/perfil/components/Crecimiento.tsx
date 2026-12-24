"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { curva, CURVAS, edadEnMeses, MEDIDAS, puntosDe, textoPercentil, type Medida, type Sexo } from "@/lib/crecimiento";
import { edadTexto, textoDia } from "@/lib/fecha-clinica";
import { unDecimal, type SignosVitales } from "@/lib/signos-vitales";
import { cn } from "@/lib/utils";

const ALTO = 320;
const MARGEN = { arriba: 12, derecha: 40, abajo: 40, izquierda: 40 };

/** Entre 4 y 7 marcas en números redondos. */
function marcas(desde: number, hasta: number) {
  const paso = [0.5, 1, 2, 5, 10, 20, 50].find((candidato) => (hasta - desde) / candidato <= 7) ?? 50;
  return Array.from({ length: Math.floor(hasta / paso) - Math.ceil(desde / paso) + 1 }, (_, indice) => (Math.ceil(desde / paso) + indice) * paso);
}

type Props = { nacimiento: string; hoy: string; sexo: Sexo; visitas: { dia: string; signos: SignosVitales }[] };

/** Lo medido en cada visita sobre las curvas de la OMS. */
export function Crecimiento({ nacimiento, hoy, sexo, visitas }: Props) {
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(640);
  const [medida, setMedida] = useState<Medida>("peso");
  const [activo, setActivo] = useState<number | null>(null);
  useEffect(() => {
    if (!caja.current) return;
    const observador = new ResizeObserver(([entrada]) => setAncho(Math.max(280, Math.round(entrada.contentRect.width))));
    observador.observe(caja.current);
    return () => observador.disconnect();
  }, []);

  const { nombre, unidad, hasta: limite } = MEDIDAS[medida];
  const valorTexto = (valor: number) => `${unDecimal(valor)}${unidad ? ` ${unidad}` : ""}`;

  const dibujo = useMemo(() => {
    const puntos = puntosDe(medida, sexo, nacimiento, visitas);
    const edad = Math.min(edadEnMeses(nacimiento, hoy), limite);
    const hasta = edad <= 24 ? 24 : edad <= 60 ? 60 : limite;
    // De los 5 años en adelante, la escala empieza ahí si no hay medidas de antes.
    const desde = hasta > 60 && (puntos[0]?.mes ?? 60) >= 60 ? 60 : 0;
    const curvas = CURVAS.map(({ percentil, z }) => ({ percentil, linea: curva(medida, sexo, z, desde, hasta) }));
    const valores = [...curvas.flatMap(({ linea }) => linea.map(([, valor]) => valor)), ...puntos.map(({ valor }) => valor)];
    const holgura = (Math.max(...valores) - Math.min(...valores)) * 0.04;
    const [minimo, maximo] = [Math.min(...valores) - holgura, Math.max(...valores) + holgura];
    const x = (mes: number) => MARGEN.izquierda + ((mes - desde) / (hasta - desde)) * (ancho - MARGEN.izquierda - MARGEN.derecha);
    const y = (valor: number) => ALTO - MARGEN.abajo - ((valor - minimo) / (maximo - minimo)) * (ALTO - MARGEN.arriba - MARGEN.abajo);
    // Los nombres de las curvas no se enciman aunque terminen juntas.
    let anterior = -Infinity;
    const nombres = curvas.map(({ percentil, linea }) => {
      anterior = Math.max(y(linea[linea.length - 1][1]), anterior + 13);
      return { percentil, y: anterior };
    });
    const enAnios = hasta > 24;
    const pasoX = enAnios ? (hasta - desde > 120 ? 24 : 12) : ancho < 420 ? 6 : 3;
    const edades = Array.from({ length: Math.floor((hasta - desde) / pasoX) + 1 }, (_, indice) => desde + indice * pasoX);
    return { puntos, curvas, nombres, x, y, enAnios, edades, valores: marcas(minimo, maximo) };
  }, [medida, sexo, nacimiento, visitas, hoy, limite, ancho]);

  const { puntos, curvas, nombres, x, y, enAnios, edades } = dibujo;
  const ruta = (linea: [number, number][]) => linea.map(([mes, valor], indice) => `${indice ? "L" : "M"}${x(mes).toFixed(1)} ${y(valor).toFixed(1)}`).join("");
  const elegido = activo === null ? null : (puntos[activo] ?? null);
  const ultimo = puntos.at(-1);
  const pasada = edadEnMeses(nacimiento, hoy) > limite;

  const acercar = (evento: PointerEvent<SVGSVGElement>) => {
    if (puntos.length === 0) return;
    const en = evento.clientX - evento.currentTarget.getBoundingClientRect().left;
    setActivo(puntos.reduce((mejor, punto, indice) => (Math.abs(x(punto.mes) - en) < Math.abs(x(puntos[mejor].mes) - en) ? indice : mejor), 0));
  };

  return (
    <div className="px-5 pb-5">
      <div role="group" aria-label="Qué medida ver" className="flex flex-wrap gap-1.5">
        {(Object.keys(MEDIDAS) as Medida[]).map((clave) => (
          <button
            key={clave}
            type="button"
            aria-pressed={medida === clave}
            onClick={() => { setMedida(clave); setActivo(null); }}
            className={cn("min-h-9 rounded-md border px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600", medida === clave ? "border-cyan-700 bg-cyan-700/10 font-medium text-cyan-900 dark:border-cyan-400 dark:text-cyan-100" : "text-muted-foreground hover:text-foreground")}
          >
            {MEDIDAS[clave].nombre}
          </button>
        ))}
      </div>

      <p className="mt-3 text-[15px]">
        {ultimo ? (
          <>
            <span className="font-semibold">{valorTexto(ultimo.valor)}</span> el {textoDia(ultimo.dia, "d MMM yyyy")}, a los {edadTexto(nacimiento, ultimo.dia)}: percentil {textoPercentil(ultimo.percentil)}.
          </>
        ) : (
          <span className="text-muted-foreground">Todavía no hay medidas para esta gráfica. Se anotan en los signos vitales de la consulta.</span>
        )}
        {pasada ? <span className="text-muted-foreground"> La OMS da esta curva solo hasta los {limite / 12} años.</span> : null}
      </p>

      <div ref={caja} className="relative mt-2">
        <svg width={ancho} height={ALTO} role="img" aria-label={`${nombre} según la edad, comparado con las curvas de la OMS. Los datos están en la tabla de abajo.`} className="block max-w-full touch-pan-y" onPointerMove={acercar} onPointerDown={acercar} onPointerLeave={() => setActivo(null)}>
          {dibujo.valores.map((valor) => (
            <g key={valor}>
              <line x1={MARGEN.izquierda} x2={ancho - MARGEN.derecha} y1={y(valor)} y2={y(valor)} className="stroke-slate-200 dark:stroke-slate-800" />
              <text x={MARGEN.izquierda - 8} y={y(valor)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-xs tabular-nums">{valor}</text>
            </g>
          ))}
          {edades.map((mes) => <text key={mes} x={x(mes)} y={ALTO - MARGEN.abajo + 18} textAnchor="middle" className="fill-muted-foreground text-xs tabular-nums">{enAnios ? mes / 12 : mes}</text>)}
          <text x={(MARGEN.izquierda + ancho - MARGEN.derecha) / 2} y={ALTO - 4} textAnchor="middle" className="fill-muted-foreground text-xs">{enAnios ? "Edad en años" : "Edad en meses"}</text>
          {curvas.map(({ percentil, linea }) => <path key={percentil} d={ruta(linea)} fill="none" strokeWidth={percentil === 50 ? 2 : 1} className={percentil === 50 ? "stroke-slate-500 dark:stroke-slate-400" : "stroke-slate-400 dark:stroke-slate-600"} />)}
          {nombres.map(({ percentil, y: alto }) => <text key={percentil} x={ancho - MARGEN.derecha + 6} y={alto} dy="0.32em" className="fill-muted-foreground text-xs tabular-nums">P{percentil}</text>)}
          {elegido ? <line x1={x(elegido.mes)} x2={x(elegido.mes)} y1={MARGEN.arriba} y2={ALTO - MARGEN.abajo} className="stroke-slate-400 dark:stroke-slate-500" /> : null}
          <path d={ruta(puntos.map(({ mes, valor }) => [mes, valor]))} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-cyan-700 dark:stroke-cyan-300" />
          {puntos.map((punto, indice) => <circle key={`${punto.dia}-${indice}`} cx={x(punto.mes)} cy={y(punto.valor)} r={indice === activo ? 6 : 4.5} strokeWidth={2} className="fill-cyan-700 stroke-background dark:fill-cyan-300" />)}
        </svg>
        {elegido ? (
          <div className="pointer-events-none absolute top-0 z-10 w-44 rounded-lg border bg-popover px-3 py-2 text-sm shadow-md" style={{ left: Math.min(Math.max(x(elegido.mes) - 88, 0), Math.max(0, ancho - 176)) }}>
            <p className="font-semibold">{valorTexto(elegido.valor)}</p>
            <p>Percentil {textoPercentil(elegido.percentil)}</p>
            <p className="text-muted-foreground">{textoDia(elegido.dia, "d MMM yyyy")}, {edadTexto(nacimiento, elegido.dia)}</p>
          </div>
        ) : null}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        P50 es la mitad: de cada 100 {sexo === "Femenino" ? "niñas" : "niños"} de su edad, 50 están por debajo. Curvas de la OMS. No ajustan la edad de los bebés prematuros.
      </p>

      {puntos.length > 0 ? (
        <details className="mt-2">
          <summary className="w-fit cursor-pointer rounded py-1.5 text-sm font-medium text-cyan-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 dark:text-cyan-300">Ver en una tabla</summary>
          <div className="overflow-x-auto">
            <table className="mt-1 w-full text-left text-[15px]">
              <thead className="text-sm text-muted-foreground"><tr><th scope="col" className="py-2 pr-4 font-medium">Fecha</th><th scope="col" className="py-2 pr-4 font-medium">Edad</th><th scope="col" className="py-2 pr-4 font-medium">{nombre}</th><th scope="col" className="py-2 font-medium">Percentil</th></tr></thead>
              <tbody className="divide-y border-t">
                {[...puntos].reverse().map((punto, indice) => (
                  <tr key={`${punto.dia}-${indice}`}><th scope="row" className="whitespace-nowrap py-2 pr-4 font-medium">{textoDia(punto.dia, "d MMM yyyy")}</th><td className="whitespace-nowrap py-2 pr-4">{edadTexto(nacimiento, punto.dia)}</td><td className="whitespace-nowrap py-2 pr-4 tabular-nums">{valorTexto(punto.valor)}</td><td className="py-2 tabular-nums">{textoPercentil(punto.percentil)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </div>
  );
}
