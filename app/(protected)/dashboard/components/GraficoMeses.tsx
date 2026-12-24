"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { useTenantCurrency } from "@/hooks/use-tenant-currency";
import { formatMoneyAmount } from "@/lib/currency-format";
import { conMayuscula, textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import type { Mes } from "../inicio-tipos";

const corto = (valor: number) => (valor >= 1_000_000 ? `${valor / 1_000_000} M` : valor >= 10_000 ? `${valor / 1000} mil` : valor.toLocaleString("es-HN"));
const nombreMes = (mes: string, patron: string) => conMayuscula(textoDia(`${mes}-01`, patron));

/** Una barra por mes. El valor exacto sale al pasar el cursor y, para lectores de pantalla, en una tabla. */
export function GraficoMeses({ datos, nombre, dinero = false, alto = "h-[230px]" }: { datos: Mes[]; nombre: string; dinero?: boolean; alto?: string }) {
  const moneda = useTenantCurrency();
  const texto = (valor: number) => (dinero ? formatMoneyAmount(valor, moneda) : valor.toLocaleString("es-HN"));

  if (datos.every((mes) => mes.valor === 0)) return <p className="py-10 text-center text-sm text-muted-foreground">Todavía no hay datos.</p>;

  return (
    <>
      <div aria-hidden>
        <ChartContainer config={{ valor: { label: nombre, color: "#0891b2" } }} className={cn("mt-3 aspect-auto w-full", alto)}>
          <BarChart data={datos} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="mes" tickLine={false} axisLine={false} tickMargin={8} interval="equidistantPreserveStart" tickFormatter={(mes: string) => textoDia(`${mes}-01`, "MMM")} />
            <YAxis tickLine={false} axisLine={false} width={dinero ? 68 : 34} tickFormatter={corto} allowDecimals={false} />
            <ChartTooltip
              content={({ active, payload }) => {
                const mes = active ? (payload?.[0]?.payload as Mes | undefined) : undefined;
                return mes ? (
                  <div className="rounded-lg border bg-background px-3 py-2 text-sm shadow-lg">
                    <p className="font-semibold tabular-nums">{texto(mes.valor)}</p>
                    <p className="text-muted-foreground">{nombreMes(mes.mes, "MMMM yyyy")}</p>
                  </div>
                ) : null;
              }}
            />
            <Bar dataKey="valor" fill="var(--color-valor)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ChartContainer>
      </div>
      <table className="sr-only">
        <caption>{nombre} por mes</caption>
        <tbody>
          {datos.map((mes) => (
            <tr key={mes.mes}><th scope="row">{nombreMes(mes.mes, "MMMM yyyy")}</th><td>{texto(mes.valor)}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
