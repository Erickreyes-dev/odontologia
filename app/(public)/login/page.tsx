import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { buildTenantLoginUrl } from "@/lib/tenant-url";
import { clinicaDelHost, idiomaDe } from "../components/acceso/clinica-del-host";
import { MarcoAcceso, tituloAcceso } from "../components/acceso/marco";
import { textosAcceso } from "../components/acceso/textos";
import Login from "../components/formLogin";

/** Página de acceso del sitio, sin clínica. Sirve para volver desde una dirección que no existe o entrar con Google. */
const accesoDelSitio = () => buildTenantLoginUrl("x").replace("//x.", "//");

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; tenantSlug?: string; redirect?: string; callbackUrl?: string }>;
}) {
  const sesion = await getSession();
  if (sesion) redirect(sesion.DebeCambiar ? "/reset-password" : "/dashboard");

  const { lang: pedido, tenantSlug, redirect: destino, callbackUrl } = await searchParams;
  const [lang, { slug, clinica }] = await Promise.all([idiomaDe(pedido), clinicaDelHost()]);
  const t = textosAcceso[lang].entrar;

  return (
    <MarcoAcceso lang={lang} clinica={clinica}>
      {slug && !clinica ? (
        <div className="space-y-4">
          <h1 className={tituloAcceso}>{t.noExiste}</h1>
          <p className="text-muted-foreground">{t.noExisteAyuda}</p>
          <a
            href={accesoDelSitio()}
            className="inline-flex h-11 items-center rounded-md bg-cyan-700 px-5 font-medium text-white hover:bg-cyan-800 dark:bg-cyan-400 dark:text-slate-950 dark:hover:bg-cyan-300"
          >
            {t.irAPrincipal}
          </a>
        </div>
      ) : (
        <Login
          lang={lang}
          slug={slug}
          slugSugerido={typeof tenantSlug === "string" ? tenantSlug.trim().toLowerCase().slice(0, 60) : ""}
          destino={destino ?? callbackUrl ?? "/dashboard"}
          dominio={new URL(accesoDelSitio()).hostname}
          accesoDelSitio={accesoDelSitio()}
        />
      )}
    </MarcoAcceso>
  );
}
