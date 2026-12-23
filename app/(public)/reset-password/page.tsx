import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { clinicaDelHost, idiomaDe } from "../components/acceso/clinica-del-host";
import { MarcoAcceso, tituloAcceso } from "../components/acceso/marco";
import { textosAcceso } from "../components/acceso/textos";
import ResetPassword from "./components/form";

/** Cambio obligatorio de la contraseña temporal que dio la clínica. */
export default async function Page() {
  const sesion = await getSession();
  if (!sesion?.DebeCambiar) redirect(sesion ? "/profile" : "/login");

  const [lang, { clinica }] = await Promise.all([idiomaDe(undefined), clinicaDelHost()]);
  const t = textosAcceso[lang].nueva;

  return (
    <MarcoAcceso lang={lang} clinica={clinica}>
      <h1 className={tituloAcceso}>{t.titulo}</h1>
      <p className="mt-2 text-muted-foreground">{t.primera}</p>
      <ResetPassword lang={lang} />
    </MarcoAcceso>
  );
}
