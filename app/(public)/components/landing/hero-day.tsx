"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { landingContent, type Lang } from "./content";
import styles from "./landing.module.css";
import { lempiras } from "./money";
import { Count, MOTION_OK } from "./motion";

// Datos de ejemplo. El orden coincide con `hero.day.items` de content.ts.
const VISITS = [
  { time: "8:00", end: "8:45", total: 800, paid: 800 },
  { time: "9:00", end: "9:55", total: 4200, paid: 2000 },
  { time: "10:30", end: "11:00", total: 900, paid: 900 },
  { time: "11:30", end: "", total: 0, paid: 0, cancelled: true },
  { time: "14:00", end: "14:35", total: 0, paid: 0 },
];

/** El día avanza por estos pasos: empieza una cita, termina, sigue la próxima. */
const STEPS = VISITS.flatMap((visit, index) => (visit.cancelled ? [] : [{ visit: index, done: false }, { visit: index, done: true }]));
const LAST = STEPS.length - 1;

type DayText = (typeof landingContent)["es"]["hero"]["day"];

function Paper({ visit, text, torn }: { visit: number; text: DayText; torn: boolean }) {
  const { total, paid } = VISITS[visit];
  const item = text.items[visit];
  const rows: [string, string][] = total
    ? [
        [text.total, lempiras(total)],
        [text.paid, lempiras(paid)],
        [text.balance, lempiras(total - paid)],
      ]
    : [[text.finding, item.note]];

  return (
    <div aria-hidden={torn || undefined} className={`absolute inset-x-0 top-0 ${torn ? styles.tear : styles.print}`}>
      <div className={`${styles.paper} bg-white px-5 pt-5 text-slate-900`}>
        <p className="text-sm text-slate-600">{total ? text.receipt : text.record}</p>
        <p className="font-[family-name:var(--font-landing)] text-xl font-semibold tracking-tight">{item.patient}</p>
        <p className="mt-1 text-[15px] text-slate-600">
          {item.reason}
          {total && item.note ? <span className="block">{item.note}</span> : null}
        </p>
        <dl className="mt-4 divide-y divide-dashed divide-slate-300 border-t border-dashed border-slate-300">
          {rows.map(([label, value], index) => (
            <div key={label} className={`flex items-baseline justify-between gap-4 py-2 ${index === rows.length - 1 ? "font-semibold" : ""}`}>
              <dt>{label}</dt>
              <dd className="text-right tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** La ranura de la que sale el papel. Al cambiar, el anterior se desprende y cae. */
function Printer({ visit, text }: { visit: number | null; text: DayText }) {
  const [papers, setPapers] = useState<{ now: number | null; old: number | null }>({ now: visit, old: null });
  if (papers.now !== visit) setPapers({ now: visit, old: papers.now });

  return (
    <div>
      <div aria-hidden className="relative z-10 -mx-2 h-3.5 rounded-full bg-[#062a38]" />
      <div className="relative -mt-2 h-[18.5rem] overflow-hidden">
        {[papers.old, papers.now].map((id, index) => (id === null ? null : <Paper key={id} visit={id} text={text} torn={index === 0} />))}
      </div>
    </div>
  );
}

export function HeroDay({ lang }: { lang: Lang }) {
  const text = landingContent[lang].hero.day;
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [playing, setPlaying] = useState(true);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    // Sin animaciones se muestra el día ya terminado.
    if (!window.matchMedia(MOTION_OK).matches) {
      setStep(LAST);
      setPicked(1);
      setPlaying(false);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.3 });
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || !inView || step >= LAST) return;
    const timer = setTimeout(() => setStep(step + 1), STEPS[step].done ? 2100 : 1000);
    return () => clearTimeout(timer);
  }, [playing, inView, step]);

  const now = STEPS[step];
  const isDone = (index: number) => !VISITS[index].cancelled && (index < now.visit || (index === now.visit && now.done));
  const active = picked ?? now.visit;
  const activeDone = isDone(active);
  const collected = VISITS.reduce((sum, visit, index) => sum + (isDone(index) ? visit.paid : 0), 0);
  const finished = step >= LAST;
  const running = playing && !finished;

  const status = (index: number) =>
    VISITS[index].cancelled
      ? { label: text.status.cancelled, color: "bg-slate-400 dark:bg-slate-500" }
      : isDone(index)
        ? { label: text.status.done, color: "bg-emerald-600 dark:bg-emerald-400" }
        : { label: text.status.scheduled, color: "bg-cyan-600 dark:bg-cyan-400" };

  const onControl = () => {
    setPicked(null);
    if (finished) {
      setStep(0);
      setPlaying(true);
    } else {
      setPlaying(!playing);
    }
  };
  const Icon = finished ? RotateCcw : running ? Pause : Play;

  return (
    <div
      ref={root}
      className={`${styles.stagePanel} overflow-hidden rounded-3xl border border-border bg-background text-foreground shadow-[0_40px_90px_-40px_rgba(2,20,28,0.75)] lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]`}
    >
      <div className="p-4 sm:p-7">
        <div className="mb-4 flex items-end justify-between gap-4 px-3">
          <div>
            <h2 className="text-[15px] text-muted-foreground">
              {text.title} · {landingContent[lang].sample}
            </h2>
            <p className="font-[family-name:var(--font-landing)] text-4xl font-semibold tabular-nums tracking-tight sm:text-5xl">
              <span key={step} className={`${styles.rise} inline-block`}>
                {now.done ? VISITS[now.visit].end : VISITS[now.visit].time}
              </span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-[15px] text-muted-foreground">{text.collected}</p>
            <p className="font-[family-name:var(--font-landing)] text-4xl font-semibold tracking-tight text-emerald-700 dark:text-emerald-400 sm:text-5xl">
              <Count value={collected} />
            </p>
          </div>
        </div>

        <div className="relative">
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-[4.25rem] rounded-xl bg-cyan-100 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none dark:bg-cyan-950/70"
            style={{ transform: `translateY(${active * 100}%)` }}
          />
          <ul className="relative">
            {text.items.map((row, index) => {
              const { label, color } = status(index);
              return (
                <li key={row.patient}>
                  <button
                    type="button"
                    aria-pressed={active === index}
                    onClick={() => {
                      setPicked(index);
                      setPlaying(false);
                    }}
                    className="grid h-[4.25rem] w-full grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 sm:gap-x-5"
                  >
                    <span className="text-[15px] font-medium tabular-nums">{VISITS[index].time}</span>
                    <span className="min-w-0">
                      <span className={`block truncate font-medium ${VISITS[index].cancelled ? "text-muted-foreground line-through" : ""}`}>{row.patient}</span>
                      <span className="block truncate text-[15px] text-muted-foreground">{row.reason}</span>
                    </span>
                    <span className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span key={label} aria-hidden className={`size-3 rounded-[4px] ${styles.pop} ${color}`} />
                      <span className="max-[359px]:sr-only">{label}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div aria-live={running ? "off" : "polite"} className="flex flex-col bg-cyan-300 p-6 text-[#062a38] sm:p-9">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div key={active} className={styles.rise}>
            <p className="text-xl font-semibold">{VISITS[active].cancelled ? text.notAttended : activeDone ? text.finished : active === now.visit ? text.inVisit : text.waiting}</p>
            <p>
              {text.items[active].dentist}, {text.items[active].room}
            </p>
          </div>
          <button
            type="button"
            onClick={onControl}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-[#062a38]/40 px-3 text-sm font-medium transition-colors hover:bg-[#062a38] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#062a38]"
          >
            <Icon className="size-4" aria-hidden />
            {finished ? text.replay : running ? text.pause : text.play}
          </button>
        </div>
        <Printer visit={activeDone ? active : null} text={text} />
      </div>
    </div>
  );
}
