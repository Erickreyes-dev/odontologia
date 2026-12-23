import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import type { Locale } from "@/lib/i18n/translations";
import { landingFont } from "../landing/font";
import { textosAcceso } from "./textos";

export type ClinicaDelAcceso = { nombre: string; logo: string | null; zona: string };

/** Partes de la fecha de hoy en la clínica: el número va grande y el resto lo acompaña. */
function hoyEn(zona: string, lang: Locale) {
  const parte = (opciones: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-HN", { timeZone: zona, ...opciones }).format(new Date());
  return { semana: parte({ weekday: "long" }), dia: parte({ day: "numeric" }), mes: parte({ month: "long" }) };
}

export const tituloAcceso = "text-balance font-[family-name:var(--font-landing)] text-3xl font-semibold leading-tight tracking-tight";

type MarcoProps = { panel: ReactNode; esquina?: ReactNode; ancho?: string; children: ReactNode };

/** Panel de la marca a un lado y el contenido al otro. En el celular el panel queda arriba. */
export function Marco({ panel, esquina, ancho = "max-w-sm", children }: MarcoProps) {
  return (
    <div
      data-no-auto-translate="true"
      className={`${landingFont.variable} grid min-h-svh bg-background font-[family-name:var(--font-geist-sans)] text-foreground lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]`}
    >
      <aside className="flex flex-col justify-between gap-6 bg-[#062a38] px-5 py-5 text-white sm:px-8 lg:p-12">
        <Link
          href="/"
          className="w-fit rounded font-[family-name:var(--font-landing)] text-lg font-bold tracking-tight focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300"
        >
          MediSoftCore
        </Link>

        {panel}
      </aside>

      <div className="flex min-w-0 flex-col px-5 pb-10 pt-4 sm:px-8">
        <div className="flex items-center justify-end gap-4">
          {esquina}
          <ThemeToggle />
        </div>
        <div className={`mx-auto flex w-full ${ancho} flex-1 flex-col justify-center py-6`}>{children}</div>
      </div>
    </div>
  );
}

/** Marco de las páginas de acceso: el día de hoy y la clínica a un lado, el formulario al otro. */
export function MarcoAcceso({ lang, clinica, children }: { lang: Locale; clinica?: ClinicaDelAcceso | null; children: ReactNode }) {
  const t = textosAcceso[lang];
  const { semana, dia, mes } = hoyEn(clinica?.zona ?? "America/Tegucigalpa", lang);

  return (
    <Marco
      panel={
        <>
          <div className="hidden font-[family-name:var(--font-landing)] font-semibold tracking-[-0.03em] lg:block">
            <p className="text-3xl text-[#c5dbe3] first-letter:uppercase xl:text-4xl">{semana}</p>
            <p className="text-[clamp(11rem,21vw,19rem)] leading-[0.82] tracking-[-0.06em] text-cyan-300 tabular-nums">{dia}</p>
            <p className="mt-6 text-3xl text-[#c5dbe3] first-letter:uppercase xl:text-4xl">{mes}</p>
          </div>

          <div className="flex items-center gap-4">
            {clinica?.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- la imagen la sube cada clínica
              <img src={clinica.logo} alt="" className="size-12 shrink-0 rounded-lg bg-white object-contain p-1 lg:size-14" />
            ) : null}
            <div className="min-w-0">
              <p className="text-balance break-words font-[family-name:var(--font-landing)] text-xl font-semibold leading-tight lg:text-2xl">
                {clinica?.nombre ?? t.panel.frase}
              </p>
              {clinica ? <p className="mt-1 text-sm text-[#9fc3d0]">{t.panel.equipo}</p> : null}
            </div>
          </div>
        </>
      }
    >
      {children}
    </Marco>
  );
}
