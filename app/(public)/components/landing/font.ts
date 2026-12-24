import localFont from "next/font/local";

/**
 * Titulares: Funnel Display (licencia SIL OFL 1.1, https://fonts.google.com/specimen/Funnel+Display).
 * El archivo va en el proyecto para que compilar no dependa de que Google responda. El texto corrido usa Geist, que ya carga el layout.
 */
export const landingFont = localFont({
  src: [
    { path: "../../../fonts/FunnelDisplay-latin.woff2", weight: "600", style: "normal" },
    { path: "../../../fonts/FunnelDisplay-latin.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-landing",
});
