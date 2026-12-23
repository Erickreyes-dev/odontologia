"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import { getSession, login } from "@/auth";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/lib/i18n/translations";
import { schemaSignIn, type TSchemaSignIn } from "@/lib/shemas";
import { loginGoogleExistingTenant } from "../google-onboarding/actions";
import { BotonGoogle, hayGoogle } from "./acceso/boton-google";
import { Campo, CampoClave, Separador } from "./acceso/campo";
import { errorEnIdioma, textosAcceso } from "./acceso/textos";
import ForgotPasswordForm from "./forworgot";

const titulo = "text-balance font-[family-name:var(--font-landing)] text-3xl font-semibold leading-tight tracking-tight";

/** Solo rutas de este sitio: un enlace ajeno en la dirección no debe llevar a otra página después de entrar. */
function rutaInterna(destino: string): string {
  if (destino.startsWith("/") && !destino.startsWith("//") && !destino.startsWith("/\\")) return destino;
  try {
    const url = new URL(destino);
    if (url.origin === window.location.origin) return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    // No es una dirección válida.
  }
  return "/dashboard";
}

type Props = {
  lang: Locale;
  /** Clínica de la dirección visitada; sin ella se entra con el correo o escribiendo la clínica. */
  slug: string | null;
  slugSugerido: string;
  destino: string;
  dominio: string;
  accesoDelSitio: string;
};

export default function Login({ lang, slug, slugSugerido, destino, dominio, accesoDelSitio }: Props) {
  const t = textosAcceso[lang];
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [recuperando, setRecuperando] = useState(false);
  const [errorGoogle, setErrorGoogle] = useState<string | null>(null);

  const form = useForm<TSchemaSignIn>({
    resolver: zodResolver(schemaSignIn),
    defaultValues: { tenantSlug: slug ?? slugSugerido, usuario: "", contrasena: "" },
  });
  const { errors } = form.formState;
  const error = (mensaje?: string) => (mensaje ? errorEnIdioma(mensaje, lang) : undefined);

  const entrar = form.handleSubmit((valores) =>
    startTransition(async () => {
      try {
        const respuesta = await login(valores, rutaInterna(destino));
        if (respuesta.error) {
          const deClinica = !slug && respuesta.error.includes("dirección de");
          form.setError(deClinica ? "tenantSlug" : "contrasena", { message: respuesta.error }, { shouldFocus: true });
          return;
        }
        const sesion = await getSession();
        router.replace(sesion?.DebeCambiar ? "/reset-password" : rutaInterna(respuesta.redirect ?? destino));
      } catch {
        form.setError("contrasena", { message: t.registro.sinConexion });
      }
    }),
  );

  const conGoogle = (credencial: string) =>
    startTransition(async () => {
      setErrorGoogle(null);
      try {
        const resultado = await loginGoogleExistingTenant(credencial, slugSugerido);
        if (!resultado.success) return setErrorGoogle(resultado.error);
        if (resultado.exists) return router.replace(rutaInterna(destino));
        // Cuenta nueva: sigue en el registro con la cuenta ya elegida.
        window.sessionStorage.setItem("registro_google", credencial);
        router.push(lang === "en" ? "/registro-clinica?lang=en" : "/registro-clinica");
      } catch {
        setErrorGoogle(t.registro.sinConexion);
      }
    });

  if (recuperando) {
    return <ForgotPasswordForm lang={lang} conUsuario={Boolean(slug)} onVolver={() => setRecuperando(false)} />;
  }

  return (
    <>
      <h1 className={titulo}>{t.entrar.titulo}</h1>
      <p className="mt-2 text-muted-foreground">{slug ? t.entrar.enClinica : t.entrar.enSitio}</p>

      <form onSubmit={entrar} noValidate className="mt-7 space-y-5">
        <Campo
          {...form.register("usuario")}
          etiqueta={t.entrar.correoOUsuario}
          error={error(errors.usuario?.message)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          disabled={pendiente}
        />
        <CampoClave
          {...form.register("contrasena")}
          etiqueta={t.entrar.contrasena}
          error={error(errors.contrasena?.message)}
          autoComplete="current-password"
          disabled={pendiente}
          textos={t.entrar}
        />
        {slug ? null : (
          <Campo
            {...form.register("tenantSlug")}
            etiqueta={t.entrar.clinica}
            ayuda={t.entrar.clinicaAyuda}
            error={error(errors.tenantSlug?.message)}
            sufijo={`.${dominio}`}
            autoComplete="organization"
            autoCapitalize="none"
            spellCheck={false}
            disabled={pendiente}
          />
        )}
        <Button type="submit" variant="brand" disabled={pendiente} className="h-11 w-full text-[15px]">
          {pendiente ? t.entrar.entrando : t.entrar.boton}
        </Button>
        <button
          type="button"
          onClick={() => setRecuperando(true)}
          className="mx-auto block rounded px-2 py-1 text-sm font-medium text-cyan-800 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 dark:text-cyan-300"
        >
          {t.entrar.olvide}
        </button>
      </form>

      {hayGoogle ? (
        <div className="mt-6 space-y-5">
          <Separador>{t.entrar.o}</Separador>
          {slug ? (
            // Google solo acepta la dirección principal del sitio, así que ese paso se hace allá.
            <Button asChild variant="outline" className="h-11 w-full text-[15px]">
              <a href={`${accesoDelSitio}?tenantSlug=${encodeURIComponent(slug)}`}>{t.google.entrar}</a>
            </Button>
          ) : (
            <BotonGoogle onCredencial={conGoogle} fallo={t.google.fallo} />
          )}
          {errorGoogle ? (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {error(errorGoogle)}
            </p>
          ) : null}
        </div>
      ) : null}

      {slug ? null : (
        <p className="mt-8 border-t pt-5 text-sm text-muted-foreground">
          {t.entrar.sinCuenta}{" "}
          <Link
            href={lang === "en" ? "/registro-clinica?lang=en" : "/registro-clinica"}
            className="font-medium text-cyan-800 underline-offset-4 hover:underline dark:text-cyan-300"
          >
            {t.entrar.crear}
          </Link>
        </p>
      )}
    </>
  );
}
