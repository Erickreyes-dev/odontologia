import type { Barra } from "../inicio-tipos";

/** Barras horizontales con el nombre y la cantidad escritos: se leen sin depender del color. */
export function Barras({ filas, vacio }: { filas: Barra[]; vacio: string }) {
  if (filas.length === 0) return <p className="py-6 text-sm text-muted-foreground">{vacio}</p>;
  const mayor = Math.max(...filas.map((fila) => fila.cantidad), 1);
  const total = filas.reduce((suma, fila) => suma + fila.cantidad, 0);
  return (
    <ul className="space-y-3">
      {filas.map(({ nombre, cantidad }) => (
        <li key={nombre} title={`${nombre}: ${cantidad} (${Math.round((cantidad / Math.max(total, 1)) * 100)} %)`}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{nombre}</span>
            <span className="font-semibold tabular-nums">{cantidad.toLocaleString("es-HN")}</span>
          </div>
          <div className="mt-1 h-2" aria-hidden>
            {cantidad > 0 ? <div className="h-full min-w-1 rounded-r bg-cyan-600" style={{ width: `${(cantidad / mayor) * 100}%` }} /> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
