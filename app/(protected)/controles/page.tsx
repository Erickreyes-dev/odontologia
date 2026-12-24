import Link from "next/link";
import { BotonWhatsapp } from "@/app/(protected)/pacientes/[id]/perfil/components/BotonWhatsapp";
import NoAcceso from "@/components/noAccess";
import { Button } from "@/components/ui/button";
import { tienePermiso } from "@/lib/authz";
import { type ControlPendiente, DIAS_DE_AVISO } from "@/lib/controles";
import { getControlesPendientes, MAXIMO_CONTROLES } from "@/lib/controles-datos";
import { diaEnZona, diasEntre, sumarDias, textoDia } from "@/lib/fecha-clinica";
import { getZonaClinica } from "@/lib/zona-clinica";
import { QuitarControl } from "./components/QuitarControl";

const cuando = (dias: number) => (dias === 0 ? "Hoy" : dias === 1 ? "Mañana" : dias > 0 ? `En ${dias} días` : `Hace ${-dias} ${dias === -1 ? "día" : "días"}`);

/** El motivo del control no se muestra: esta lista la ve recepción para llamar al paciente. */
export default async function ControlesPage() {
  if (!(await tienePermiso("ver_pacientes"))) return <NoAcceso />;
  const zona = await getZonaClinica();
  const [controles, puedeAgendar, puedeQuitar] = await Promise.all([getControlesPendientes(zona), tienePermiso("crear_citas"), tienePermiso("editar_pacientes", "crear_pacientes")]);
  const hoy = diaEnZona(new Date(), zona);
  const limite = sumarDias(hoy, DIAS_DE_AVISO);
  const porLlamar = controles.filter((control) => control.dia <= limite);
  const despues = controles.filter((control) => control.dia > limite);

  const lista = (filas: ControlPendiente[]) => (
    <ul className="mt-3 divide-y rounded-xl border bg-background">
      {filas.map((control) => {
        const dias = diasEntre(hoy, control.dia);
        return (
          <li key={control.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <Link href={`/pacientes/${control.pacienteId}/perfil`} prefetch={false} data-no-auto-translate="true" className="break-words font-medium underline-offset-4 hover:underline">{control.paciente}</Link>
              <p className="text-sm text-muted-foreground"><span data-no-auto-translate="true">{control.medico}</span>{control.telefono ? `, tel. ${control.telefono}` : ", sin teléfono"}</p>
            </div>
            <p className={dias < 0 ? "text-sm font-medium text-amber-800 dark:text-amber-300" : "text-sm"}>
              {cuando(dias)}
              <span className="block font-normal text-muted-foreground">{textoDia(control.dia, "d MMM yyyy")}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {puedeAgendar ? <Button asChild variant="outline"><Link href={`/citas?nueva=1&pacienteId=${control.pacienteId}`} prefetch={false}>Agendar</Link></Button> : null}
              {control.telefono ? <BotonWhatsapp pacienteId={control.pacienteId} controlId={control.id} /> : null}
              {puedeQuitar ? <QuitarControl id={control.id} paciente={control.paciente} /> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="mx-auto max-w-4xl px-2 py-6 sm:px-4">
      <h1 className="font-[family-name:var(--font-landing)] text-3xl font-semibold tracking-tight">Próximos controles</h1>
      <p className="mt-1 text-muted-foreground">Pacientes que deben volver y todavía no tienen cita. Al agendarla, salen solos de la lista.</p>
      {controles.length === 0 ? <p className="mt-6 rounded-xl border bg-background px-5 py-8 text-center text-muted-foreground">No hay controles pendientes. Se anotan al final de la consulta.</p> : null}
      {porLlamar.length > 0 ? (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Por llamar ({porLlamar.length})</h2>
          {lista(porLlamar)}
        </section>
      ) : null}
      {despues.length > 0 ? (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Más adelante ({despues.length})</h2>
          {lista(despues)}
        </section>
      ) : null}
      {controles.length === MAXIMO_CONTROLES ? <p className="mt-3 text-sm text-muted-foreground">Solo se muestran los primeros {MAXIMO_CONTROLES}.</p> : null}
    </div>
  );
}
