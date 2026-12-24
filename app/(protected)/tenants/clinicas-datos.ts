import "server-only";

import { diaEnZona, diasEntre } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { esPermisoDelSitio, PERMISOS_DEL_SITIO, ROL_DEL_SITIO, esClinicaDelSitio } from "@/lib/plataforma";
import { requirePermission } from "@/lib/authz";
import { preciosDePaquete } from "@/lib/precio-paquete";
import { prisma } from "@/lib/prisma";
import { getZonaClinica } from "@/lib/zona-clinica";
import { ESTADOS, periodoDe, type ClinicaBase, type ClinicaFila, type EstadoClinica, type PaqueteOpcion } from "./clinicas-tipos";

const POR_PAGINA = 25;
const DIAS_DE_AVISO = 7;

const camposBase = {
  id: true,
  nombre: true,
  slug: true,
  contactoCorreo: true,
  plan: true,
  periodoPlan: true,
  estado: true,
  activo: true,
  trialEndsAt: true,
  fechaExpiracion: true,
  proximoPago: true,
  createAt: true,
} satisfies Prisma.TenantSelect;

type RegistroBase = Prisma.TenantGetPayload<{ select: typeof camposBase }>;

function describir(clinica: RegistroBase, hoy: string, zona: string, idDelSitio: string): ClinicaBase {
  const pagado = clinica.fechaExpiracion ?? clinica.proximoPago;
  const prueba = clinica.trialEndsAt;
  // Mismo criterio que decide el acceso: vale la prueba o el período pagado, lo que dure más.
  const fecha = prueba && pagado ? (prueba > pagado ? prueba : pagado) : (prueba ?? pagado);
  const vence = fecha ? diaEnZona(fecha, zona) : null;
  const dias = vence ? diasEntre(hoy, vence) : null;
  const ahora = Date.now();
  const vigente = Boolean(fecha && fecha.getTime() > ahora);
  // Al darse de alta, la prueba y el vencimiento son la misma fecha; un pago deja el vencimiento más adelante.
  const enPrueba = Boolean(prueba && prueba.getTime() > ahora && (!pagado || pagado.getTime() <= prueba.getTime() + 60_000));

  const estado: EstadoClinica = !clinica.activo
    ? clinica.estado === "pendiente_pago" ? "sin-pagar" : "desactivada"
    : !vigente
      ? "vencida"
      : enPrueba
        ? "prueba"
        : dias !== null && dias <= DIAS_DE_AVISO
          ? "por-vencer"
          : "al-dia";

  return {
    id: clinica.id,
    nombre: clinica.nombre,
    slug: clinica.slug,
    correo: clinica.contactoCorreo,
    plan: clinica.plan,
    periodo: clinica.periodoPlan,
    estado,
    vence,
    dias,
    desde: diaEnZona(clinica.createAt, zona),
    esDelSitio: clinica.id === idDelSitio,
  };
}

const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

async function todasLasClinicas(idDelSitio: string) {
  const zona = await getZonaClinica();
  const hoy = diaEnZona(new Date(), zona);
  const registros = await prisma.tenant.findMany({ select: camposBase, orderBy: { createAt: "desc" } });
  return { zona, hoy, clinicas: registros.map((clinica) => describir(clinica, hoy, zona, idDelSitio)) };
}

/** Uso de cada clínica: usuarios, pacientes y el último cambio que alguien guardó. */
async function agregarUso(clinicas: ClinicaBase[], zona: string): Promise<ClinicaFila[]> {
  const ids = clinicas.map((clinica) => clinica.id);
  if (!ids.length) return [];

  const [conteos, usuarios, actividad] = await Promise.all([
    prisma.tenant.findMany({ where: { id: { in: ids } }, select: { id: true, maxUsuarios: true, _count: { select: { pacientes: true } } } }),
    prisma.usuarios.groupBy({ by: ["tenantId"], where: { tenantId: { in: ids }, activo: true }, _count: { _all: true } }),
    prisma.auditLog.groupBy({ by: ["tenantId"], where: { tenantId: { in: ids } }, _max: { createAt: true } }),
  ]);

  return clinicas.map((clinica) => {
    const conteo = conteos.find((fila) => fila.id === clinica.id);
    const ultima = actividad.find((fila) => fila.tenantId === clinica.id)?._max.createAt;
    return {
      ...clinica,
      usuarios: usuarios.find((fila) => fila.tenantId === clinica.id)?._count._all ?? 0,
      maxUsuarios: conteo?.maxUsuarios ?? 0,
      pacientes: conteo?._count.pacientes ?? 0,
      ultimaActividad: ultima ? diaEnZona(ultima, zona) : null,
    };
  });
}

export async function getClinicas({ buscar, estado, pagina }: { buscar: string; estado: EstadoClinica | "todas"; pagina: number }) {
  const session = await requirePermission("ver_tenants");
  const { clinicas, zona, hoy } = await todasLasClinicas(session.TenantId);

  const texto = normalizar(buscar);
  const encontradas = texto
    ? clinicas.filter((clinica) => [clinica.nombre, clinica.slug, clinica.correo ?? ""].some((campo) => normalizar(campo).includes(texto)))
    : clinicas;

  const totales: Record<string, number> = { todas: encontradas.length };
  for (const clave of Object.keys(ESTADOS)) totales[clave] = encontradas.filter((clinica) => clinica.estado === clave).length;

  const elegidas = estado === "todas" ? encontradas : encontradas.filter((clinica) => clinica.estado === estado);
  // Lo que vence antes va primero, salvo en la lista completa, que muestra las más nuevas.
  if (estado !== "todas") elegidas.sort((a, b) => (a.vence ?? "9999").localeCompare(b.vence ?? "9999"));

  const paginas = Math.max(1, Math.ceil(elegidas.length / POR_PAGINA));
  const actual = Math.min(Math.max(1, pagina), paginas);
  const filas = await agregarUso(elegidas.slice((actual - 1) * POR_PAGINA, actual * POR_PAGINA), zona);
  return { filas, totales, total: elegidas.length, pagina: actual, paginas, hoy };
}

export async function getPaquetesParaElegir(): Promise<PaqueteOpcion[]> {
  await requirePermission("ver_tenants", "gestionar_tenants");
  const paquetes = await prisma.paquete.findMany({ orderBy: { precio: "asc" } });
  return paquetes.map((paquete) => ({
    id: paquete.id,
    nombre: paquete.nombre,
    maxUsuarios: paquete.maxUsuarios,
    activo: paquete.activo,
    precios: preciosDePaquete(paquete),
    trialDias: paquete.trialActivo ? paquete.trialDias : 0,
  }));
}

export async function getClinica(id: string) {
  const session = await requirePermission("ver_tenants");
  const zona = await getZonaClinica();
  const hoy = diaEnZona(new Date(), zona);

  const registro = await prisma.tenant.findUnique({
    where: { id },
    select: {
      ...camposBase,
      contactoNombre: true,
      telefono: true,
      odontologia: true,
      paqueteId: true,
      _count: { select: { pacientes: true, citas: true, pagos: true } },
      usuarios: { select: { id: true, usuario: true, correo: true, activo: true, rol: { select: { nombre: true } } }, orderBy: [{ activo: "desc" }, { usuario: "asc" }], take: 100 },
      tenantInvoices: {
        select: { id: true, estado: true, monto: true, total: true, moneda: true, periodoPlan: true, fechaPago: true, fechaFacturacion: true, paquete: { select: { nombre: true } } },
        orderBy: { fechaFacturacion: "desc" },
        take: 12,
      },
    },
  });
  if (!registro) return null;

  const [fila] = await agregarUso([describir(registro, hoy, zona, session.TenantId)], zona);
  return {
    ...fila,
    hoy,
    contacto: registro.contactoNombre,
    telefono: registro.telefono,
    paqueteId: registro.paqueteId,
    odontologia: registro.odontologia,
    citas: registro._count.citas,
    pagos: registro._count.pagos,
    equipo: registro.usuarios.map(({ rol, ...usuario }) => ({ ...usuario, rol: rol.nombre })),
    cobros: registro.tenantInvoices.map((factura) => ({
      id: factura.id,
      pagado: factura.estado === "pagada",
      situacion: { por_revisar: "Transferencia por revisar", rechazada: "Rechazado" }[factura.estado] ?? "Sin completar",
      monto: Number(factura.total ?? factura.monto),
      moneda: factura.moneda,
      detalle: `${factura.paquete.nombre}, ${periodoDe(factura.periodoPlan).label.toLowerCase()}`,
      dia: diaEnZona(factura.fechaPago ?? factura.fechaFacturacion, zona),
    })),
  };
}

export async function getResumenDelSitio() {
  const session = await requirePermission("ver_dashboard_admin");
  const { clinicas, zona, hoy } = await todasLasClinicas(session.TenantId);
  const propias = clinicas.filter((clinica) => !clinica.esDelSitio);
  const inicioDeMes = `${hoy.slice(0, 7)}-01`;

  const [cobros, planes, usuarios, pacientes, extranos, transferencias] = await Promise.all([
    prisma.tenantInvoice.findMany({ where: { estado: "pagada" }, select: { monto: true, total: true, fechaPago: true, fechaFacturacion: true } }),
    prisma.tenant.findMany({ where: { id: { in: propias.filter((clinica) => clinica.estado === "al-dia" || clinica.estado === "por-vencer").map((clinica) => clinica.id) } }, select: { periodoPlan: true, paquete: true } }),
    prisma.usuarios.count({ where: { activo: true, tenantId: { not: session.TenantId } } }),
    prisma.paciente.count({ where: { tenantId: { not: session.TenantId } } }),
    session.Permiso.includes("gestionar_tenants") ? getAccesosDelSitio().then((accesos) => accesos.filter((acceso) => !acceso.vale).length) : 0,
    session.Permiso.includes("gestionar_tenants") ? prisma.tenantInvoice.count({ where: { estado: "por_revisar" } }) : 0,
  ]);

  const suma = (lista: typeof cobros) => lista.reduce((total, cobro) => total + Number(cobro.total ?? cobro.monto), 0);
  const cuenta = (estado: EstadoClinica) => propias.filter((clinica) => clinica.estado === estado).length;
  const atencion = propias
    .filter((clinica) => clinica.estado === "por-vencer" || (clinica.estado === "prueba" && (clinica.dias ?? 99) <= 5) || (clinica.estado === "vencida" && (clinica.dias ?? -999) >= -60))
    .sort((a, b) => (a.vence ?? "").localeCompare(b.vence ?? ""));

  return {
    hoy,
    totales: { total: propias.length, alDia: cuenta("al-dia") + cuenta("por-vencer"), prueba: cuenta("prueba"), vencidas: cuenta("vencida"), usuarios, pacientes },
    cobradoMes: suma(cobros.filter((cobro) => diaEnZona(cobro.fechaPago ?? cobro.fechaFacturacion, zona) >= inicioDeMes)),
    cobradoTotal: suma(cobros),
    ingresoMensual: planes.reduce((total, { paquete, periodoPlan }) => {
      const periodo = periodoDe(periodoPlan);
      return total + (paquete ? preciosDePaquete(paquete)[periodo.value] / periodo.meses : 0);
    }, 0),
    atencion: atencion.slice(0, 8),
    masAtencion: Math.max(0, atencion.length - 8),
    recientes: await agregarUso(propias.slice(0, 6), zona),
    accesosExtranos: extranos,
    transferencias,
  };
}

/** Todas las cuentas cuyo rol tiene permisos del sitio, de cualquier clínica. */
export async function getAccesosDelSitio() {
  const session = await requirePermission("gestionar_tenants");
  const usuarios = await prisma.usuarios.findMany({
    where: { rol: { permisos: { some: { permiso: { nombre: { in: PERMISOS_DEL_SITIO } } } } } },
    select: {
      id: true,
      usuario: true,
      correo: true,
      activo: true,
      DebeCambiarPassword: true,
      tenant: { select: { id: true, nombre: true, slug: true } },
      rol: { select: { id: true, nombre: true, permisos: { select: { permiso: { select: { nombre: true } } } } } },
    },
    orderBy: [{ activo: "desc" }, { usuario: "asc" }],
  });

  const valen = new Map<string, boolean>();
  for (const { tenant } of usuarios) if (tenant && !valen.has(tenant.id)) valen.set(tenant.id, await esClinicaDelSitio(tenant));

  return usuarios.map((usuario) => ({
    id: usuario.id,
    usuario: usuario.usuario,
    correo: usuario.correo,
    activo: usuario.activo,
    sinEstrenar: Boolean(usuario.DebeCambiarPassword),
    clinica: usuario.tenant?.nombre ?? "",
    /** Falso si es de otra clínica: el sistema ya ignora esos permisos, pero conviene quitarlos. */
    vale: Boolean(usuario.tenant && valen.get(usuario.tenant.id)),
    soloVer: !usuario.rol.permisos.some(({ permiso }) => permiso.nombre === "gestionar_tenants"),
    esDelRolDelSitio: usuario.rol.nombre === ROL_DEL_SITIO,
    permisos: usuario.rol.permisos.filter(({ permiso }) => esPermisoDelSitio(permiso.nombre)).length,
    soyYo: usuario.id === session.IdUser,
  }));
}
