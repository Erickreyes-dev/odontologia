import { getSession } from "@/auth";
import { AppSidebar } from "@/components/app-sidebar";
import { AppHelpGuide } from "@/components/tour/app-help-guide";
import { InitialSetupGuard } from "@/components/initial-setup-guard";
import { SubscriptionAccessGuard } from "@/components/subscription-access-guard";
import { TenantCurrencyProvider } from "@/components/tenant-currency";
import { WhatsappWebProvider } from "@/components/whatsapp-web";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AlertTriangle, BadgeCheck, Timer } from "lucide-react";
import { redirect } from "next/navigation";
import { getQuickActionCatalogs } from "./quick-actions/actions";
import { QuickActionsPopover } from "@/components/quick-actions-popover";
import { prisma } from "@/lib/prisma";
import { resolveTenantCurrency } from "@/lib/country-currency";
import { resolveSubscriptionStatus } from "@/lib/subscription-status";
import { getServerTranslator } from "@/lib/i18n/settings";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";


type InitialSetupState = {
  puesto: boolean;
  empleado: boolean;
  profesion: boolean;
  medico: boolean;
  consultorio: boolean;
  paciente: boolean;
  servicio: boolean;
  cita: boolean;
  consulta: boolean;
  ordenCobro: boolean;
  pago: boolean;
};

function resolveInitialSetupState(counts: {
  puestos: number;
  empleados: number;
  profesiones: number;
  medicos: number;
  consultorios: number;
  pacientes: number;
  servicios: number;
  citas: number;
  consultas: number;
  ordenesCobro: number;
  pagos: number;
}): InitialSetupState {
  return {
    puesto: counts.puestos > 0,
    empleado: counts.empleados > 0,
    profesion: counts.profesiones > 0,
    medico: counts.medicos > 0,
    consultorio: counts.consultorios > 0,
    paciente: counts.pacientes > 0,
    servicio: counts.servicios > 0,
    cita: counts.citas > 0,
    consulta: counts.consultas > 0,
    ordenCobro: counts.ordenesCobro > 0,
    pago: counts.pagos > 0,
  };
}

function isInitialSetupCompleted(state: InitialSetupState): boolean {
  return Object.values(state).every(Boolean);
}

function calculateTrialDaysLeft(trialEndsAt?: Date | null): number {
  if (!trialEndsAt) return 0;
  const diffMs = trialEndsAt.getTime() - Date.now();
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export default async function Layout({ children }: { children: React.ReactNode }) {
  const sesion = await getSession();
  const { t } = await getServerTranslator();

  if (!sesion) {
    redirect("/");
  }


  const tenantPlan = sesion.TenantId
    ? await prisma.tenant.findUnique({
      where: { id: sesion.TenantId },
      select: {
        plan: true,
        estado: true,
        activo: true,
        trialEndsAt: true,
        fechaExpiracion: true,
        proximoPago: true,
        monedaCodigo: true,
        paisCodigo: true,
        paquete: { select: { nombre: true } },
        whatsappConnections: { where: { status: "connected" }, select: { id: true }, take: 1 },
      },
    })
    : null;

  let effectiveStatus = "expirado";
  if (tenantPlan) {
    effectiveStatus = resolveSubscriptionStatus({
      tenantActivo: tenantPlan.activo,
      trialEndsAt: tenantPlan.trialEndsAt,
      fechaExpiracion: tenantPlan.fechaExpiracion,
      proximoPago: tenantPlan.proximoPago,
    });

    if (tenantPlan.estado !== effectiveStatus) {
      await prisma.tenant.update({
        where: { id: sesion.TenantId },
        data: { estado: effectiveStatus },
      });
      tenantPlan.estado = effectiveStatus;
    }

  }

  const hasInactiveSubscription = Boolean(tenantPlan && effectiveStatus !== "vigente");

  let isInitialSetupComplete = true;

  if (sesion.TenantId) {
    const [
      puestosCount,
      empleadosCount,
      profesionesCount,
      medicosCount,
      consultoriosCount,
      pacientesCount,
      serviciosCount,
      citasCount,
      consultasCount,
      ordenesCobroCount,
      pagosCount,
    ] = await Promise.all([
      prisma.puesto.count({ where: { tenantId: sesion.TenantId } }),
      prisma.empleados.count({ where: { tenantId: sesion.TenantId } }),
      prisma.profesion.count({ where: { tenantId: sesion.TenantId } }),
      prisma.medico.count({ where: { tenantId: sesion.TenantId } }),
      prisma.consultorio.count({ where: { tenantId: sesion.TenantId } }),
      prisma.paciente.count({ where: { tenantId: sesion.TenantId } }),
      prisma.servicio.count({ where: { tenantId: sesion.TenantId } }),
      prisma.cita.count({ where: { tenantId: sesion.TenantId } }),
      prisma.consulta.count({ where: { tenantId: sesion.TenantId } }),
      prisma.ordenDeCobro.count({ where: { tenantId: sesion.TenantId } }),
      prisma.pago.count({ where: { tenantId: sesion.TenantId } }),
    ]);

    const initialSetup = resolveInitialSetupState({
      puestos: puestosCount,
      empleados: empleadosCount,
      profesiones: profesionesCount,
      medicos: medicosCount,
      consultorios: consultoriosCount,
      pacientes: pacientesCount,
      servicios: serviciosCount,
      citas: citasCount,
      consultas: consultasCount,
      ordenesCobro: ordenesCobroCount,
      pagos: pagosCount,
    });

    isInitialSetupComplete = isInitialSetupCompleted(initialSetup);
  }

  const quickData = await getQuickActionCatalogs();
  const packageName = tenantPlan?.paquete?.nombre ?? tenantPlan?.plan ?? t("layout.noPackage");
  const trialDaysLeft = calculateTrialDaysLeft(tenantPlan?.trialEndsAt);

  return (
    <SidebarProvider>
      <AppSidebar />
      <main className="w-full overflow-x-hidden p-2" data-tour="main-content">
        <div className="mb-2 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger data-tour="sidebar-trigger" />
            <LanguageSwitcher />
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {quickData ? <QuickActionsPopover data={quickData} /> : null}
            <div className="hidden rounded-xl border bg-card px-3 py-1.5 text-xs sm:flex sm:items-center sm:gap-2">
              <BadgeCheck className="h-3.5 w-3.5 text-cyan-500" />
              <span className="text-muted-foreground">{t("layout.currentPackage")}</span>
              <span className="font-semibold text-foreground">{packageName}</span>
            </div>
            {tenantPlan && effectiveStatus !== "vigente" ? (
              <div className="hidden rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700 sm:flex sm:items-center sm:gap-2 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span className="font-semibold">{t("layout.subscription")} {effectiveStatus}</span>
              </div>
            ) : null}
            {trialDaysLeft > 0 ? (
              <div className="hidden rounded-xl border bg-card px-3 py-1.5 text-xs sm:flex sm:items-center sm:gap-2">
                <Timer className="h-3.5 w-3.5 text-amber-500" />
                <span className="text-muted-foreground">{t("layout.trialTime")}</span>
                <span className="font-semibold text-foreground">{`${trialDaysLeft} ${t("layout.remainingDays")}`}</span>
              </div>
            ) : null}
            <AppHelpGuide />
          </div>
        </div>
        <InitialSetupGuard isSetupCompleted={isInitialSetupComplete}>
          <SubscriptionAccessGuard
            hasInactiveSubscription={hasInactiveSubscription}
            effectiveStatus={effectiveStatus}
            title={t("layout.subscriptionRequired")}
            messageTemplate={t("layout.subscriptionMessage", { status: "{status}" })}
            ctaLabel={t("layout.goBilling")}
          >
            <TenantCurrencyProvider currency={resolveTenantCurrency(tenantPlan)}>
              <WhatsappWebProvider apiConectada={Boolean(tenantPlan?.whatsappConnections.length)}>{children}</WhatsappWebProvider>
            </TenantCurrencyProvider>
          </SubscriptionAccessGuard>
        </InitialSetupGuard>
      </main>
    </SidebarProvider>
  );
}
