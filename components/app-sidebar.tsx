import Image from "next/image";
import type { UsuarioSesion } from "@/lib/session";
import { NavUser } from "@/components/nav-user";
import { SidebarNav, type NavPendientes } from "@/components/sidebar-nav";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarRail } from "@/components/ui/sidebar";
import { contarPorCobrar } from "@/lib/cobros";
import { solicitudSinResponder } from "@/lib/solicitudes";
import { getServerTranslator } from "@/lib/i18n/settings";
import type { NavSection } from "@/lib/navigation";
import { prisma } from "@/lib/prisma";
import { getTenantLogoBase64 } from "@/lib/tenant-branding";
import { contarControlesPorLlamar } from "@/lib/controles-datos";
import { getZonaClinica } from "@/lib/zona-clinica";

/** Lo que espera respuesta en cada módulo. Solo se consulta lo que esta persona puede abrir. */
async function getPendientes(tenantId: string | null | undefined, sections: NavSection[]): Promise<NavPendientes> {
  if (!tenantId) return {};
  const puede = (key: NavSection["key"]) => sections.some((section) => section.key === key);

  try {
    const [solicitudes, ordenes, controles] = await Promise.all([
      puede("agenda") ? prisma.solicitudCitaPublica.count({ where: { tenantId, ...solicitudSinResponder() } }) : 0,
      puede("cobros") ? contarPorCobrar(tenantId) : 0,
      puede("pacientes") ? contarControlesPorLlamar(tenantId, await getZonaClinica()) : 0,
    ]);
    return {
      agenda: { total: solicitudes, labelKey: "nav.pendingRequests" },
      cobros: { total: ordenes, labelKey: "nav.pendingOrders" },
      pacientes: { total: controles, labelKey: "nav.pendingControls" },
    };
  } catch (error) {
    // Un contador que falla no debe dejar a nadie sin menú.
    console.error("Error al contar pendientes del menú:", error);
    return {};
  }
}

export async function AppSidebar({
  usuario,
  sections,
  packageName,
}: {
  usuario: UsuarioSesion;
  sections: NavSection[];
  packageName: string;
}) {
  const [{ t }, logo, pendientes] = await Promise.all([
    getServerTranslator(),
    getTenantLogoBase64(),
    getPendientes(usuario.TenantId, sections),
  ]);
  const nombre = usuario.TenantNombre || usuario.TenantSlug || t("sidebar.workspaceDefault");

  return (
    <Sidebar collapsible="icon" data-tour="sidebar">
      <SidebarHeader className="px-3 pb-2 pt-4 group-data-[collapsible=icon]:px-2" data-tour="workspace-label">
        <div className="flex min-h-8 items-center gap-2.5 px-1.5 group-data-[collapsible=icon]:px-0">
          {logo ? (
            <Image src={logo} alt="" width={32} height={32} className="size-8 shrink-0 rounded-md bg-white object-cover" />
          ) : (
            <span
              aria-hidden
              className="hidden size-8 shrink-0 items-center justify-center rounded-md bg-cyan-300 text-sm font-semibold text-[#062a38] group-data-[collapsible=icon]:flex"
            >
              {nombre.charAt(0).toUpperCase()}
            </span>
          )}
          <span
            data-no-auto-translate="true"
            className="line-clamp-2 font-[family-name:var(--font-landing,var(--font-geist-sans))] text-base font-semibold leading-tight text-white group-data-[collapsible=icon]:hidden"
          >
            {nombre}
          </span>
        </div>
      </SidebarHeader>
      <SidebarContent className="px-2 pt-2">
        <SidebarNav sections={sections} pendientes={pendientes} />
      </SidebarContent>
      <SidebarFooter>
        <NavUser
          usuario={{ User: usuario.User, Rol: usuario.Rol }}
          packageName={packageName}
          canSeeBilling={usuario.Permiso?.includes("ver_pagos") ?? false}
        />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
