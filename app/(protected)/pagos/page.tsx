import { getSession } from "@/auth";
import NoAcceso from "@/components/noAccess";
import { diaEnZona } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import { getZonaClinica } from "@/lib/zona-clinica";
import { getCobradoHoy, getFinanciamientosFilas, getOrdenesAnuladas, getPagosRecibidos, getPorCobrar } from "./cobros-datos";
import { PESTANAS } from "./cobros-tipos";
import { CobrosClient } from "./components/CobrosClient";

type Params = Partial<Record<"ver" | "pacienteId" | "buscar" | "pagina" | "orden" | "financiamiento", string | string[]>>;

export default async function CobrosPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [params, session] = await Promise.all([searchParams, getSession()]);
  const permisos = session?.Permiso ?? [];

  if (!session?.TenantId || !permisos.includes("ver_pagos")) {
    return <NoAcceso />;
  }

  const texto = (clave: keyof Params) => (typeof params[clave] === "string" ? params[clave] : "");
  const pestana = PESTANAS.find((opcion) => opcion === texto("ver")) ?? "por-cobrar";
  const buscar = texto("buscar").trim().slice(0, 100);
  const zona = await getZonaClinica();
  const hoy = diaEnZona(new Date(), zona);

  const paciente = texto("pacienteId")
    ? await prisma.paciente.findFirst({
        where: await tenantWhere<Prisma.PacienteWhereInput>({ id: texto("pacienteId") }),
        select: { id: true, nombre: true, apellido: true },
      })
    : null;

  const [porCobrar, cobradoHoy, anuladas, pagos, clinica] = await Promise.all([
    getPorCobrar(zona),
    getCobradoHoy(hoy, zona),
    pestana === "por-cobrar" ? getOrdenesAnuladas(zona) : [],
    pestana === "pagos" ? getPagosRecibidos({ buscar, pacienteId: paciente?.id ?? "", pagina: Math.max(1, Math.trunc(Number(texto("pagina"))) || 1) }, zona) : null,
    prisma.tenant.findUnique({ where: { id: session.TenantId }, select: { contactoCorreo: true, telefono: true } }),
  ]);
  const financiamientos = await getFinanciamientosFilas(porCobrar, zona);

  const pedida = texto("orden")
    ? `orden:${texto("orden")}`
    : texto("financiamiento")
      ? (financiamientos.find((fila) => fila.id === texto("financiamiento"))?.claveCobro ?? null)
      : null;
  const delPaciente = paciente && pestana === "por-cobrar" ? porCobrar.filter((fila) => fila.pacienteId === paciente.id) : [];
  // Si el paciente debe una sola cosa, se abre directamente.
  const cobrarAlEntrar = pedida ?? (delPaciente.length === 1 ? delPaciente[0].clave : null);

  return (
    <div className="-mx-2 -mb-2 min-h-[calc(100svh-3.75rem)] bg-slate-100/70 p-4 dark:bg-transparent">
      <div className="mx-auto max-w-[90rem]">
        <CobrosClient
          // Con otra orden, financiamiento o paciente en la dirección, la pantalla empieza de cero.
          key={[texto("orden"), texto("financiamiento"), paciente?.id].join("|")}
          pestana={pestana}
          hoy={hoy}
          buscar={buscar}
          porCobrar={porCobrar}
          cobradoHoy={cobradoHoy}
          financiamientos={financiamientos}
          anuladas={anuladas}
          pagos={pagos}
          paciente={paciente ? { id: paciente.id, nombre: `${paciente.nombre} ${paciente.apellido}` } : null}
          cobrarAlEntrar={cobrarAlEntrar}
          permisos={{
            cobrar: permisos.includes("crear_pagos"),
            editar: permisos.includes("editar_pago"),
            financiar: permisos.includes("crear_financiamiento"),
          }}
          clinica={{ nombre: session.TenantNombre ?? "Clínica", correo: clinica?.contactoCorreo ?? null, telefono: clinica?.telefono ?? null }}
        />
      </div>
    </div>
  );
}
