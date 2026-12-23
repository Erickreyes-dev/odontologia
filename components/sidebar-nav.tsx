"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  House,
  Package,
  PackageOpen,
  Settings,
  ShieldPlus,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/components/i18n/i18n-provider";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarSeparator, useSidebar } from "@/components/ui/sidebar";
import { findSection, sectionUrl, type NavSection, type NavSectionKey } from "@/lib/navigation";

const ICONS: Record<NavSectionKey, LucideIcon> = {
  inicio: House,
  agenda: CalendarDays,
  pacientes: Users,
  tratamientos: ClipboardList,
  cobros: Wallet,
  finanzas: ChartColumn,
  catalogo: Package,
  ajustes: Settings,
  dashboardAdmin: ShieldPlus,
  tenants: Building2,
  paquetes: PackageOpen,
};

const GRUPOS: NavSection["grupo"][] = ["diario", "gestion", "plataforma"];

export type NavPendientes = Partial<Record<NavSectionKey, { total: number; labelKey: string }>>;

export function SidebarNav({ sections, pendientes }: { sections: NavSection[]; pendientes: NavPendientes }) {
  const pathname = usePathname() ?? "";
  const { t } = useI18n();
  const { setOpenMobile } = useSidebar();
  const active = findSection(pathname, sections)?.key;
  const grupos = GRUPOS.map((grupo) => sections.filter((section) => section.grupo === grupo)).filter((items) => items.length);

  return (
    <nav aria-label={t("nav.mainMenu")} data-tour="main-menu">
      {grupos.map((items, index) => (
        <div key={items[0].grupo}>
          {index > 0 ? <SidebarSeparator className="my-3" /> : null}
          <SidebarMenu>
            {items.map((section) => {
              const Icon = ICONS[section.key];
              const pendiente = pendientes[section.key];
              const total = pendiente?.total ?? 0;
              const title = t(section.titleKey);

              return (
                <SidebarMenuItem key={section.key}>
                  <SidebarMenuButton
                    asChild
                    isActive={active === section.key}
                    tooltip={title}
                    className="h-10 gap-3 px-2.5 text-[15px] md:h-10 [&>svg]:size-[18px]"
                  >
                    <Link
                      href={sectionUrl(section)}
                      prefetch={false}
                      aria-current={active === section.key ? "page" : undefined}
                      onClick={() => setOpenMobile(false)}
                    >
                      <Icon aria-hidden />
                      <span className="truncate">{title}</span>
                      {pendiente && total > 0 ? (
                        <span className="ml-auto shrink-0 rounded-full bg-cyan-300 px-2 py-0.5 text-xs font-semibold leading-4 tabular-nums text-[#062a38] group-data-[collapsible=icon]:hidden">
                          <span aria-hidden>{total > 99 ? "99+" : total}</span>
                          <span className="sr-only">{t(pendiente.labelKey, { total })}</span>
                        </span>
                      ) : null}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </div>
      ))}
    </nav>
  );
}
