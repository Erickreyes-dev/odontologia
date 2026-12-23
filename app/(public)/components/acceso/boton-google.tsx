"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n/i18n-provider";

type Google = {
  accounts: {
    id: {
      initialize: (opciones: { client_id: string; callback: (respuesta: { credential?: string }) => void }) => void;
      renderButton: (lugar: HTMLElement, opciones: Record<string, unknown>) => void;
    };
  };
};
declare global {
  interface Window {
    google?: Google;
  }
}

const CLIENTE = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const SCRIPT = "https://accounts.google.com/gsi/client";
export const hayGoogle = Boolean(CLIENTE);

/**
 * Botón oficial de Google. El aviso flotante que se usaba antes deja de aparecer durante horas si alguien lo cierra
 * una vez; este botón siempre abre la ventana para elegir la cuenta.
 */
export function BotonGoogle({ onCredencial, fallo }: { onCredencial: (credencial: string) => void; fallo: string }) {
  const { locale } = useI18n();
  const lugar = useRef<HTMLDivElement>(null);
  const alElegir = useRef(onCredencial);
  const [error, setError] = useState(false);

  useEffect(() => {
    alElegir.current = onCredencial;
  }, [onCredencial]);

  useEffect(() => {
    if (!CLIENTE) return;
    let quitado = false;

    const dibujar = () => {
      if (quitado || !lugar.current || !window.google) return;
      window.google.accounts.id.initialize({
        client_id: CLIENTE,
        callback: ({ credential }) => (credential ? alElegir.current(credential) : setError(true)),
      });
      lugar.current.replaceChildren();
      window.google.accounts.id.renderButton(lugar.current, {
        theme: "outline",
        size: "large",
        text: "continue_with",
        locale,
        width: Math.min(400, Math.max(200, Math.floor(lugar.current.clientWidth))),
      });
    };
    const fallar = () => !quitado && setError(true);

    if (window.google) dibujar();
    else {
      let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
      if (!script) {
        script = document.createElement("script");
        script.src = SCRIPT;
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener("load", dibujar);
      script.addEventListener("error", fallar);
    }
    return () => {
      quitado = true;
    };
  }, [locale]);

  if (!CLIENTE) return null;
  return (
    <div>
      <div ref={lugar} className="flex min-h-11 justify-center [color-scheme:light]" />
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
          {fallo}
        </p>
      ) : null}
    </div>
  );
}
