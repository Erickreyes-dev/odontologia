"use client";

import { useEffect, useState } from "react";
import styles from "./landing.module.css";

export type WeekDay = { index: number; short: string; closed: boolean; opens: string; closes: string };

const toHours = (time: string) => {
  const match = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  return match ? Number(match[1]) + Number(match[2]) / 60 : null;
};

/** Día de hoy de quien visita. Se conoce solo en el navegador: el servidor puede estar en otra zona horaria. */
export function useToday() {
  const [today, setToday] = useState<number | null>(null);
  useEffect(() => setToday(new Date().getDay()), []);
  return today;
}

/** Portada para clínicas que todavía no suben una foto: su semana de atención, dibujada con su horario real. */
export function WeekCover({ days, name, closedLabel }: { days: WeekDay[]; name: string; closedLabel: string }) {
  const today = useToday();
  const ranges = days.map((day) => {
    const from = day.closed ? null : toHours(day.opens);
    const to = day.closed ? null : toHours(day.closes);
    return from !== null && to !== null && to > from ? { from, to } : null;
  });
  const open = ranges.filter((range) => range !== null);

  if (open.length === 0) {
    return (
      <div aria-hidden className="flex h-full items-end overflow-hidden bg-[#062a38] px-8">
        <p className={`${styles.photo} origin-bottom-left font-[family-name:var(--font-landing)] text-[19rem] font-bold leading-[0.72] tracking-tighter text-cyan-300`}>
          {name.trim().charAt(0).toUpperCase()}
        </p>
      </div>
    );
  }

  const first = Math.min(...open.map((range) => range.from));
  const last = Math.max(...open.map((range) => range.to));

  return (
    <div aria-hidden className="flex h-full gap-1.5 bg-[#062a38] p-5 text-white sm:gap-2.5 sm:p-8">
      {days.map((day, position) => {
        const range = ranges[position];
        const isToday = today === day.index;
        return (
          <div key={day.index} className="flex min-w-0 flex-1 flex-col">
            <p className={`mb-3 text-center font-medium ${isToday ? "text-cyan-300" : "text-[#c5dbe3]"}`}>{day.short}</p>
            <div className="relative flex-1 rounded-lg bg-white/[0.07]">
              {range ? (
                <div
                  className={`${styles.growUp} absolute inset-x-0 flex flex-col justify-between overflow-hidden rounded-lg px-1 py-2.5 text-center text-xs font-semibold tabular-nums transition-colors duration-500 sm:text-sm ${
                    isToday ? "bg-cyan-300 text-[#062a38]" : "bg-[#17586e] text-white"
                  }`}
                  style={{
                    top: `${((range.from - first) / (last - first)) * 100}%`,
                    height: `${((range.to - range.from) / (last - first)) * 100}%`,
                    animationDelay: `${200 + position * 70}ms`,
                  }}
                >
                  <span>{day.opens}</span>
                  <span>{day.closes}</span>
                </div>
              ) : (
                <p className="absolute inset-0 grid place-items-center text-xs text-[#9fc3d0] [writing-mode:vertical-rl] sm:text-sm">{closedLabel}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Horario con el día de hoy resaltado. */
export function WeekHours({ days, closedLabel }: { days: { index: number | null; label: string; value: string | null }[]; closedLabel: string }) {
  const today = useToday();

  return (
    <dl data-rise="items">
      {days.map((day) => {
        const isToday = day.index !== null && day.index === today;
        return (
          <div
            key={day.label}
            className={`flex justify-between gap-4 border-t border-border py-3 transition-[padding,background-color] duration-500 ${
              isToday ? "rounded-lg border-transparent bg-cyan-200 px-4 font-semibold text-[#062a38]" : ""
            }`}
          >
            <dt>{day.label}</dt>
            <dd className={`tabular-nums ${isToday ? "" : day.value ? "font-medium" : "text-muted-foreground"}`}>{day.value ?? closedLabel}</dd>
          </div>
        );
      })}
    </dl>
  );
}
