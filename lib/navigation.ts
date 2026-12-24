/**
 * Mapa único del sistema. El menú lateral, las pestañas de cada módulo y la página de Ajustes salen de aquí.
 * Las etiquetas son claves de `lib/i18n/translations.ts`.
 */
/** Con `permiso` en null, la página es para todos los que usan el sistema. */
export type NavPage = { titleKey: string; url: string; permiso: string | null; descriptionKey?: string };

export type NavSectionKey =
  | "inicio"
  | "agenda"
  | "pacientes"
  | "tratamientos"
  | "cobros"
  | "finanzas"
  | "catalogo"
  | "ajustes"
  | "tutoriales"
  | "sitio";

export type NavSection = {
  key: NavSectionKey;
  titleKey: string;
  /** diario: lo de todos los días. gestion: administrar la clínica. plataforma: solo MediSoftCore. */
  grupo: "diario" | "gestion" | "plataforma";
  pages: NavPage[];
  /** Otras direcciones de la sección que no salen en el menú. */
  rutas?: string[];
  /** Página propia de la sección. Sin ella, se abre la primera página permitida. */
  url?: string;
};

export const AJUSTES_URL = "/ajustes";

export const AJUSTES_GRUPOS: { titleKey: string; pages: NavPage[] }[] = [
  {
    titleKey: "settings.clinic",
    pages: [
      { titleKey: "sidebar.myClinic", url: "/mi-clinica", permiso: "editar_tenant", descriptionKey: "settings.myClinic" },
      { titleKey: "sidebar.offices", url: "/consultorios", permiso: "ver_consultorios", descriptionKey: "settings.offices" },
      { titleKey: "sidebar.whatsapp", url: "/whatsapp", permiso: "editar_tenant", descriptionKey: "settings.whatsapp" },
      { titleKey: "sidebar.catalogs", url: "/mantenimiento/catalogos", permiso: "crear_pacientes", descriptionKey: "settings.catalogs" },
      { titleKey: "nav.examList", url: "/mantenimiento/examenes", permiso: "crear_pacientes", descriptionKey: "settings.examList" },
      { titleKey: "sidebar.billing", url: "/billing", permiso: "ver_pagos", descriptionKey: "settings.billing" },
    ],
  },
  {
    titleKey: "settings.team",
    pages: [
      { titleKey: "sidebar.doctors", url: "/medicos", permiso: "ver_medicos", descriptionKey: "settings.doctors" },
      { titleKey: "sidebar.employees", url: "/empleados", permiso: "ver_empleados", descriptionKey: "settings.employees" },
      { titleKey: "sidebar.positions", url: "/puestos", permiso: "ver_puestos", descriptionKey: "settings.positions" },
      { titleKey: "sidebar.professions", url: "/profesiones", permiso: "ver_profesiones", descriptionKey: "settings.professions" },
    ],
  },
  {
    titleKey: "settings.access",
    pages: [
      { titleKey: "sidebar.users", url: "/usuarios", permiso: "ver_usuarios", descriptionKey: "settings.users" },
      { titleKey: "sidebar.roles", url: "/roles", permiso: "ver_roles", descriptionKey: "settings.roles" },
      { titleKey: "sidebar.permissions", url: "/permisos", permiso: "ver_permisos", descriptionKey: "settings.permissions" },
    ],
  },
];

export const NAV_SECTIONS: NavSection[] = [
  {
    key: "inicio",
    titleKey: "nav.home",
    grupo: "diario",
    pages: [{ titleKey: "nav.home", url: "/dashboard", permiso: "ver_pagos" }],
  },
  {
    key: "agenda",
    titleKey: "nav.agenda",
    grupo: "diario",
    pages: [{ titleKey: "nav.agenda", url: "/citas", permiso: "ver_citas" }],
    rutas: ["/reservaciones-citas"],
  },
  {
    key: "pacientes",
    titleKey: "sidebar.patients",
    grupo: "diario",
    pages: [
      { titleKey: "sidebar.patients", url: "/pacientes", permiso: "ver_pacientes" },
      { titleKey: "nav.controls", url: "/controles", permiso: "ver_pacientes" },
      { titleKey: "nav.pendingExams", url: "/examenes", permiso: "ver_pacientes" },
      { titleKey: "nav.diagnoses", url: "/diagnosticos", permiso: "ver_pacientes" },
    ],
  },
  {
    key: "tratamientos",
    titleKey: "nav.treatments",
    grupo: "diario",
    pages: [
      { titleKey: "sidebar.treatmentPlans", url: "/planes-tratamiento", permiso: "ver_planes_tratamiento" },
      { titleKey: "sidebar.quotes", url: "/cotizaciones", permiso: "ver_cotizaciones" },
    ],
  },
  {
    key: "cobros",
    titleKey: "nav.collections",
    grupo: "diario",
    pages: [{ titleKey: "nav.collections", url: "/pagos", permiso: "ver_pagos" }],
    rutas: ["/ordenes-cobro"],
  },
  {
    key: "finanzas",
    titleKey: "nav.finance",
    grupo: "gestion",
    pages: [
      { titleKey: "nav.financeSummary", url: "/contabilidad/dashboard-financiero", permiso: "ver_contabilidad" },
      { titleKey: "nav.income", url: "/contabilidad/ingresos", permiso: "ver_contabilidad" },
      { titleKey: "nav.expenses", url: "/contabilidad/egresos", permiso: "ver_contabilidad" },
      { titleKey: "nav.fees", url: "/contabilidad/honorarios", permiso: "ver_contabilidad" },
      { titleKey: "nav.incomeStatement", url: "/contabilidad/estado-resultados", permiso: "ver_contabilidad" },
      { titleKey: "nav.equipment", url: "/contabilidad/equipos-instrumentos", permiso: "ver_contabilidad" },
      { titleKey: "sidebar.catalogs", url: "/contabilidad/catalogos", permiso: "ver_contabilidad" },
      { titleKey: "sidebar.reporting", url: "/reporteria", permiso: "ver_reporteria" },
    ],
  },
  {
    key: "catalogo",
    titleKey: "nav.catalog",
    grupo: "gestion",
    pages: [
      { titleKey: "sidebar.services", url: "/servicios", permiso: "ver_servicios" },
      { titleKey: "sidebar.promotions", url: "/promociones", permiso: "ver_promociones" },
      { titleKey: "sidebar.inventory", url: "/inventario", permiso: "ver_inventario" },
      { titleKey: "sidebar.insurance", url: "/seguros", permiso: "ver_seguros" },
    ],
  },
  {
    key: "ajustes",
    titleKey: "nav.settings",
    grupo: "gestion",
    url: AJUSTES_URL,
    pages: AJUSTES_GRUPOS.flatMap((grupo) => grupo.pages),
  },
  {
    key: "tutoriales",
    titleKey: "nav.tutorials",
    grupo: "gestion",
    pages: [{ titleKey: "nav.tutorials", url: "/tutoriales", permiso: null }],
  },
  {
    key: "sitio",
    titleKey: "nav.site",
    grupo: "plataforma",
    pages: [
      { titleKey: "nav.siteSummary", url: "/dashboard-admin", permiso: "ver_dashboard_admin" },
      { titleKey: "nav.clinics", url: "/tenants", permiso: "ver_tenants" },
      { titleKey: "sidebar.packages", url: "/paquetes", permiso: "ver_paquetes" },
      { titleKey: "nav.siteTransfers", url: "/dashboard-admin/transferencias", permiso: "gestionar_tenants" },
      { titleKey: "nav.tutorials", url: "/dashboard-admin/tutoriales", permiso: "gestionar_tenants" },
      { titleKey: "nav.siteAccess", url: "/dashboard-admin/accesos", permiso: "gestionar_tenants" },
    ],
  },
];

export const puedeAbrir = (page: Pick<NavPage, "permiso">, permisos: string[]) => page.permiso === null || permisos.includes(page.permiso);

/** Secciones y páginas que esta persona puede abrir. */
export function getAllowedSections(permisos: string[]): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    pages: section.pages.filter((page) => puedeAbrir(page, permisos)),
  })).filter((section) => section.pages.length > 0);
}

export const sectionUrl = (section: NavSection) => section.url ?? section.pages[0].url;

const isWithin = (pathname: string, url: string) => pathname === url || pathname.startsWith(`${url}/`);

/** Sección a la que pertenece una ruta, también en páginas internas como /citas/123/consulta. */
export function findSection(pathname: string, sections: NavSection[]): NavSection | undefined {
  // El índice de contabilidad ya no está en el menú, pero su dirección sigue funcionando.
  if (pathname === "/contabilidad") return sections.find((section) => section.key === "finanzas");
  return sections.find(
    (section) =>
      (section.url && isWithin(pathname, section.url)) ||
      section.pages.some((page) => isWithin(pathname, page.url)) ||
      section.rutas?.some((ruta) => isWithin(pathname, ruta)),
  );
}
