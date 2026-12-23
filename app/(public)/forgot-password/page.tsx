import Link from "next/link";
import { Button } from "@/components/ui/button";
import { clinicaDelHost, idiomaDe } from "../components/acceso/clinica-del-host";
import { MarcoAcceso, tituloAcceso } from "../components/acceso/marco";
import { textosAcceso } from "../components/acceso/textos";
import { isResetTokenValid } from "./actions";
import ResetPasswordForm from "./components/form";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; lang?: string }> }) {
  const { token, lang: pedido } = await searchParams;
  const [lang, { clinica }, valido] = await Promise.all([
    idiomaDe(pedido),
    clinicaDelHost(),
    typeof token === "string" ? isResetTokenValid(token) : false,
  ]);
  const t = textosAcceso[lang].nueva;

  return (
    <MarcoAcceso lang={lang} clinica={clinica}>
      <h1 className={tituloAcceso}>{valido ? t.titulo : t.vencido}</h1>
      <p className="mt-2 text-muted-foreground">{valido ? t.ayuda : t.vencidoAyuda}</p>
      {valido && token ? (
        <ResetPasswordForm token={token} lang={lang} />
      ) : (
        <Button asChild variant="brand" className="mt-7 h-11 text-[15px]">
          <Link href="/login">{t.pedirOtro}</Link>
        </Button>
      )}
    </MarcoAcceso>
  );
}
