"use client";

import { MousePointer2 } from "lucide-react";
import Link from "next/link";
import { landingContent, type Lang } from "./content";
import styles from "./landing.module.css";
import { lempiras } from "./money";
import { useScene } from "./motion";

const display = "font-[family-name:var(--font-landing)] font-semibold tracking-tight";

// Cifras de ejemplo que cuadran: cada barra empieza donde terminó la anterior.
const INCOME = 368000;
const NET = 95200;
const STATEMENT = [
  { from: 0, to: INCOME, left: INCOME, kind: "in" },
  { from: 304000, to: INCOME, left: 304000, kind: "out" },
  { from: 202000, to: 304000, left: 202000, kind: "out" },
  { from: 116000, to: 202000, left: 116000, kind: "out" },
  { from: 112000, to: 116000, left: 112000, kind: "out" },
  { from: NET, to: 112000, left: NET, kind: "out" },
  { from: 0, to: NET, left: NET, kind: "net" },
] as const;

const BAR_COLOR = {
  in: "bg-[#062a38] dark:bg-slate-200",
  out: "bg-slate-300 dark:bg-slate-600",
  net: "bg-cyan-500 dark:bg-cyan-400",
};

/** El número grande baja mientras caen las barras: de lo que entró a lo que quedó. */
export function MoneyScene({ lang }: { lang: Lang }) {
  const text = landingContent[lang];
  const root = useScene<HTMLElement>((timeline, select) => {
    const total = select("[data-total]")[0];
    const bars = select("[data-bar]");
    const values = select("[data-value]");
    const counter = { value: 0 };

    STATEMENT.forEach((row, index) => {
      const at = index === 0 ? 0 : index === STATEMENT.length - 1 ? ">0.1" : ">-0.12";
      timeline
        .from(bars[index], { scaleX: 0, transformOrigin: row.kind === "out" ? "right center" : "left center", duration: 0.55, ease: "power3.inOut" }, at)
        .to(
          counter,
          {
            value: row.left,
            duration: 0.55,
            ease: "power2.inOut",
            onUpdate: () => {
              total.textContent = lempiras(counter.value);
            },
          },
          "<",
        )
        .from(values[index], { opacity: 0, x: 14, duration: 0.35, ease: "power2.out" }, "<0.15");
    });
  });

  return (
    <figure ref={root} className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:items-end">
      <figcaption>
        <p className="text-lg text-muted-foreground">{text.money.left}</p>
        <p className={`${display} whitespace-nowrap text-[clamp(3.6rem,7.4vw,6.4rem)] leading-none tabular-nums text-cyan-700 dark:text-cyan-300`}>
          <span className="sr-only">{lempiras(NET)}</span>
          <span aria-hidden data-total>
            {lempiras(NET)}
          </span>
        </p>
        <p className="mt-4 font-medium">{text.money.heading}</p>
        <p className="text-sm text-muted-foreground">{text.sample}</p>
      </figcaption>
      <ul>
        {STATEMENT.map((row, index) => (
          <li
            key={text.money.rows[index]}
            className={`grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1.5 py-1.5 sm:grid-cols-[10.5rem_1fr_6.5rem] ${row.kind === "net" ? "mt-2 text-lg font-semibold" : ""}`}
          >
            <span>{text.money.rows[index]}</span>
            <span className="order-last col-span-2 block h-8 sm:order-none sm:col-span-1 sm:h-11" aria-hidden>
              <span
                data-bar
                className={`block h-full min-w-1 rounded-md ${BAR_COLOR[row.kind]}`}
                style={{ marginLeft: `${(row.from / INCOME) * 100}%`, width: `${((row.to - row.from) / INCOME) * 100}%` }}
              />
            </span>
            <span data-value className="whitespace-nowrap text-right tabular-nums">
              {lempiras(row.kind === "out" ? row.from - row.to : row.to)}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

const sceneBox = "relative h-60 overflow-hidden rounded-2xl p-5 text-[15px]";

/** Una solicitud de la web cae en su espacio del calendario. */
function FrontDeskScene({ lang }: { lang: Lang }) {
  const text = landingContent[lang].scenes.frontDesk;
  const root = useScene<HTMLDivElement>((timeline, select) => {
    timeline
      .from(select("[data-taken]"), { scaleY: 0, transformOrigin: "top", duration: 0.45, stagger: 0.08, ease: "power3.out" })
      .from(select("[data-request]"), { y: -210, rotate: -7, duration: 0.7, ease: "power3.out" }, 0.25)
      .to(select("[data-request]"), { scale: 1.06, duration: 0.2, yoyo: true, repeat: 1 })
      .from(select("[data-sent]"), { y: 80, duration: 0.5, ease: "back.out(1.6)" }, "+=0.15");
  });

  return (
    <div ref={root} aria-hidden className={`${sceneBox} flex flex-col bg-cyan-100 text-[#062a38]`}>
      <div className="grid grid-cols-3 gap-2 text-center text-sm font-medium">
        {text.days.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="mt-2 grid flex-1 grid-cols-3 gap-2">
        {[
          ["10%", "26%"],
          null,
          ["42%", "24%"],
        ].map((taken, index) => (
          <div key={index} className="relative rounded-lg bg-white/80">
            {taken ? (
              <span data-taken className="absolute inset-x-1.5 rounded-md bg-[#062a38]/20" style={{ top: taken[0], height: taken[1] }} />
            ) : (
              <div data-request className="absolute inset-x-1 top-[16%] rounded-lg bg-[#062a38] p-2 text-white shadow-lg sm:p-3">
                <p className="truncate text-sm font-semibold sm:text-base">{text.patient}</p>
                <p className="truncate text-xs text-[#c5dbe3] sm:text-sm">{text.request}</p>
              </div>
            )}
          </div>
        ))}
      </div>
      <p data-sent className="absolute bottom-8 left-8 rounded-full bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white">
        {text.sent}
      </p>
    </div>
  );
}

/** Las etapas del plan se van completando. */
function DentistScene({ lang }: { lang: Lang }) {
  const text = landingContent[lang];
  const root = useScene<HTMLDivElement>((timeline, select) => {
    timeline.from(select("[data-stage]"), { x: 60, opacity: 0, duration: 0.5, stagger: 0.09, ease: "power3.out" });
    select("[data-tick]").forEach((tick, index) => {
      timeline
        .from(tick, { scale: 0, duration: 0.4, ease: "back.out(2.4)" }, index ? "+=0.2" : ">")
        .from(select("[data-fill]")[index], { scaleX: 0, duration: 0.5, ease: "power2.inOut" }, "<");
    });
  });

  return (
    <div ref={root} aria-hidden className={`${sceneBox} flex flex-col justify-center gap-2.5 bg-[#062a38] text-white`}>
      {text.story.plan.rows.map((row, index) => (
        <div key={row} data-stage className="flex items-center gap-3 rounded-lg bg-white/10 p-3">
          <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-md border-2 border-cyan-300">
            {index < 2 ? (
              <span data-tick className="grid size-full place-items-center bg-cyan-300 text-[#062a38]">
                <svg viewBox="0 0 12 12" className="size-3.5">
                  <path d="M2 6.5 5 9.5 10 3" fill="none" stroke="currentColor" strokeWidth="2.2" />
                </svg>
              </span>
            ) : null}
          </span>
          <span className="min-w-0 flex-1 truncate">{row}</span>
        </div>
      ))}
      <div className="mt-1 grid grid-cols-3 gap-1.5">
        {[0, 1, 2].map((index) => (
          <span key={index} className="h-1.5 overflow-hidden rounded-full bg-white/15">
            {index < 2 ? <span data-fill className="block h-full origin-left bg-cyan-300" /> : null}
          </span>
        ))}
      </div>
    </div>
  );
}

const STOCK = [
  { from: 100, to: 78 },
  { from: 90, to: 62 },
  { from: 84, to: 16 },
];

/** Los insumos bajan y el que cruza el mínimo se marca. */
function AdminScene({ lang }: { lang: Lang }) {
  const text = landingContent[lang].scenes.admin;
  const root = useScene<HTMLDivElement>((timeline, select) => {
    select("[data-level]").forEach((level, index) => {
      timeline.from(level, { height: `${STOCK[index].from}%`, duration: 1.5, ease: "power1.inOut" }, index * 0.1);
    });
    timeline.from(select("[data-low]"), { scale: 0, duration: 0.45, ease: "back.out(2.2)" }, ">-0.25");
  });

  return (
    <div ref={root} aria-hidden className={`${sceneBox} grid grid-cols-3 gap-4 bg-amber-100 text-[#062a38]`}>
      {text.items.map((item, index) => (
        <div key={item} className="flex min-w-0 flex-col">
          <div className="relative flex-1 overflow-hidden rounded-lg bg-white/80">
            <span
              data-level
              className={`absolute inset-x-0 bottom-0 ${index === 2 ? "bg-red-500" : "bg-[#0f7490]"}`}
              style={{ height: `${STOCK[index].to}%` }}
            />
            <span className="absolute inset-x-0 bottom-[28%] border-t-2 border-dashed border-[#062a38]/60" />
            {index === 2 ? (
              <span className="absolute inset-x-0 top-3 text-center">
                <span data-low className="inline-block rounded-full bg-red-700 px-3 py-1 text-sm font-medium text-white">
                  {text.low}
                </span>
              </span>
            ) : null}
          </div>
          <p className="mt-2 truncate text-center text-sm font-medium">{item}</p>
        </div>
      ))}
    </div>
  );
}

// Suman los L 102,000 de honorarios del estado de resultados.
const FEES = [42000, 36000, 24000];

/** Honorarios de cada médico. */
function ManagementScene({ lang }: { lang: Lang }) {
  const text = landingContent[lang].scenes.management;
  const root = useScene<HTMLDivElement>((timeline, select) => {
    select("[data-fee]").forEach((bar, index) => {
      const label = select("[data-fee-value]")[index];
      const counter = { value: 0 };
      timeline.from(bar, { scaleX: 0, transformOrigin: "left", duration: 0.9, ease: "power3.out" }, index * 0.14).to(
        counter,
        {
          value: FEES[index],
          duration: 0.9,
          ease: "power3.out",
          onUpdate: () => {
            label.textContent = lempiras(counter.value);
          },
        },
        "<",
      );
    });
  });

  return (
    <div ref={root} aria-hidden className={`${sceneBox} flex flex-col justify-between bg-slate-200 text-[#062a38]`}>
      <p className="font-medium">{text.heading}</p>
      {text.providers.map((name, index) => (
        <div key={name}>
          <p className="mb-1 flex justify-between text-sm">
            <span>{name}</span>
            <span data-fee-value className="font-semibold tabular-nums">
              {lempiras(FEES[index])}
            </span>
          </p>
          <span className="block h-4 rounded-md bg-white/70">
            <span data-fee className="block h-full rounded-md bg-[#0f7490]" style={{ width: `${(FEES[index] / FEES[0]) * 100}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

const ROLE_SCENES = [FrontDeskScene, DentistScene, AdminScene, ManagementScene];

/** Escena de cada rol, en el mismo orden que `modules.groups` de content.ts. */
export function RoleScene({ index, lang }: { index: number; lang: Lang }) {
  const Scene = ROLE_SCENES[index];
  return Scene ? <Scene lang={lang} /> : null;
}

/** La página de la clínica se arma y un paciente pide su cita. */
export function SiteScene({ lang }: { lang: Lang }) {
  const text = landingContent[lang].site;
  const root = useScene<HTMLDivElement>((timeline, select) => {
    timeline
      .from(select("[data-window]"), { y: 160, rotate: 3, duration: 0.9, ease: "power4.out" })
      .from(select("[data-url]"), { clipPath: "inset(0 100% 0 0)", duration: 0.7, ease: "steps(11)" }, 0.45)
      .from(select("[data-part]"), { y: 26, opacity: 0, duration: 0.5, stagger: 0.09, ease: "power3.out" }, 0.9)
      .from(select("[data-cursor]"), { x: -210, y: 190, duration: 0.9, ease: "power2.inOut" }, "-=0.1")
      .to(select("[data-button]"), { scale: 0.92, duration: 0.11, yoyo: true, repeat: 1 })
      .from(select("[data-toast]"), { y: 150, duration: 0.6, ease: "back.out(1.4)" }, "+=0.05");
  });

  return (
    <div ref={root} aria-hidden className="relative overflow-hidden pt-4">
      <div data-window className="relative overflow-hidden rounded-t-2xl bg-white pb-24 text-slate-900">
        <p className="border-b border-slate-200 bg-slate-100 px-5 py-3.5 text-center text-sm text-slate-600">
          <span data-url className="inline-block">
            <span className="font-semibold text-slate-900">{text.slug}</span>.medisoftcore.com
          </span>
        </p>
        <div className="px-6 pt-7 sm:px-9">
          <div data-part className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className={`${display} text-2xl sm:text-3xl`}>{text.clinic}</p>
              <p className="text-sm text-slate-600">{text.hours}</p>
            </div>
            <span className="relative">
              <span data-button className="block rounded-lg bg-cyan-700 px-4 py-2.5 text-sm font-medium text-white">
                {text.request}
              </span>
              <MousePointer2 data-cursor className="absolute -bottom-4 right-3 size-7 fill-[#062a38] text-white" />
            </span>
          </div>
          <ul className="mt-6">
            {text.services.map(([name, detail]) => (
              <li key={name} data-part className="flex justify-between gap-4 border-t border-slate-200 py-4">
                <span className="font-medium">{name}</span>
                <span className="text-slate-600">{detail}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div data-toast className="absolute bottom-5 left-5 right-5 rounded-xl bg-[#062a38] p-4 text-white shadow-xl sm:left-auto sm:w-80">
        <p className="font-semibold">{text.received}</p>
        <p className="text-[15px] text-[#c5dbe3]">{text.receivedDetail}</p>
      </div>
    </div>
  );
}

/** Cierre: una agenda en blanco con el primer espacio reservado para quien está leyendo. */
export function ClosingAgenda({ lang }: { lang: Lang }) {
  const text = landingContent[lang];
  const root = useScene<HTMLDivElement>((timeline, select) => {
    timeline
      .from(select("[data-slot]"), { scaleX: 0, transformOrigin: "left", duration: 0.7, stagger: 0.12, ease: "power3.inOut" })
      .from(select("[data-hour]"), { opacity: 0, x: -16, duration: 0.4, stagger: 0.12 }, 0.3)
      .from(select("[data-typed]"), { clipPath: "inset(0 100% 0 0)", duration: 0.9, ease: `steps(${text.close.first.length})` }, 0.8);
  });

  return (
    <div ref={root} className="mt-14 sm:mt-20">
      {["8:00", "9:00", "10:00"].map((hour, index) => (
        <div key={hour} className="relative flex min-h-24 flex-wrap items-center gap-x-8 gap-y-4 py-5 sm:min-h-28">
          <span aria-hidden data-slot className="absolute inset-x-0 top-0 h-px bg-white/30" />
          <span aria-hidden data-hour className={`${display} w-16 text-2xl tabular-nums text-[#9fc3d0] sm:w-28 sm:text-4xl`}>
            {hour}
          </span>
          {index === 0 ? (
            <>
              <p className={`${display} text-2xl sm:text-4xl`}>
                <span data-typed className="inline-block">
                  {text.close.first}
                </span>
                <span aria-hidden className={`${styles.caret} ml-1 inline-block h-[0.95em] w-[3px] translate-y-[0.12em] bg-cyan-300`} />
              </p>
              <Link
                href="/registro-clinica"
                className="inline-flex h-14 items-center rounded-xl bg-cyan-300 px-8 text-lg font-semibold text-[#062a38] transition-[transform,background-color] hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300 active:scale-[0.97] sm:ml-auto"
              >
                {text.nav.cta}
              </Link>
            </>
          ) : null}
        </div>
      ))}
    </div>
  );
}
