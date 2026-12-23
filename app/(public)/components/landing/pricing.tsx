"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { landingContent, type Lang } from "./content";
import { Count } from "./motion";

type Period = "mensual" | "trimestral" | "semestral" | "anual";

export type LandingPackage = {
  id: string;
  name: string;
  maxUsers: number;
  trialDays: number;
  benefits: string[];
  prices: Record<Period, number | null>;
};

const MONTHS: Record<Period, number> = { mensual: 1, trimestral: 3, semestral: 6, anual: 12 };
const PERIODS = Object.keys(MONTHS) as Period[];

// PayPal cobra estos precios en dólares: se escribe "US$" para no confundirlos con los ejemplos en lempiras.
const formatMoney = (value: number) =>
  `US${new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value)}`;

/** Fondo que se desliza hasta la opción elegida. */
function useSlidingPill(selected: Period) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const button = ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (button) setBox({ x: button.offsetLeft, y: button.offsetTop, width: button.offsetWidth, height: button.offsetHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [selected]);

  return { ref, box };
}

// El contenido incluye funciones, que no se pueden pasar desde el servidor: aquí llega solo el idioma.
export function Pricing({ packages, lang }: { packages: LandingPackage[]; lang: Lang }) {
  const text = landingContent[lang].pricing;
  const [period, setPeriod] = useState<Period>("mensual");
  const { ref: periodsRef, box } = useSlidingPill(period);
  const available = PERIODS.filter((item) => packages.some((plan) => plan.prices[item] !== null));

  if (packages.length === 0) {
    return <p className="max-w-[60ch] text-lg text-muted-foreground">{text.empty}</p>;
  }

  return (
    <>
      {available.length > 1 ? (
        <div ref={periodsRef} role="group" aria-label={text.periodLabel} className="relative mb-8 inline-flex flex-wrap gap-1 rounded-xl border border-border bg-background p-1">
          {box ? (
            <span
              aria-hidden
              className="absolute left-0 top-0 rounded-lg bg-foreground transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{ width: box.width, height: box.height, transform: `translate(${box.x}px, ${box.y}px)` }}
            />
          ) : null}
          {available.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={period === item}
              onClick={() => setPeriod(item)}
              className={`relative h-10 rounded-lg px-3.5 text-[15px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 ${
                period === item ? `text-background ${box ? "" : "bg-foreground"}` : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {text.periods[item]}
            </button>
          ))}
        </div>
      ) : null}

      <div data-rise className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-[repeat(auto-fit,minmax(17rem,1fr))]">
        {packages.map((plan) => {
          const price = plan.prices[period];
          const monthlyTotal = (plan.prices.mensual ?? 0) * MONTHS[period];
          const saving = price !== null ? monthlyTotal - price : 0;

          return (
            <article key={plan.id} className="flex flex-col bg-background p-6 transition-colors duration-300 hover:bg-cyan-50 dark:hover:bg-cyan-950/40 sm:p-8">
              <h3 className="text-xl font-semibold">{plan.name}</h3>
              <p className="text-muted-foreground">{text.users(plan.maxUsers)}</p>
              <div className="mt-6 min-h-[6.5rem]">
                {price !== null ? (
                  <>
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <Count value={price} format={formatMoney} className="font-[family-name:var(--font-landing)] text-5xl font-semibold tracking-tight sm:text-6xl" />
                      <span className="text-muted-foreground">{text.per[period]}</span>
                    </p>
                    {saving > 0 ? (
                      <p className="mt-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                        {text.save(formatMoney(saving), Math.round((saving / monthlyTotal) * 100))}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="text-muted-foreground">{text.unavailable}</p>
                )}
              </div>
              {plan.benefits.length ? (
                <ul className="mb-8 space-y-2 border-t border-border pt-5 text-[15px]">
                  {plan.benefits.map((benefit, index) => (
                    <li key={`${index}-${benefit}`}>{benefit}</li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-auto">
                <Link
                  href={`/registro-clinica?plan=${plan.id}${lang === "en" ? "&lang=en" : ""}`}
                  className="flex min-h-11 items-center justify-center rounded-lg border border-foreground/25 px-4 py-2 text-center font-medium transition-[transform,background-color,border-color,color] active:scale-[0.98] hover:border-cyan-700 hover:bg-cyan-700 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600"
                >
                  {text.choose} {plan.name}
                </Link>
                {plan.trialDays > 0 ? <p className="mt-2 text-center text-sm text-muted-foreground">{text.trial(plan.trialDays)}</p> : null}
              </div>
            </article>
          );
        })}
      </div>
      <p className="mt-4 text-sm text-muted-foreground">{text.currency}</p>
    </>
  );
}
