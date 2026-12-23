"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef, type ReactNode } from "react";
import { lempiras } from "./money";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export const MOTION_OK = "(prefers-reduced-motion: no-preference)";

/**
 * Raíz de las páginas públicas. Anima lo que se marca en el HTML:
 *   data-words  título hecho con <Words>
 *   data-rise   bloque o lista (sus hijos entran escalonados si lleva data-rise="items")
 *   data-draw   línea que se dibuja de izquierda a derecha
 * Solo toca lo que todavía está debajo de la pantalla: nada visible parpadea al cargar.
 */
export function LandingMotion({ children, className, lang }: { children: ReactNode; className: string; lang: string }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.matchMedia().add(MOTION_OK, () => {
        const waiting = (selector: string) =>
          gsap.utils.toArray<HTMLElement>(selector).filter((element) => element.getBoundingClientRect().top > window.innerHeight * 0.92);

        waiting("[data-words]").forEach((title) => {
          gsap.from(title.querySelectorAll("[data-word]"), {
            yPercent: 115,
            rotate: 5,
            duration: 0.9,
            ease: "power4.out",
            stagger: 0.045,
            scrollTrigger: { trigger: title, start: "top 86%", once: true },
          });
        });

        waiting("[data-rise]").forEach((block) => {
          gsap.from(block.dataset.rise === "items" ? block.children : block, {
            y: 44,
            opacity: 0,
            duration: 0.75,
            ease: "power3.out",
            stagger: 0.07,
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: block, start: "top 88%", once: true },
          });
        });

        waiting("[data-draw]").forEach((line) => {
          gsap.from(line, {
            scaleX: 0,
            transformOrigin: "left center",
            duration: 0.9,
            ease: "power3.inOut",
            scrollTrigger: { trigger: line, start: "top 90%", once: true },
          });
        });
      });
    },
    { scope: root },
  );

  return (
    // La página ya viene en su idioma: el traductor automático cambiaría sus textos.
    <div ref={root} lang={lang} data-no-auto-translate="true" className={className}>
      {children}
    </div>
  );
}

/** Escena que corre una vez al entrar en pantalla y se repite al pasar el cursor. */
export function useScene<T extends HTMLElement>(build: (timeline: gsap.core.Timeline, select: (selector: string) => HTMLElement[]) => void) {
  const root = useRef<T>(null);

  useGSAP(
    (_, contextSafe) => {
      const element = root.current;
      if (!element) return;

      const media = gsap.matchMedia();
      media.add(MOTION_OK, () => {
        const timeline = gsap.timeline({ scrollTrigger: { trigger: element, start: "top 78%", once: true } });
        build(timeline, gsap.utils.selector(element));

        const replay = contextSafe!(() => {
          if (timeline.progress() === 1) timeline.restart();
        });
        element.addEventListener("pointerenter", replay);
        return () => element.removeEventListener("pointerenter", replay);
      });
    },
    { scope: root },
  );

  return root;
}

/** Número que cuenta desde el valor anterior hasta el nuevo. */
export function Count({ value, format = lempiras, className }: { value: number; format?: (value: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const previous = useRef(value);

  useGSAP(
    () => {
      const element = ref.current;
      const from = previous.current;
      previous.current = value;
      if (!element || from === value || !window.matchMedia(MOTION_OK).matches) return;

      const counter = { value: from };
      element.textContent = format(from);
      gsap.to(counter, {
        value,
        duration: 0.9,
        ease: "power3.out",
        onUpdate: () => {
          element.textContent = format(Math.round(counter.value));
        },
        onComplete: () => {
          element.textContent = format(value);
        },
      });
    },
    { dependencies: [value], revertOnUpdate: true },
  );

  return (
    <span ref={ref} className={`whitespace-nowrap tabular-nums ${className ?? ""}`}>
      {format(value)}
    </span>
  );
}
