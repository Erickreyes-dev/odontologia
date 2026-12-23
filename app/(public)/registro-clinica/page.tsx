import type { Metadata } from "next";
import { diasDePrueba } from "@/lib/alta-clinica";
import { preciosDePaquete } from "@/lib/precio-paquete";
import { prisma } from "@/lib/prisma";
import { buildTenantPublicUrl } from "@/lib/tenant-url";
import { idiomaDe } from "../components/acceso/clinica-del-host";
import { validateEmailRegistrationToken } from "../email-onboarding/actions";
import { RegistroClinicaWizard } from "./registro-clinica-wizard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Registra tu clínica | MediSoftCore",
  description: "Crea la cuenta de tu clínica en tres pasos.",
  alternates: { canonical: "/registro-clinica" },
};

type Busqueda = { lang?: string; plan?: string; emailToken?: string; paypal?: string; token?: string };

export default async function RegistroClinicaPage({ searchParams }: { searchParams: Promise<Busqueda> }) {
  const { lang: pedido, plan, emailToken, paypal, token } = await searchParams;
  const [lang, paquetes, enlace] = await Promise.all([
    idiomaDe(pedido),
    prisma.paquete.findMany({ where: { activo: true }, orderBy: [{ maxUsuarios: "asc" }, { createAt: "asc" }] }),
    typeof emailToken === "string" ? validateEmailRegistrationToken(emailToken) : null,
  ]);
  const fecha = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-HN", { day: "numeric", month: "long", timeZone: "America/Tegucigalpa" });

  return (
    <RegistroClinicaWizard
      lang={lang}
      dominio={new URL(buildTenantPublicUrl("x")).host.slice(2)}
      planPedido={typeof plan === "string" ? plan : null}
      planes={paquetes.map((paquete) => {
        const dias = diasDePrueba(paquete);
        return {
          id: paquete.id,
          nombre: paquete.nombre,
          descripcion: paquete.descripcion,
          maxUsuarios: paquete.maxUsuarios,
          diasDePrueba: dias,
          primerCobro: dias ? fecha.format(new Date(Date.now() + dias * 24 * 60 * 60 * 1000)) : null,
          precios: preciosDePaquete(paquete),
        };
      })}
      enlace={
        enlace?.valid
          ? { token: emailToken!, correo: enlace.email, nombre: enlace.contactName, datos: enlace.datos }
          : null
      }
      errorDelEnlace={enlace && !enlace.valid ? enlace.error : null}
      pago={paypal === "success" && typeof token === "string" ? { orden: token } : paypal === "cancelled" ? "cancelado" : null}
    />
  );
}
