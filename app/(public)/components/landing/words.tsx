import type { CSSProperties } from "react";
import styles from "./landing.module.css";

/**
 * Parte un título en palabras que suben desde una máscara.
 * Con `delay` la entrada es CSS y corre desde el primer pintado (portadas).
 * Sin `delay` la anima LandingMotion cuando el título entra en pantalla.
 */
export function Words({ text, delay }: { text: string; delay?: number }) {
  return text.split(" ").map((word, index) => (
    <span key={`${word}-${index}`}>
      <span className={styles.word}>
        <span
          data-word={delay === undefined ? "" : undefined}
          className={delay === undefined ? undefined : styles.wordUp}
          style={delay === undefined ? undefined : ({ animationDelay: `${delay + index * 55}ms` } as CSSProperties)}
        >
          {word}
        </span>
      </span>{" "}
    </span>
  ));
}
