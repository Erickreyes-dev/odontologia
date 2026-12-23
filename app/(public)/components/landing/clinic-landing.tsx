import { Facebook, Instagram, MessageCircle, Twitter } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { TenantAppointmentForm } from "@/components/tenant-appointment-form";
import { ThemeToggle } from "@/components/theme-toggle";
import type { Lang } from "./content";
import { landingFont } from "./font";
import styles from "./landing.module.css";
import { LanguageSwitch } from "./language-switch";
import { LandingMotion } from "./motion";
import { WeekCover, WeekHours } from "./week-cover";
import { Words } from "./words";

export type ClinicLandingData = {
  name: string;
  logo: string | null;
  photo: string | null;
  mission: string | null;
  vision: string | null;
  hoursNote: string | null;
  schedule: { dia: string; cerrado: boolean; abre: string; cierra: string }[];
  email: string | null;
  phone: string | null;
  facebook: string | null;
  twitter: string | null;
  instagram: string | null;
  whatsapp: string | null;
  services: { id: string; name: string; description: string | null; minutes: number; price: string | null }[];
  promotions: { id: string; name: string; description: string | null; price: string; before: string; saving: string | null }[];
};

const TEXT = {
  es: {
    services: "Servicios",
    promotions: "Promociones",
    about: "Nosotros",
    contact: "Contacto",
    book: "Agendar cita",
    intro: "Elige un día y envía tu solicitud. La clínica te contactará para confirmar la cita.",
    upon: "Según evaluación",
    save: "Ahorras",
    mission: "Misión",
    vision: "Visión",
    hours: "Horario",
    closed: "Cerrado",
    phone: "Teléfono",
    email: "Correo",
    social: "Redes",
    staff: "Acceso del equipo",
    made: "Página creada con",
    skip: "Saltar al contenido",
  },
  en: {
    services: "Services",
    promotions: "Promotions",
    about: "About",
    contact: "Contact",
    book: "Book appointment",
    intro: "Pick a day and send your request. The clinic will contact you to confirm the appointment.",
    upon: "Upon evaluation",
    save: "You save",
    mission: "Mission",
    vision: "Vision",
    hours: "Hours",
    closed: "Closed",
    phone: "Phone",
    email: "Email",
    social: "Social",
    staff: "Staff sign in",
    made: "Page made with",
    skip: "Skip to content",
  },
};

const DAYS: Record<string, { index: number; en: string }> = {
  domingo: { index: 0, en: "Sunday" },
  lunes: { index: 1, en: "Monday" },
  martes: { index: 2, en: "Tuesday" },
  miercoles: { index: 3, en: "Wednesday" },
  jueves: { index: 4, en: "Thursday" },
  viernes: { index: 5, en: "Friday" },
  sabado: { index: 6, en: "Saturday" },
};

const dayInfo = (name: string) => DAYS[name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()];

const container = "mx-auto w-full max-w-[1240px] px-4 sm:px-8";
const h2 = "text-balance font-[family-name:var(--font-landing)] text-[clamp(2.1rem,5vw,4.4rem)] font-semibold leading-[1.04] tracking-[-0.03em]";

function ContactRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-border py-4 sm:grid-cols-[8rem_1fr]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words font-medium">{children}</dd>
    </div>
  );
}

export function ClinicLanding({ clinic, lang }: { clinic: ClinicLandingData; lang: Lang }) {
  const text = TEXT[lang];
  const closedWeekdays = clinic.schedule.flatMap((item) => {
    const day = item.cerrado ? dayInfo(item.dia) : undefined;
    return day ? [day.index] : [];
  });
  // Si todos los días figuran cerrados, el horario no está bien configurado: no bloqueamos el calendario.
  const bookableClosedDays = new Set(closedWeekdays).size < 7 ? closedWeekdays : [];
  const week = clinic.schedule.flatMap((item) => {
    const day = dayInfo(item.dia);
    return day ? [{ index: day.index, short: (lang === "en" ? day.en : item.dia).slice(0, 3), closed: item.cerrado, opens: item.abre, closes: item.cierra }] : [];
  });
  const hasAbout = Boolean(clinic.mission || clinic.vision);
  const hasHours = clinic.schedule.length > 0 || Boolean(clinic.hoursNote);
  const social = [
    { label: "WhatsApp", href: clinic.whatsapp, Icon: MessageCircle },
    { label: "Instagram", href: clinic.instagram, Icon: Instagram },
    { label: "Facebook", href: clinic.facebook, Icon: Facebook },
    { label: "X", href: clinic.twitter, Icon: Twitter },
  ].filter((item) => Boolean(item.href));
  const hasContact = hasHours || Boolean(clinic.phone || clinic.email) || social.length > 0;
  const links = [
    clinic.services.length ? ["#servicios", text.services] : null,
    clinic.promotions.length ? ["#promociones", text.promotions] : null,
    hasAbout ? ["#nosotros", text.about] : null,
    hasContact ? ["#contacto", text.contact] : null,
  ].filter((item): item is string[] => item !== null);

  return (
    <LandingMotion
      key={lang}
      lang={lang}
      className={`${landingFont.variable} min-h-screen bg-background font-[family-name:var(--font-geist-sans)] text-foreground`}
    >
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-foreground focus:px-4 focus:py-2 focus:text-background"
      >
        {text.skip}
      </a>

      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className={`${container} flex h-16 items-center gap-3 lg:gap-8`}>
          <Link href="/" className="flex min-w-0 items-center gap-3">
            {clinic.logo ? (
              <Image src={clinic.logo} alt="" width={40} height={40} className="size-10 shrink-0 rounded-lg object-cover" unoptimized />
            ) : null}
            <span className="truncate font-[family-name:var(--font-landing)] text-lg font-bold tracking-tight">{clinic.name}</span>
          </Link>
          <nav className="hidden items-center gap-6 text-[15px] text-muted-foreground lg:flex">
            {links.map(([href, label]) => (
              <a key={href} href={href} className="transition-colors hover:text-foreground">
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-4">
            <div className="hidden items-center gap-3 md:flex">
              <LanguageSwitch lang={lang} />
              <ThemeToggle />
            </div>
            <a
              href="#cita"
              className="inline-flex h-10 items-center rounded-lg bg-cyan-700 px-4 text-[15px] font-medium text-white transition-colors hover:bg-cyan-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 dark:bg-cyan-400 dark:text-slate-950 dark:hover:bg-cyan-300"
            >
              {text.book}
            </a>
          </div>
        </div>
      </header>

      <div id="contenido">
        <section className={`${container} grid grid-cols-[minmax(0,1fr)] gap-8 pb-16 pt-9 sm:pb-24 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:gap-14`}>
          <div className="flex min-w-0 flex-col">
            <h1 className="text-balance break-words font-[family-name:var(--font-landing)] text-[clamp(2.7rem,6.4vw,5.6rem)] font-semibold leading-[0.98] tracking-[-0.04em]">
              <Words text={clinic.name} delay={0} />
            </h1>
            <p className={`${styles.rise} mt-5 max-w-[48ch] text-lg leading-relaxed text-muted-foreground`}>{text.intro}</p>
            {/* Sin foto, en el teléfono pasa directo al calendario. */}
            <div className={`${styles.stagePanel} relative mt-8 min-h-52 flex-1 overflow-hidden rounded-2xl sm:min-h-80 ${clinic.photo ? "" : "hidden sm:block"}`}>
              {clinic.photo ? (
                <Image src={clinic.photo} alt={clinic.name} fill sizes="(min-width: 1024px) 60vw, 100vw" className={`${styles.photo} object-cover`} priority unoptimized />
              ) : (
                <WeekCover days={week} name={clinic.name} closedLabel={text.closed} />
              )}
            </div>
          </div>

          <div id="cita" className={`${styles.stagePanel} scroll-mt-24 self-start rounded-2xl border border-border bg-background p-4 shadow-[0_24px_60px_-36px_rgba(6,42,56,0.5)] sm:p-7`}>
            <h2 className="mb-1 font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight">{text.book}</h2>
            <TenantAppointmentForm lang={lang} closedWeekdays={bookableClosedDays} />
          </div>
        </section>

        {clinic.services.length ? (
          <section id="servicios" className="scroll-mt-16 border-t border-border py-16 sm:py-24">
            <div className={container}>
              <h2 data-words className={`${h2} mb-10`}>
                <Words text={text.services} />
              </h2>
              <ul data-rise="items" className="grid gap-x-14 md:grid-cols-2">
                {clinic.services.map((service) => (
                  <li key={service.id} className="group relative grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 border-t border-border py-6">
                    <span
                      aria-hidden
                      className="absolute inset-x-0 -top-px h-0.5 origin-left scale-x-0 bg-cyan-600 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100 motion-reduce:transition-none dark:bg-cyan-400"
                    />
                    <h3 className="text-xl font-semibold">{service.name}</h3>
                    <p className="text-right text-lg font-semibold tabular-nums">
                      {service.price ?? <span className="text-base font-normal text-muted-foreground">{text.upon}</span>}
                    </p>
                    {service.description ? <p className="max-w-[52ch] text-muted-foreground">{service.description}</p> : <span />}
                    <p className="text-right text-muted-foreground">{service.minutes} min</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        {clinic.promotions.length ? (
          <section id="promociones" className="scroll-mt-16 bg-[#062a38] py-16 text-white sm:py-24">
            <div className={container}>
              <h2 data-words className={`${h2} mb-10`}>
                <Words text={text.promotions} />
              </h2>
              <ul data-rise="items" className="grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]">
                {clinic.promotions.map((promotion) => (
                  <li key={promotion.id} className="flex flex-col rounded-2xl bg-cyan-300 p-6 text-[#062a38] sm:p-8">
                    <h3 className="text-xl font-semibold">{promotion.name}</h3>
                    {promotion.description ? <p className="mt-2">{promotion.description}</p> : null}
                    <div className="mt-auto pt-8">
                      <p className="flex flex-wrap items-baseline gap-x-3">
                        <span className="font-[family-name:var(--font-landing)] text-5xl font-semibold tabular-nums tracking-tight">{promotion.price}</span>
                        {promotion.saving ? (
                          <s className="relative tabular-nums no-underline">
                            {promotion.before}
                            <span aria-hidden data-draw className="absolute inset-x-[-2px] top-1/2 h-0.5 bg-red-700" />
                          </s>
                        ) : null}
                      </p>
                      {promotion.saving ? (
                        <p className="mt-1 font-medium">
                          {text.save} {promotion.saving}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        {hasAbout ? (
          <section id="nosotros" className="scroll-mt-16 border-t border-border py-16 sm:py-24">
            <div className={`${container} grid gap-12 md:grid-cols-2 lg:gap-20`}>
              {[
                [text.mission, clinic.mission],
                [text.vision, clinic.vision],
              ].map(([title, body]) =>
                body ? (
                  <div key={title}>
                    <h2 data-words className="font-[family-name:var(--font-landing)] text-3xl font-semibold tracking-tight">
                      <Words text={title ?? ""} />
                    </h2>
                    <p data-rise className="mt-4 max-w-[58ch] whitespace-pre-line text-lg leading-relaxed text-muted-foreground">{body}</p>
                  </div>
                ) : null,
              )}
            </div>
          </section>
        ) : null}

        {hasContact ? (
          <section id="contacto" className="scroll-mt-16 border-t border-border bg-slate-50 py-16 dark:bg-slate-900/40 sm:py-24">
            <div className={`${container} grid gap-12 md:grid-cols-2 lg:gap-20`}>
              {hasHours ? (
                <div>
                  <h2 data-words className={`${h2} mb-8`}>
                    <Words text={text.hours} />
                  </h2>
                  {clinic.schedule.length ? (
                    <WeekHours
                      closedLabel={text.closed}
                      days={clinic.schedule.map((item) => {
                        const day = dayInfo(item.dia);
                        return {
                          index: day?.index ?? null,
                          label: lang === "en" ? (day?.en ?? item.dia) : item.dia,
                          value: item.cerrado ? null : `${item.abre} – ${item.cierra}`,
                        };
                      })}
                    />
                  ) : (
                    <p className="whitespace-pre-line text-lg">{clinic.hoursNote}</p>
                  )}
                </div>
              ) : null}
              {clinic.phone || clinic.email || social.length ? (
                <div>
                  <h2 data-words className={`${h2} mb-8`}>
                    <Words text={text.contact} />
                  </h2>
                  <dl data-rise="items">
                    {clinic.phone ? (
                      <ContactRow label={text.phone}>
                        <a href={`tel:${clinic.phone.replace(/[^\d+]/g, "")}`} className="hover:text-cyan-700 dark:hover:text-cyan-300">
                          {clinic.phone}
                        </a>
                      </ContactRow>
                    ) : null}
                    {clinic.email ? (
                      <ContactRow label={text.email}>
                        <a href={`mailto:${clinic.email}`} className="hover:text-cyan-700 dark:hover:text-cyan-300">
                          {clinic.email}
                        </a>
                      </ContactRow>
                    ) : null}
                    {social.length ? (
                      <ContactRow label={text.social}>
                        <span className="flex flex-wrap gap-x-5 gap-y-2">
                          {social.map(({ label, href, Icon }) => (
                            <a
                              key={label}
                              href={href ?? undefined}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 hover:text-cyan-700 dark:hover:text-cyan-300"
                            >
                              <Icon className="size-4" aria-hidden /> {label}
                            </a>
                          ))}
                        </span>
                      </ContactRow>
                    ) : null}
                  </dl>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>

      <footer className="border-t border-border py-8">
        <div className={`${container} flex flex-wrap items-center gap-x-8 gap-y-4 text-sm text-muted-foreground`}>
          <p>
            {text.made} <span className="font-semibold text-foreground">MediSoftCore</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 sm:ml-auto">
            <Link href={lang === "en" ? "/login?lang=en" : "/login"} className="hover:text-foreground">
              {text.staff}
            </Link>
            <LanguageSwitch lang={lang} />
            <ThemeToggle />
          </div>
        </div>
      </footer>
    </LandingMotion>
  );
}
