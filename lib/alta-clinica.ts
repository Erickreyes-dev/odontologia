import "server-only";

import { randomUUID } from "crypto";
import { z } from "zod";
import { COUNTRY_CURRENCY_MAP, resolveCurrencyByCountry } from "@/lib/country-currency";
import type { Paquete } from "@/lib/generated/prisma";
import { prisma, prismaSinBitacora } from "@/lib/prisma";
import { asegurarPermisos, crearRolAdministrador } from "@/lib/rol-administrador";
import { slugDeClinica } from "@/lib/slug-clinica";

/** Lo que la persona escribe al registrar su clínica, venga por Google o por correo. */
export const esquemaDatosClinica = z.object({
  consultorioNombre: z.string().trim().min(3, "Escribe el nombre de tu clínica").max(120, "El nombre es demasiado largo"),
  /** Suma el odontograma a la consulta general. Un enlace pedido antes de que se preguntara no lo trae. */
  odontologia: z.boolean({ message: "Elige qué atienden" }).default(true),
  teamSize: z.enum(["1", "2", "3-5", ">5"]),
  paisCodigo: z.string().refine((codigo) => Object.hasOwn(COUNTRY_CURRENCY_MAP, codigo), "Elige un país de la lista"),
  packageId: z.string().min(1, "Elige un plan").max(36),
  periodoPlan: z.enum(["mensual", "trimestral", "semestral", "anual"]),
});
export type DatosClinica = z.infer<typeof esquemaDatosClinica>;

/** Días de prueba que da el plan; 0 si se paga desde el inicio. */
export const diasDePrueba = (paquete: Pick<Paquete, "trialActivo" | "trialDias">) =>
  paquete.trialActivo ? Math.max(0, Number(paquete.trialDias ?? 0)) : 0;

/** Primera dirección libre para ese nombre. */
export async function slugLibre(nombre: string): Promise<string> {
  const base = slugDeClinica(nombre);
  let slug = base;
  for (let numero = 2; await prisma.tenant.findUnique({ where: { slug }, select: { id: true } }); numero += 1) {
    slug = `${base}-${numero}`;
  }
  return slug;
}

export class EnlaceUsado extends Error {}

const enCurso = new Set<string>();

type Alta = {
  datos: DatosClinica;
  paquete: Paquete;
  contacto: { nombre: string; correo: string };
  /** Contraseña ya cifrada. */
  contrasena: string;
  proveedor: "google" | "password";
  /** Enlace de verificación que se gasta al crear la clínica. */
  enlace?: string;
};

/**
 * Crea la clínica con sus días de prueba, su rol principal y su primer usuario.
 * Usa la conexión sin bitácora automática: esa anota desde otra conexión, que no puede ver una clínica que todavía
 * no se confirma, y el registro completo se cancelaba. Aquí se anota un único registro dentro de la misma operación.
 */
export async function crearClinicaDePrueba({ datos, paquete, contacto, contrasena, proveedor, enlace }: Alta) {
  // Dos clics seguidos no deben crear dos clínicas.
  if (enCurso.has(contacto.correo)) throw new Error("Ya estamos creando tu clínica. Espera unos segundos.");
  enCurso.add(contacto.correo);

  try {
    const permisos = await asegurarPermisos();
    const moneda = resolveCurrencyByCountry(datos.paisCodigo);
    const finDePrueba = new Date(Date.now() + diasDePrueba(paquete) * 24 * 60 * 60 * 1000);
    const slug = await slugLibre(datos.consultorioNombre);

    return await prismaSinBitacora.$transaction(
      async (tx) => {
        if (enlace) {
          const { count } = await tx.registrationEmailToken.updateMany({
            where: { token: enlace, consumedAt: null },
            data: { consumedAt: new Date() },
          });
          if (!count) throw new EnlaceUsado();
        }

        const clinica = await tx.tenant.create({
          data: {
            id: randomUUID(),
            nombre: datos.consultorioNombre,
            slug,
            plan: paquete.nombre,
            paqueteId: paquete.id,
            maxUsuarios: paquete.maxUsuarios,
            periodoPlan: "mensual",
            proximoPago: finDePrueba,
            contactoNombre: contacto.nombre.slice(0, 120),
            contactoCorreo: contacto.correo,
            authProvider: proveedor,
            odontologia: datos.odontologia,
            teamSize: datos.teamSize,
            paisCodigo: datos.paisCodigo,
            monedaCodigo: moneda.currency,
            trialEndsAt: finDePrueba,
            fechaExpiracion: finDePrueba,
            estado: "vigente",
            activo: true,
          },
        });

        const rol = await crearRolAdministrador(tx, clinica.id, permisos);
        const usuario = await tx.usuarios.create({
          data: {
            id: randomUUID(),
            tenantId: clinica.id,
            usuario: contacto.correo.split("@")[0].slice(0, 50),
            correo: contacto.correo,
            contrasena,
            empleado_id: null,
            rol_id: rol.id,
            activo: true,
            DebeCambiarPassword: false,
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: clinica.id,
            usuarioId: usuario.id,
            usuarioNombre: usuario.usuario,
            accion: "CREAR",
            entidad: "Tenant",
            entidadId: clinica.id,
            resumen: "Registro de la clínica",
            detalle: `Se registró con el plan ${paquete.nombre} y ${diasDePrueba(paquete)} días de prueba.`,
          },
        });

        return { clinica, usuario };
      },
      { timeout: 20_000 },
    );
  } finally {
    enCurso.delete(contacto.correo);
  }
}
