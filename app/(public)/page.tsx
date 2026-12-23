import type { Metadata } from "next";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { ClinicLanding } from "./components/landing/clinic-landing";
import type { Lang } from "./components/landing/content";
import { PlatformLanding } from "./components/landing/platform-landing";
import { resolveCurrencyByCountry } from "@/lib/country-currency";
import { getCurrencyLocale } from "@/lib/currency-format";
import { promocionVigente } from "@/lib/promociones";
import { buildTenantPublicUrl } from "@/lib/tenant-url";

async function getRequestOrigin() {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto") || "https";

  return host ? `${protocol}://${host}` : "https://medisoftcore.com";
}

function absoluteUrl(pathOrUrl: string, origin: string) {
  return new URL(pathOrUrl, origin).toString();
}

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const tenantSlug = requestHeaders.get("x-tenant-slug");

  if (!tenantSlug) return {};

  const tenant = await prisma.tenant.findUnique({
    where: { slug: tenantSlug },
    select: { nombre: true, slug: true, logoPath: true, activo: true },
  });

  if (!tenant?.activo) return {};

  const origin = await getRequestOrigin();
  const publicUrl = buildTenantPublicUrl(tenant.slug);
  const title = `${tenant.nombre} | MediSoftCore`;
  const description = `Agenda tu cita y conoce los servicios de ${tenant.nombre}.`;
  const logo = mediaUrl(tenant.logoPath);
  const imageUrl = logo ? absoluteUrl(logo, origin) : absoluteUrl("/opengraph-image", origin);

  return {
    title,
    description,
    alternates: { canonical: publicUrl },
    openGraph: {
      type: "website",
      locale: "es_DO",
      url: publicUrl,
      siteName: tenant.nombre,
      title,
      description,
      images: [
        {
          url: imageUrl,
          width: logo ? 800 : 1200,
          height: logo ? 800 : 630,
          alt: `Logo ${tenant.nombre}`,
        },
      ],
    },
    twitter: {
      card: logo ? "summary" : "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
  };
}

type LandingScheduleItem = {
  dia: string;
  cerrado: boolean;
  abre: string;
  cierra: string;
};

function parseLandingSchedule(value: string | null): LandingScheduleItem[] {
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map((item) => ({
        dia: typeof item.dia === "string" ? item.dia : "",
        cerrado: Boolean(item.cerrado),
        abre: typeof item.abre === "string" ? item.abre : "",
        cierra: typeof item.cierra === "string" ? item.cierra : "",
      }))
      .filter((item) => item.dia.length > 0);
  } catch {
    return [];
  }
}

function mediaUrl(path: string | null): string | null {
  return path ? `/api/media/${path}` : null;
}

function parsePackageBenefits(description: string | null): string[] {
  if (!description) return [];

  return description
    .split(/\n|•|;|\./g)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export default async function LandingPage(
  props: {
    searchParams?: Promise<{ lang?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const requestHeaders = await headers();
  const tenantSlug = requestHeaders.get("x-tenant-slug");
  const urlLang = searchParams?.lang?.toLowerCase();
  const acceptedLanguage = requestHeaders.get("accept-language") || "";
  const locale: Lang = urlLang === "en" || urlLang === "es"
    ? urlLang
    : acceptedLanguage.toLowerCase().startsWith("en")
      ? "en"
      : "es";

  let tenantLanding = null;
  if (tenantSlug) {
    try {
      tenantLanding = await prisma.tenant.findUnique({
        where: { slug: tenantSlug },
        select: {
          nombre: true,
          slug: true,
          logoPath: true,
          landingImagePath: true,
          mision: true,
          vision: true,
          horariosInfo: true,
          horariosJson: true,
          facebookUrl: true,
          twitterUrl: true,
          instagramUrl: true,
          whatsappUrl: true,
          contactoCorreo: true,
          telefono: true,
          activo: true,
          paisCodigo: true,
          monedaCodigo: true,
          servicios: {
            where: { activo: true, mostrarEnLanding: true },
            select: {
              id: true,
              nombre: true,
              descripcion: true,
              precioBase: true,
              duracionMin: true,
              mostrarPrecio: true,
            },
            orderBy: { nombre: "asc" },
          },
          promociones: {
            where: { ...promocionVigente(), mostrarEnLanding: true },
            select: {
              id: true,
              nombre: true,
              descripcion: true,
              precioReferencial: true,
              precioPromocional: true,
            },
            orderBy: { createAt: "desc" },
          },
        },
      });
    } catch {
      tenantLanding = null;
    }
  }

  if (tenantLanding?.activo) {
    const tenantCurrency = resolveCurrencyByCountry(tenantLanding.paisCodigo);
    const currency = tenantLanding.monedaCodigo || tenantCurrency.currency;
    const moneyFormatter = new Intl.NumberFormat(locale === "en" ? "en-US" : getCurrencyLocale(currency), {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    });

    return (
      <ClinicLanding
        lang={locale}
        clinic={{
          name: tenantLanding.nombre,
          logo: mediaUrl(tenantLanding.logoPath),
          photo: mediaUrl(tenantLanding.landingImagePath),
          mission: tenantLanding.mision,
          vision: tenantLanding.vision,
          hoursNote: tenantLanding.horariosInfo,
          schedule: parseLandingSchedule(tenantLanding.horariosJson),
          email: tenantLanding.contactoCorreo,
          phone: tenantLanding.telefono,
          facebook: tenantLanding.facebookUrl,
          twitter: tenantLanding.twitterUrl,
          instagram: tenantLanding.instagramUrl,
          whatsapp: tenantLanding.whatsappUrl,
          services: tenantLanding.servicios.map((servicio) => ({
            id: servicio.id,
            name: servicio.nombre,
            description: servicio.descripcion,
            minutes: servicio.duracionMin,
            price: servicio.mostrarPrecio ? moneyFormatter.format(Number(servicio.precioBase)) : null,
          })),
          promotions: tenantLanding.promociones.map((promo) => {
            const ahorro = Number(promo.precioReferencial) - Number(promo.precioPromocional);
            return {
              id: promo.id,
              name: promo.nombre,
              description: promo.descripcion,
              price: moneyFormatter.format(Number(promo.precioPromocional)),
              before: moneyFormatter.format(Number(promo.precioReferencial)),
              saving: ahorro > 0 ? moneyFormatter.format(ahorro) : null,
            };
          }),
        }}
      />
    );
  }

  const paquetesActivos = await prisma.paquete.findMany({
    where: { activo: true },
    select: {
      id: true,
      nombre: true,
      descripcion: true,
      precio: true,
      precioTrimestral: true,
      precioSemestral: true,
      precioAnual: true,
      maxUsuarios: true,
      trialActivo: true,
      trialDias: true,
    },
    orderBy: [{ precio: "asc" }, { nombre: "asc" }],
  });

  // Un período sin precio (o en 0) no se ofrece.
  const optionalPrice = (value: unknown) => (Number(value ?? 0) > 0 ? Number(value) : null);

  return (
    <PlatformLanding
      lang={locale}
      packages={paquetesActivos.map((paquete) => ({
        id: paquete.id,
        name: paquete.nombre,
        maxUsers: paquete.maxUsuarios,
        trialDays: paquete.trialActivo ? paquete.trialDias : 0,
        benefits: parsePackageBenefits(paquete.descripcion),
        prices: {
          mensual: Number(paquete.precio),
          trimestral: optionalPrice(paquete.precioTrimestral),
          semestral: optionalPrice(paquete.precioSemestral),
          anual: optionalPrice(paquete.precioAnual),
        },
      }))}
    />
  );
}
