"use client";

import { ArrowLeft } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/lib/i18n/translations";
import { forgotPasswordAction } from "../actions";
import { Campo } from "./acceso/campo";
import { textosAcceso } from "./acceso/textos";

const titulo = "text-balance font-[family-name:var(--font-landing)] text-3xl font-semibold leading-tight tracking-tight";

/** Pide el enlace para crear una contraseña nueva. En la dirección de una clínica también acepta el usuario. */
export default function ForgotPasswordForm({ lang, conUsuario, onVolver }: { lang: Locale; conUsuario: boolean; onVolver: () => void }) {
  const t = textosAcceso[lang];
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState<string>();
  const [pendiente, startTransition] = useTransition();

  const enviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setError(undefined);
    startTransition(async () => {
      try {
        if (await forgotPasswordAction(datos)) setEnviado(true);
        else setError(t.recuperar.fallo);
      } catch {
        setError(t.recuperar.fallo);
      }
    });
  };

  return (
    <div>
      <button
        type="button"
        onClick={onVolver}
        className="-ml-1 mb-6 flex items-center gap-1.5 rounded px-1 py-1 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600"
      >
        <ArrowLeft className="size-4" aria-hidden /> {t.recuperar.volver}
      </button>
      {enviado ? (
        <div role="status">
          <h1 className={titulo}>{t.recuperar.listo}</h1>
          <p className="mt-2 text-muted-foreground">{t.recuperar.listoAyuda}</p>
        </div>
      ) : (
        <>
          <h1 className={titulo}>{t.recuperar.titulo}</h1>
          <p className="mt-2 text-muted-foreground">{t.recuperar.ayuda}</p>
          <form onSubmit={enviar} className="mt-7 space-y-5">
            <Campo
              name="username"
              type={conUsuario ? "text" : "email"}
              etiqueta={conUsuario ? t.entrar.correoOUsuario : t.recuperar.correo}
              error={error}
              autoComplete={conUsuario ? "username" : "email"}
              autoCapitalize="none"
              autoFocus
              required
              minLength={3}
              disabled={pendiente}
            />
            <Button type="submit" variant="brand" disabled={pendiente} className="h-11 w-full text-[15px]">
              {pendiente ? t.recuperar.enviando : t.recuperar.boton}
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
