import Link from "next/link";
import {
  BadgeCheck,
  Building2,
  ChevronRight,
  CreditCard,
  FlaskConical,
  GraduationCap,
  Hospital,
  IdCard,
  KeyRound,
  ListChecks,
  MessageCircle,
  ShieldCheck,
  Stethoscope,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { getSessionPermisos } from "@/auth";
import NoAcceso from "@/components/noAccess";
import { getServerTranslator } from "@/lib/i18n/settings";
import { AJUSTES_GRUPOS, puedeAbrir } from "@/lib/navigation";

const ICONS: Record<string, LucideIcon> = {
  "/mi-clinica": Building2,
  "/consultorios": Hospital,
  "/whatsapp": MessageCircle,
  "/mantenimiento/catalogos": ListChecks,
  "/mantenimiento/examenes": FlaskConical,
  "/billing": CreditCard,
  "/medicos": Stethoscope,
  "/empleados": Users,
  "/puestos": IdCard,
  "/profesiones": GraduationCap,
  "/usuarios": UserRound,
  "/roles": ShieldCheck,
  "/permisos": KeyRound,
};

export default async function AjustesPage() {
  const [permisos, { t }] = await Promise.all([getSessionPermisos(), getServerTranslator()]);
  const grupos = AJUSTES_GRUPOS.map((grupo) => ({
    ...grupo,
    pages: grupo.pages.filter((page) => puedeAbrir(page, permisos ?? [])),
  })).filter((grupo) => grupo.pages.length > 0);

  if (grupos.length === 0) return <NoAcceso />;

  return (
    <div className="mx-auto max-w-5xl px-2 py-6 sm:px-4">
      <h1 className="font-[family-name:var(--font-landing)] text-3xl font-semibold tracking-tight">{t("settings.title")}</h1>
      <p className="mt-1 text-muted-foreground">{t("settings.description")}</p>

      <div className="mt-8 grid gap-x-10 gap-y-8 lg:grid-cols-3">
        {grupos.map((grupo) => (
          <section key={grupo.titleKey} aria-labelledby={grupo.titleKey}>
            <h2 id={grupo.titleKey} className="border-b pb-2 font-semibold">
              {t(grupo.titleKey)}
            </h2>
            <ul className="divide-y">
              {grupo.pages.map((page) => {
                const Icon = ICONS[page.url] ?? BadgeCheck;
                return (
                  <li key={page.url}>
                    <Link
                      href={page.url}
                      prefetch={false}
                      className="group -mx-2 flex items-center gap-3 rounded-md px-2 py-3 hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600"
                    >
                      <Icon className="size-5 shrink-0 text-cyan-700 dark:text-cyan-300" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{t(page.titleKey)}</span>
                        {page.descriptionKey ? <span className="block text-sm text-muted-foreground">{t(page.descriptionKey)}</span> : null}
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
