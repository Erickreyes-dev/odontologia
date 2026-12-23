import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { landingContent, type Lang } from "./content";
import { landingFont } from "./font";
import { HeroDay } from "./hero-day";
import styles from "./landing.module.css";
import { LanguageSwitch } from "./language-switch";
import { LandingMotion } from "./motion";
import { PatientStory } from "./patient-story";
import { Pricing, type LandingPackage } from "./pricing";
import { ClosingAgenda, MoneyScene, RoleScene, SiteScene } from "./scenes";
import { Words } from "./words";

const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600";
const primary = `inline-flex items-center justify-center whitespace-nowrap rounded-lg bg-cyan-700 font-medium text-white transition-colors hover:bg-cyan-800 dark:bg-cyan-400 dark:text-slate-950 dark:hover:bg-cyan-300 ${focusRing}`;
const container = "mx-auto w-full max-w-[1240px] px-4 sm:px-8";
const h2 = "text-balance font-[family-name:var(--font-landing)] text-[clamp(2.1rem,5vw,4.4rem)] font-semibold leading-[1.04] tracking-[-0.03em]";

function Heading({ title, soft, children }: { title: string; soft?: string; children?: ReactNode }) {
  return (
    <div className="mb-10 max-w-4xl sm:mb-16">
      <h2 data-words className={h2}>
        <Words text={title} />
        {soft ? (
          <span className="text-muted-foreground lg:block">
            <Words text={soft} />
          </span>
        ) : null}
      </h2>
      {children}
    </div>
  );
}

export function PlatformLanding({ lang, packages }: { lang: Lang; packages: LandingPackage[] }) {
  const text = landingContent[lang];
  const enIngles = lang === "en" ? "?lang=en" : "";
  const trialDays = Math.max(0, ...packages.map((item) => item.trialDays));
  const links = [
    ["#como-funciona", text.nav.how],
    ["#modulos", text.nav.modules],
    ["#precios", text.nav.pricing],
    ["#preguntas", text.nav.faq],
  ];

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

      <header className="dark sticky top-0 z-30 border-b border-white/15 bg-[#062a38] text-white">
        <div className={`${container} flex h-16 items-center gap-3 lg:gap-8`}>
          <Link href="/" className="font-[family-name:var(--font-landing)] text-lg font-bold tracking-tight">
            MediSoftCore
          </Link>
          <nav className="hidden items-center gap-6 text-[15px] text-[#c5dbe3] lg:flex">
            {links.map(([href, label]) => (
              <a key={href} href={href} className="transition-colors hover:text-white">
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-4">
            <div className="hidden items-center gap-3 md:flex">
              <LanguageSwitch lang={lang} />
              <ThemeToggle />
            </div>
            <Link href={`/login${enIngles}`} className="hidden whitespace-nowrap px-1.5 py-2 text-sm font-medium min-[350px]:block sm:px-2 sm:text-[15px] hover:text-cyan-700 dark:hover:text-cyan-300">
              {text.nav.login}
            </Link>
            <Link href={`/registro-clinica${enIngles}`} className={`${primary} h-10 px-3 text-sm sm:px-4 sm:text-[15px]`}>
              {text.nav.cta}
            </Link>
          </div>
        </div>
      </header>

      <div id="contenido">
        <section className="relative overflow-hidden pb-16 sm:pb-24">
          <div aria-hidden className="absolute inset-x-0 bottom-60 top-0 bg-[#062a38]" />
          <div className={`${container} relative`}>
            <div className="pb-10 pt-10 text-white sm:pb-14 sm:pt-16">
              <h1 className="font-[family-name:var(--font-landing)] text-[clamp(2.7rem,7.3vw,6.4rem)] font-semibold leading-[0.98] tracking-[-0.04em]">
                <span className="block">
                  <Words text={text.hero.title} delay={0} />
                </span>
                <span className="block text-cyan-300">
                  <Words text={text.hero.titleSoft} delay={260} />
                </span>
              </h1>
              <div className={`${styles.rise} mt-7 flex flex-col gap-x-12 gap-y-6 lg:flex-row lg:items-center lg:justify-between`} style={{ animationDelay: "320ms" }}>
                <p className="max-w-[52ch] text-lg leading-relaxed text-[#c5dbe3]">
                  {text.hero.body} {trialDays > 0 ? text.hero.trial(trialDays) : null}
                </p>
                <div className="flex shrink-0 flex-wrap items-center gap-3">
                  <Link
                    href={`/registro-clinica${enIngles}`}
                    className="inline-flex h-14 items-center whitespace-nowrap rounded-xl bg-cyan-300 px-7 text-lg font-semibold text-[#062a38] transition-[transform,background-color] hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300 active:scale-[0.97]"
                  >
                    {text.nav.cta}
                  </Link>
                  <a
                    href="#precios"
                    className="inline-flex h-14 items-center whitespace-nowrap rounded-xl border border-white/35 px-7 text-lg font-medium transition-[transform,background-color,color] hover:bg-white hover:text-[#062a38] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300 active:scale-[0.97]"
                  >
                    {text.hero.secondary}
                  </a>
                </div>
              </div>
            </div>
            <HeroDay lang={lang} />
          </div>
        </section>

        <section id="como-funciona" className="scroll-mt-16 py-16 sm:py-24">
          <div className={container}>
            <Heading title={text.story.title} soft={text.story.titleSoft} />
            <PatientStory lang={lang} />
          </div>
        </section>

        <section className="border-t border-border bg-slate-50 py-16 dark:bg-slate-900/40 sm:py-28">
          <div className={container}>
            <Heading title={text.money.title} soft={text.money.titleSoft}>
              <p data-rise className="mt-6 max-w-[56ch] text-lg text-muted-foreground">
                {text.money.body}
              </p>
            </Heading>
            <MoneyScene lang={lang} />
          </div>
        </section>

        <section id="modulos" className="scroll-mt-16 border-t border-border py-16 sm:py-28">
          <div className={container}>
            <Heading title={text.modules.title} soft={text.modules.titleSoft} />
            <div className="space-y-12 sm:space-y-0">
              {text.modules.groups.map((group, index) => (
                <div key={group.who} className="relative grid items-center gap-x-14 gap-y-6 pt-8 sm:py-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
                  <span aria-hidden data-draw className="absolute inset-x-0 top-0 h-px bg-foreground/25" />
                  <div>
                    <h3 data-words className="font-[family-name:var(--font-landing)] text-[clamp(1.9rem,3.6vw,3.2rem)] font-semibold leading-none tracking-[-0.03em]">
                      <Words text={group.who} />
                    </h3>
                    <ul data-rise="items" className="mt-6 grid gap-x-10 gap-y-3 text-[17px] sm:grid-cols-2">
                      {group.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <RoleScene index={index} lang={lang} />
                </div>
              ))}
            </div>
            <p className="mt-6 text-sm text-muted-foreground">{text.sample}</p>
          </div>
        </section>

        <section className="bg-cyan-300 text-[#062a38]">
          <div className={`${container} grid items-end gap-10 pt-16 sm:pt-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16`}>
            <div className="lg:pb-24">
              <h2 data-words className={h2}>
                <Words text={text.site.title} />
              </h2>
              <p data-rise className="mt-6 max-w-[46ch] text-lg">
                {text.site.body}
              </p>
            </div>
            <SiteScene lang={lang} />
          </div>
        </section>

        <section id="precios" className="scroll-mt-16 bg-slate-50 py-16 dark:bg-slate-900/40 sm:py-28">
          <div className={container}>
            <Heading title={text.pricing.title} />
            <Pricing packages={packages} lang={lang} />
          </div>
        </section>

        <section id="preguntas" className="scroll-mt-16 border-t border-border py-16 sm:py-28">
          <div className={`${container} grid gap-x-16 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]`}>
            <Heading title={text.faq.title} />
            <div>
              {text.faq.items.map(([question, answer]) => (
                <details key={question} className={`${styles.faq} group border-t border-border last:border-b`}>
                  <summary
                    className={`flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-medium [&::-webkit-details-marker]:hidden ${focusRing}`}
                  >
                    {question}
                    <span
                      aria-hidden
                      className="relative size-3.5 shrink-0 before:absolute before:left-0 before:top-1/2 before:h-0.5 before:w-full before:-translate-y-1/2 before:bg-current after:absolute after:left-1/2 after:top-0 after:h-full after:w-0.5 after:-translate-x-1/2 after:bg-current after:transition-transform after:duration-300 group-open:after:rotate-90 group-open:after:scale-y-0"
                    />
                  </summary>
                  <p className="max-w-[62ch] pb-6 text-[17px] leading-relaxed text-muted-foreground">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="overflow-hidden bg-[#062a38] pb-10 pt-20 text-white sm:pt-32">
          <div className={container}>
            <h2 data-words className="max-w-[16ch] text-balance font-[family-name:var(--font-landing)] text-[clamp(2.6rem,7.6vw,6.8rem)] font-semibold leading-[0.98] tracking-[-0.04em]">
              <Words text={text.close.title} />
            </h2>
            <ClosingAgenda lang={lang} />
          </div>
        </section>
      </div>

      <footer className="dark border-t border-white/15 bg-[#062a38] py-8 text-white">
        <div className={`${container} flex flex-wrap items-center gap-x-8 gap-y-4 text-sm text-[#c5dbe3]`}>
          <p>
            <span className="font-semibold text-white">MediSoftCore</span> {text.footer.tagline}
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 sm:ml-auto">
            <Link href={`/login${enIngles}`} className="hover:text-foreground">
              {text.footer.login}
            </Link>
            <Link href="/politicas-de-privacidad" className="hover:text-foreground">
              {text.footer.privacy}
            </Link>
            <LanguageSwitch lang={lang} />
            <ThemeToggle />
          </div>
        </div>
      </footer>
    </LandingMotion>
  );
}
