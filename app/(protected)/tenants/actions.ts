"use server";

import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { MATERIALES } from "@/lib/accounting/materiales";
import { requirePermission } from "@/lib/authz";
import { claveTemporal } from "@/lib/clave-temporal";
import { resolveCurrencyByCountry } from "@/lib/country-currency";
import { instante } from "@/lib/fecha-clinica";
import { Prisma } from "@/lib/generated/prisma";
import { mensajeDeError } from "@/lib/mensaje-error";
import { prisma, prismaSinBitacora } from "@/lib/prisma";
import { asegurarPermisos, crearRolAdministrador } from "@/lib/rol-administrador";
import { deleteTenantFileFromS3, esArchivoDeClinica } from "@/lib/s3";
import { calculateExpirationDateByPlan, resolveSubscriptionStatus } from "@/lib/subscription-status";
import { buildTenantLoginUrl } from "@/lib/tenant-url";
import { getZonaClinica } from "@/lib/zona-clinica";
import { nuevaClinicaSchema, planClinicaSchema, type NuevaClinica, type PlanClinica } from "./schema";

type Resultado<T = object> = ({ success: true } & T) | { success: false; error: string };

function actualizarPantallas(id?: string) {
  revalidatePath("/tenants");
  revalidatePath("/dashboard-admin");
  if (id) revalidatePath(`/tenants/${id}`);
}

/** Crea la clínica con su primer administrador. La contraseña temporal se devuelve una sola vez. */
export async function crearClinica(input: NuevaClinica): Promise<Resultado<{ id: string; usuario: string; clave: string; url: string }>> {
  try {
    await requirePermission("gestionar_tenants");
    const datos = nuevaClinicaSchema.parse(input);

    const [paquete, ocupada] = await Promise.all([
      prisma.paquete.findFirst({ where: { id: datos.paqueteId, activo: true } }),
      prisma.tenant.count({ where: { slug: datos.slug } }),
    ]);
    if (!paquete) return { success: false, error: "Ese paquete ya no está disponible." };
    if (ocupada) return { success: false, error: "Esa dirección web ya la usa otra clínica." };

    const id = randomUUID();
    const clave = claveTemporal();
    const contrasena = await bcrypt.hash(clave, 10);
    const permisoIds = await asegurarPermisos();
    const finPrueba = paquete.trialActivo && paquete.trialDias > 0 ? new Date(Date.now() + paquete.trialDias * 86_400_000) : null;
    const vence = finPrueba ?? calculateExpirationDateByPlan(datos.periodoPlan);

    await prisma.$transaction(
      async (tx) => {
        await tx.tenant.create({
          data: {
            id,
            nombre: datos.nombre,
            slug: datos.slug,
            odontologia: datos.odontologia,
            plan: paquete.nombre.slice(0, 30),
            paqueteId: paquete.id,
            maxUsuarios: paquete.maxUsuarios,
            periodoPlan: datos.periodoPlan,
            contactoNombre: datos.adminNombre,
            contactoCorreo: datos.adminCorreo,
            paisCodigo: datos.paisCodigo.toUpperCase(),
            monedaCodigo: resolveCurrencyByCountry(datos.paisCodigo).currency,
            trialEndsAt: finPrueba,
            fechaExpiracion: vence,
            proximoPago: vence,
            estado: "vigente",
            activo: true,
          },
        });
        const rol = await crearRolAdministrador(tx, id, permisoIds);
        await tx.usuarios.create({
          data: {
            id: randomUUID(),
            tenantId: id,
            usuario: datos.adminUsuario,
            // Sin correo, esta persona no podría recuperar su contraseña ni entrar con Google.
            correo: datos.adminCorreo,
            contrasena,
            rol_id: rol.id,
            activo: true,
            DebeCambiarPassword: true,
          },
        });
      },
      { timeout: 20_000 },
    );

    actualizarPantallas();
    return { success: true, id, usuario: datos.adminUsuario, clave, url: buildTenantLoginUrl(datos.slug) };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { success: false, error: "Esa dirección web ya la usa otra clínica." };
    }
    console.error("Error al crear la clínica:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo crear la clínica. Intenta de nuevo.") };
  }
}

/** Cambia el paquete y hasta cuándo tiene acceso. El estado sale siempre de la fecha: no se escribe a mano. */
export async function guardarPlanClinica(input: PlanClinica): Promise<Resultado<{ aviso?: string }>> {
  try {
    const session = await requirePermission("gestionar_tenants");
    const datos = planClinicaSchema.parse(input);

    const [clinica, paquete, usuarios] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: datos.id }, select: { id: true, activo: true, paqueteId: true } }),
      prisma.paquete.findUnique({ where: { id: datos.paqueteId } }),
      prisma.usuarios.count({ where: { tenantId: datos.id, activo: true } }),
    ]);
    if (!clinica) return { success: false, error: "La clínica ya no existe." };
    if (!paquete || (!paquete.activo && paquete.id !== clinica.paqueteId)) return { success: false, error: "Ese paquete ya no está disponible." };

    const vence = instante(datos.vence, "23:59:59", await getZonaClinica());
    if (clinica.id === session.TenantId && vence <= new Date()) {
      return { success: false, error: "Es la clínica que administra el sitio: su fecha no puede quedar vencida." };
    }

    const trialEndsAt = datos.enPrueba ? vence : null;
    await prisma.tenant.update({
      where: { id: clinica.id },
      data: {
        paqueteId: paquete.id,
        plan: paquete.nombre.slice(0, 30),
        maxUsuarios: paquete.maxUsuarios,
        periodoPlan: datos.periodoPlan,
        trialEndsAt,
        fechaExpiracion: vence,
        proximoPago: vence,
        ...(clinica.activo ? { estado: resolveSubscriptionStatus({ tenantActivo: true, trialEndsAt, fechaExpiracion: vence }) } : {}),
      },
    });

    actualizarPantallas(clinica.id);
    return usuarios > paquete.maxUsuarios
      ? { success: true, aviso: `Plan guardado. Tiene ${usuarios} usuarios activos y este paquete permite ${paquete.maxUsuarios}: no podrá agregar más.` }
      : { success: true };
  } catch (error) {
    console.error("Error al guardar el plan:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo guardar el plan. Intenta de nuevo.") };
  }
}

/** Activa o quita el módulo de odontología. Lo ya guardado no se borra: solo deja de mostrarse. */
export async function cambiarOdontologia(id: string, activo: boolean): Promise<Resultado> {
  try {
    await requirePermission("gestionar_tenants");
    const odontologia = activo === true;
    if (!(await prisma.tenant.count({ where: { id } }))) return { success: false, error: "La clínica ya no existe." };

    const [antes, ahora] = odontologia ? [MATERIALES.general, MATERIALES.odontologia] : [MATERIALES.odontologia, MATERIALES.general];
    // En contabilidad es el mismo tipo de egreso con otro nombre: así conserva sus gastos anteriores.
    const yaExiste = await prisma.tipoEgreso.count({ where: { tenantId: id, nombre: ahora } });
    await prisma.$transaction([
      prisma.tenant.update({ where: { id }, data: { odontologia } }),
      ...(yaExiste ? [] : [prisma.tipoEgreso.updateMany({ where: { tenantId: id, nombre: antes }, data: { nombre: ahora } })]),
    ]);
    actualizarPantallas(id);
    return { success: true };
  } catch (error) {
    console.error("Error al cambiar el módulo de odontología:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo cambiar. Intenta de nuevo.") };
  }
}

/** Desactivar corta el acceso de todas las personas de la clínica en segundos. No borra nada. */
export async function cambiarEstadoClinica(id: string, activo: boolean): Promise<Resultado> {
  try {
    const session = await requirePermission("gestionar_tenants");
    if (id === session.TenantId) return { success: false, error: "Es la clínica que administra el sitio: no se puede desactivar." };

    const clinica = await prisma.tenant.findUnique({ where: { id }, select: { trialEndsAt: true, fechaExpiracion: true, proximoPago: true } });
    if (!clinica) return { success: false, error: "La clínica ya no existe." };

    await prisma.tenant.update({
      where: { id },
      data: { activo: activo === true, estado: resolveSubscriptionStatus({ ...clinica, tenantActivo: activo === true }) },
    });
    actualizarPantallas(id);
    return { success: true };
  } catch (error) {
    console.error("Error al cambiar el estado de la clínica:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo cambiar el estado. Intenta de nuevo.") };
  }
}

/**
 * Borra la clínica y todos sus datos, sin vuelta atrás. Exige que esté desactivada y su nombre exacto.
 * El orden importa: primero lo que apunta a otras tablas; al borrar la clínica cae el resto.
 */
export async function eliminarClinica(id: string, nombre: string): Promise<Resultado<{ aviso?: string }>> {
  try {
    const session = await requirePermission("gestionar_tenants");
    if (id === session.TenantId) return { success: false, error: "Es la clínica que administra el sitio: no se puede eliminar." };

    const clinica = await prisma.tenant.findUnique({
      where: { id },
      select: {
        nombre: true,
        slug: true,
        activo: true,
        contactoCorreo: true,
        logoPath: true,
        landingImagePath: true,
        consultaArchivos: { select: { key: true } },
        pacienteArchivos: { select: { key: true } },
        tenantInvoices: { where: { transferenciaComprobante: { not: null } }, select: { transferenciaComprobante: true } },
        _count: { select: { pacientes: true, usuarios: true, pagos: true } },
      },
    });
    if (!clinica) return { success: false, error: "La clínica ya no existe." };
    if (clinica.activo) return { success: false, error: "Primero desactiva la clínica." };
    if (typeof nombre !== "string" || nombre.trim() !== clinica.nombre.trim()) return { success: false, error: "El nombre no coincide." };

    const where = { tenantId: id };
    await prismaSinBitacora.$transaction(
      async (tx) => {
        await tx.rolPermiso.deleteMany({ where: { rol: where } });
        await tx.medicoServicio.deleteMany({ where: { OR: [{ medico: where }, { servicio: where }] } });
        await tx.honorarioMedico.deleteMany({ where });
        await tx.ingreso.deleteMany({ where });
        await tx.egreso.deleteMany({ where });
        await tx.descripcionEgreso.deleteMany({ where });
        await tx.tipoEgreso.deleteMany({ where });
        await tx.tipoIngreso.deleteMany({ where });
        await tx.reciboDetalle.deleteMany({ where });
        await tx.recibo.deleteMany({ where });
        await tx.cuotaFinanciamiento.deleteMany({ where });
        await tx.pago.deleteMany({ where });
        await tx.ordenDeCobro.deleteMany({ where });
        await tx.consultaServicio.deleteMany({ where });
        await tx.consultaProducto.deleteMany({ where });
        await tx.planEtapaServicio.deleteMany({ where });
        await tx.seguimiento.deleteMany({ where });
        await tx.planEtapa.deleteMany({ where });
        await tx.constanciaMedica.deleteMany({ where });
        await tx.receta.deleteMany({ where: { tenantId: id } });
        await tx.ordenExamen.deleteMany({ where: { tenantId: id } });
        await tx.control.deleteMany({ where: { tenantId: id } });
        await tx.referencia.deleteMany({ where: { tenantId: id } });
        await tx.vacuna.deleteMany({ where: { tenantId: id } });
        await tx.consulta.deleteMany({ where });
        await tx.cita.deleteMany({ where });
        await tx.financiamiento.deleteMany({ where });
        await tx.planTratamiento.deleteMany({ where });
        await tx.cotizacionServicio.deleteMany({ where });
        await tx.cotizacion.deleteMany({ where });
        await tx.promocionServicio.deleteMany({ where });
        await tx.promocion.deleteMany({ where });
        await tx.producto.deleteMany({ where });
        await tx.servicio.deleteMany({ where });
        await tx.consultorio.deleteMany({ where });
        await tx.medico.deleteMany({ where });
        await tx.paciente.deleteMany({ where });
        await tx.seguro.deleteMany({ where });
        await tx.profesion.deleteMany({ where });
        await tx.usuarios.deleteMany({ where });
        await tx.empleados.deleteMany({ where });
        await tx.rol.deleteMany({ where });
        await tx.puesto.deleteMany({ where });
        await tx.tenant.delete({ where: { id } });
        // Queda en la bitácora de quien administra el sitio, porque la de la clínica se borra con ella.
        await tx.auditLog.create({
          data: {
            tenantId: session.TenantId,
            usuarioId: session.IdUser,
            usuarioNombre: session.User,
            accion: "ELIMINAR",
            entidad: "Tenant",
            entidadId: id,
            resumen: `ELIMINAR clínica ${clinica.nombre}`.slice(0, 255),
            detalle: `Se eliminó la clínica ${clinica.nombre} (${clinica.slug}) con ${clinica._count.pacientes} pacientes, ${clinica._count.usuarios} usuarios y ${clinica._count.pagos} pagos.`,
          },
        });
      },
      { timeout: 120_000, maxWait: 10_000 },
    );

    const claves = [
      clinica.logoPath,
      clinica.landingImagePath,
      ...clinica.consultaArchivos.map((archivo) => archivo.key),
      ...clinica.pacienteArchivos.map((archivo) => archivo.key),
      ...clinica.tenantInvoices.map((factura) => factura.transferenciaComprobante),
    ].filter((clave) => esArchivoDeClinica(clave, { id, slug: clinica.slug }, ["logos", "landing", "consultas", "pacientes", "comprobantes"]));
    let pendientes = 0;
    for (let desde = 0; desde < claves.length; desde += 8) {
      const lote = await Promise.allSettled(claves.slice(desde, desde + 8).map((clave) => deleteTenantFileFromS3(clave)));
      pendientes += lote.filter((resultado) => resultado.status === "rejected").length;
    }
    if (pendientes) console.error(`Clínica ${clinica.slug} eliminada; ${pendientes} archivos no se pudieron borrar del almacenamiento.`);

    actualizarPantallas();
    return pendientes
      ? { success: true, aviso: `Clínica eliminada. ${pendientes} ${pendientes === 1 ? "archivo suyo no se pudo" : "archivos suyos no se pudieron"} borrar del almacenamiento.` }
      : { success: true };
  } catch (error) {
    console.error("Error al eliminar la clínica:", error);
    return { success: false, error: mensajeDeError(error, "No se pudo eliminar. No se borró nada; intenta de nuevo.") };
  }
}
