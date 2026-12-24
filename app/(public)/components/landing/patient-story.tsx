"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef, useState, type ReactNode } from "react";
import { landingContent, type Lang } from "./content";
import styles from "./landing.module.css";
import { lempiras } from "./money";
import { Count, MOTION_OK } from "./motion";

gsap.registerPlugin(useGSAP, ScrollTrigger);

// Montos de ejemplo que cuadran entre documentos: lo cotizado menos el anticipo se reparte en tres cuotas.
const STAGES = [1200, 800, 6000];
const QUOTED = 8000;
const DOWN = 2000;
const INSTALLMENT = 2000;
const AMOUNTS = [0, QUOTED, QUOTED - DOWN, QUOTED - DOWN - INSTALLMENT];

export type Specialty = "general" | "dental";

/** Lo que se debe y lo que se ha pagado en cada paso del recorrido. */
const MONEY: Record<Specialty, { total: number; paid: number[]; amounts: number[] }> = {
  general: { total: 1500, paid: [0, 0, 1000, 1500], amounts: [0, 1500, 500, 0] },
  dental: { total: QUOTED, paid: [0, 0, DOWN, DOWN + INSTALLMENT], amounts: AMOUNTS },
};

const storyText = (lang: Lang, specialty: Specialty) => (specialty === "dental" ? landingContent[lang].story : landingContent[lang].general);

function Row({ label, value, strong = false }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2.5 ${strong ? "font-semibold" : ""}`}>
      <span className={strong ? "" : "text-slate-600"}>{label}</span>
      <span className="whitespace-nowrap text-right tabular-nums">{value}</span>
    </div>
  );
}

function Document({ index, lang, specialty }: { index: number; lang: Lang; specialty: Specialty }) {
  if (specialty === "dental") return <DentalDocument index={index} lang={lang} />;
  const { heading, rows } = landingContent[lang].general.docs[index];

  return (
    <>
      {/* En pantallas anchas el sello de pagado cae sobre el último papel: se le deja lugar. */}
      <h4 className={`mb-2 text-lg font-semibold ${index === 3 ? "lg:mb-9" : ""}`}>{heading}</h4>
      <div className="divide-y divide-slate-200">
        {rows.map(([label, value], position) => (
          <Row key={label} strong={position === rows.length - 1} label={label} value={typeof value === "number" ? lempiras(value) : value} />
        ))}
      </div>
    </>
  );
}

function DentalDocument({ index, lang }: { index: number; lang: Lang }) {
  const text = landingContent[lang].story;

  if (index === 0) {
    return (
      <>
        <h4 className="mb-2 text-lg font-semibold">{text.record.heading}</h4>
        <div className="divide-y divide-slate-200">
          <Row label={text.record.surface} value={text.record.surfaceValue} />
          <Row
            label={text.record.finding}
            value={
              <span className="inline-flex items-center gap-2">
                <i className="size-2.5 rounded-[3px] bg-red-600" />
                {text.record.findingValue}
              </span>
            }
          />
          <Row label={text.record.file} value={text.record.fileValue} />
        </div>
      </>
    );
  }

  if (index === 1) {
    return (
      <>
        <h4 className="mb-2 text-lg font-semibold">{text.plan.heading}</h4>
        <div className="divide-y divide-slate-200">
          {text.plan.rows.map((row, position) => (
            <Row
              key={row}
              label={
                <>
                  <span className="mr-3 text-slate-900">
                    {text.plan.stage} {position + 1}
                  </span>
                  {row}
                </>
              }
              value={lempiras(STAGES[position])}
            />
          ))}
          <Row strong label={text.plan.total} value={lempiras(QUOTED)} />
        </div>
      </>
    );
  }

  if (index === 2) {
    return (
      <>
        <h4 className="mb-2 text-lg font-semibold">{text.finance.heading}</h4>
        <Row strong label={text.finance.down} value={lempiras(DOWN)} />
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {text.finance.dates.map((date, position) => (
            <div key={date} className="flex items-baseline justify-between gap-3 rounded-lg bg-cyan-100 px-3 py-2 sm:block sm:p-3">
              <p className="text-sm text-slate-600">
                {text.finance.installment} {position + 1}
              </p>
              <p className="order-last text-lg font-semibold tabular-nums sm:text-xl">{lempiras(INSTALLMENT)}</p>
              <p className="text-sm text-slate-600">{date}</p>
            </div>
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <h4 className="text-lg font-semibold">{text.receipt.heading}</h4>
      <p className="pb-3 text-slate-600">{text.receipt.patient}</p>
      <div className="divide-y divide-dashed divide-slate-300 border-t border-dashed border-slate-300">
        <Row label={text.receipt.before} value={lempiras(AMOUNTS[2])} />
        <Row label={text.receipt.paid} value={lempiras(-INSTALLMENT)} />
        <Row strong label={text.receipt.after} value={lempiras(AMOUNTS[3])} />
      </div>
    </>
  );
}

function Balance({ stage, lang, specialty, large = false }: { stage: number; lang: Lang; specialty: Specialty; large?: boolean }) {
  const text = storyText(lang, specialty);
  const { total, paid, amounts } = MONEY[specialty];

  return (
    <>
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-medium">{text.patient}</p>
        <p className="text-sm text-[#9fc3d0]">{landingContent[lang].sample}</p>
      </div>
      <div className="mt-2 flex items-end justify-between gap-6">
        <p key={stage} className={`${styles.rise} min-w-0 font-semibold leading-snug ${large ? "text-2xl" : "text-lg"}`}>
          {text.states[stage]}
        </p>
        <div className="shrink-0 text-right">
          <p className="text-sm text-[#9fc3d0]">{text.amounts[stage]}</p>
          <p className={`font-[family-name:var(--font-landing)] font-semibold leading-none tracking-tight ${large ? "text-6xl xl:text-7xl" : "text-2xl"}`}>
            <Count value={amounts[stage]} />
          </p>
        </div>
      </div>
      <div aria-hidden className={`mt-4 overflow-hidden rounded-full bg-white/15 ${large ? "h-2.5" : "h-1.5"}`}>
        <div
          className="h-full origin-left bg-cyan-300 transition-transform duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ transform: `scaleX(${paid[stage] / total})` }}
        />
      </div>
    </>
  );
}

/** Los documentos se van apilando: el actual al frente y los anteriores asomados detrás. */
const pile = (offset: number) =>
  offset < 0
    ? "translateY(145%) rotate(9deg)"
    : `translateY(${offset * -26}px) rotate(${[0, -2.2, 1.8, -3][offset]}deg) scale(${1 - offset * 0.035})`;

export function PatientStory({ lang, specialty }: { lang: Lang; specialty: Specialty }) {
  const text = storyText(lang, specialty);
  const root = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState(0);

  useGSAP(
    () => {
      gsap.utils.toArray<HTMLElement>("[data-step]").forEach((step, index) => {
        ScrollTrigger.create({
          trigger: step,
          start: "top 58%",
          end: "bottom 58%",
          onToggle: (self) => {
            if (self.isActive) setStage(index);
          },
        });
      });

      const media = gsap.matchMedia();
      media.add(MOTION_OK, () => {
        gsap.fromTo(
          "[data-line]",
          { scaleY: 0 },
          { scaleY: 1, ease: "none", scrollTrigger: { trigger: "[data-steps]", start: "top 58%", end: "bottom 58%", scrub: 0.4 } },
        );
      });
      // En pantallas angostas no hay pila: cada documento cae en su paso.
      media.add(`${MOTION_OK} and (max-width: 1023px)`, () => {
        gsap.utils.toArray<HTMLElement>("[data-doc]").forEach((doc, index) => {
          gsap.from(doc, {
            y: 70,
            rotate: index % 2 ? -5 : 5,
            duration: 0.9,
            ease: "back.out(1.5)",
            scrollTrigger: { trigger: doc, start: "top 92%", once: true },
          });
        });
      });
    },
    { scope: root },
  );

  return (
    <div ref={root} className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-20">
      <div className="sticky top-[4.5rem] z-10 rounded-2xl bg-[#062a38] p-4 text-white sm:p-6 lg:hidden">
        <Balance stage={stage} lang={lang} specialty={specialty} />
      </div>

      <ol data-steps className="relative ml-1.5">
        <span aria-hidden className="absolute inset-y-0 left-0 w-0.5 bg-border" />
        <span aria-hidden data-line className="absolute inset-y-0 left-0 w-0.5 origin-top bg-cyan-600 dark:bg-cyan-400" />
        {text.steps.map((step, index) => (
          <li key={step.title} data-step className="relative pb-16 pl-6 last:pb-0 sm:pl-10 lg:flex lg:min-h-[74vh] lg:flex-col lg:justify-center lg:pb-0">
            <p className="font-medium text-cyan-700 dark:text-cyan-300">{step.date}</p>
            <h3 className="mt-1 text-balance font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight lg:text-[2.6rem] lg:leading-[1.08]">
              {step.title}
            </h3>
            <p className="mt-3 max-w-[46ch] text-muted-foreground lg:text-lg">{step.body}</p>
            <div
              data-doc
              className="mt-6 max-w-lg rounded-xl bg-white p-5 text-[15px] text-slate-900 shadow-[0_18px_40px_-20px_rgba(6,42,56,0.6)] ring-1 ring-slate-200 lg:hidden"
            >
              <Document index={index} lang={lang} specialty={specialty} />
            </div>
          </li>
        ))}
      </ol>

      <div className="hidden lg:block">
        <div className="sticky top-[5.5rem] flex h-[min(38rem,calc(100vh-7rem))] flex-col overflow-hidden rounded-3xl bg-[#062a38] p-9 text-white">
          <Balance stage={stage} lang={lang} specialty={specialty} large />
          <div className="relative mt-24 flex-1">
            {text.steps.map((step, index) => (
              <div
                key={step.title}
                aria-hidden={stage !== index}
                className="absolute inset-x-4 top-0 min-h-[17rem] rounded-xl bg-white p-6 text-base text-slate-900 shadow-[0_24px_50px_-18px_rgba(0,0,0,0.65)] transition-transform duration-700 ease-[cubic-bezier(0.22,1.15,0.36,1)] motion-reduce:transition-none"
                style={{ transform: pile(stage - index), zIndex: index }}
              >
                <Document index={index} lang={lang} specialty={specialty} />
                {index === 3 && stage === 3 ? (
                  <p
                    aria-hidden
                    className={`${styles.stamp} absolute right-5 top-4 -rotate-12 rounded-lg border-4 border-cyan-600 bg-white/80 px-4 py-1 font-[family-name:var(--font-landing)] text-3xl font-bold text-cyan-700`}
                  >
                    {text.paid}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
