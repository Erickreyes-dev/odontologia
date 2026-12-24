"use client";

import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useState } from "react";
import { landingContent, type Lang } from "./content";
import { Heading } from "./heading";
import { PatientStory, type Specialty } from "./patient-story";

const SPECIALTIES: Specialty[] = ["general", "dental"];

/** El mismo recorrido, contado para la especialidad de quien lee. */
export function SpecialtyStory({ lang }: { lang: Lang }) {
  const { tabs, general, story } = landingContent[lang];
  const [specialty, setSpecialty] = useState<Specialty>("general");
  const text = specialty === "dental" ? story : general;

  // Cada recorrido mide distinto: lo que sigue en la página recalcula dónde empieza.
  useEffect(() => {
    ScrollTrigger.refresh();
  }, [specialty]);

  return (
    <>
      <fieldset className="mb-8 inline-flex flex-wrap gap-1 rounded-xl border border-border bg-slate-100 p-1 dark:bg-slate-900">
        <legend className="sr-only">{tabs.label}</legend>
        {SPECIALTIES.map((key) => (
          <label
            key={key}
            className="flex min-h-11 cursor-pointer items-center rounded-lg px-4 font-medium text-muted-foreground transition-colors hover:text-foreground has-[:checked]:bg-[#062a38] has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cyan-600 dark:has-[:checked]:bg-cyan-300 dark:has-[:checked]:text-[#062a38]"
          >
            <input type="radio" name="recorrido" value={key} className="sr-only" checked={specialty === key} onChange={() => setSpecialty(key)} />
            {tabs[key]}
          </label>
        ))}
      </fieldset>
      <Heading key={`titulo-${specialty}`} title={text.title} soft={text.titleSoft} />
      <PatientStory key={specialty} lang={lang} specialty={specialty} />
    </>
  );
}
