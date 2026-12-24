import Link from "next/link";
import { BotonWhatsapp } from "@/app/(protected)/pacientes/[id]/perfil/components/BotonWhatsapp";
import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { cuantosExamenes } from "@/lib/examenes";
import { getOrdenesPendientes, MAXIMO_PENDIENTES } from "@/lib/examenes-datos";
import { diaEnZona, diasEntre, textoDia } from "@/lib/fecha-clinica";
import { getZonaClinica } from "@/lib/zona-clinica";

/** Aquí no se dice qué examen es: esta lista la ve recepción para llamar al paciente. */
export default async function ExamenesPendientesPage() {
  if (!(await tienePermiso("ver_pacientes"))) return <NoAcceso />;
  const zona = await getZonaClinica();
  const ordenes = await getOrdenesPendientes(zona);
  const hoy = diaEnZona(new Date(), zona);

  return (
    <div className="mx-auto max-w-4xl px-2 py-6 sm:px-4">
      <h1 className="font-[family-name:var(--font-landing)] text-3xl font-semibold tracking-tight">Exámenes pendientes</h1>
      <p className="mt-1 text-muted-foreground">Pacientes que todavía no traen sus resultados. Primero, los que llevan más tiempo.</p>
      {ordenes.length === 0 ? (
        <p className="mt-6 rounded-xl border bg-background px-5 py-8 text-center text-muted-foreground">No falta ningún resultado. Las órdenes se hacen desde la consulta.</p>
      ) : (
        <ul className="mt-6 divide-y rounded-xl border bg-background">
          {ordenes.map((orden) => {
            const dias = diasEntre(orden.dia, hoy);
            return (
              <li key={orden.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <Link href={`/pacientes/${orden.pacienteId}/perfil?ver=archivos`} prefetch={false} data-no-auto-translate="true" className="break-words font-medium underline-offset-4 hover:underline">{orden.paciente}</Link>
                  <p className="text-sm text-muted-foreground">
                    {cuantosExamenes(orden.examenes)}, <span data-no-auto-translate="true">{orden.medico}</span>
                    {orden.telefono ? `, tel. ${orden.telefono}` : ""}
                  </p>
                </div>
                <p className="text-sm">
                  {dias <= 0 ? "Hoy" : `Hace ${dias} ${dias === 1 ? "día" : "días"}`}
                  <span className="block text-muted-foreground">{textoDia(orden.dia, "d MMM yyyy")}</span>
                </p>
                {orden.telefono ? <BotonWhatsapp pacienteId={orden.pacienteId} /> : null}
              </li>
            );
          })}
        </ul>
      )}
      {ordenes.length === MAXIMO_PENDIENTES ? <p className="mt-3 text-sm text-muted-foreground">Solo se muestran las {MAXIMO_PENDIENTES} más antiguas.</p> : null}
    </div>
  );
}
