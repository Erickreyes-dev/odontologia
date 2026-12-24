import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import NoAcceso from "@/components/noAccess";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { tienePermiso } from "@/lib/authz";
import { getPacientesConDiagnostico, getResumenDiagnosticos, MAXIMO_PACIENTES } from "@/lib/diagnosticos-datos";
import { simple } from "@/lib/examenes";
import { textoDia } from "@/lib/fecha-clinica";
import { esMedicoActivo } from "@/lib/recetas-datos";
import { getZonaClinica } from "@/lib/zona-clinica";

type Props = { searchParams: Promise<{ codigo?: string | string[]; buscar?: string | string[] }> };
const uno = (valor: string | string[] | undefined) => (Array.isArray(valor) ? valor[0] : valor)?.trim() ?? "";
const TITULO = "font-[family-name:var(--font-landing)] text-3xl font-semibold tracking-tight";
const cuantos = (total: number) => `${total} ${total === 1 ? "paciente" : "pacientes"}`;

export default async function DiagnosticosPage({ searchParams }: Props) {
  if (!(await tienePermiso("ver_pacientes"))) return <NoAcceso />;
  const [parametros, medico, zona] = await Promise.all([searchParams, esMedicoActivo(), getZonaClinica()]);
  const buscar = uno(parametros.buscar);
  const codigo = uno(parametros.codigo).toUpperCase();
  const grupos = await getResumenDiagnosticos(medico);
  const elegido = grupos.find((grupo) => grupo.categoria === codigo);

  if (elegido) {
    const pacientes = await getPacientesConDiagnostico(elegido.categoria, zona);
    return (
      <div className="mx-auto max-w-4xl px-2 py-6 sm:px-4">
        <Link href="/diagnosticos" className="-ml-1 inline-flex h-9 items-center gap-1 rounded-md pr-2 text-sm font-medium text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" aria-hidden />Diagnósticos</Link>
        <h1 data-no-auto-translate="true" className={TITULO}>{elegido.nombre}</h1>
        <p className="mt-1 text-muted-foreground">{elegido.codigos.join(", ")}. {cuantos(elegido.pacientes)}.</p>
        <ul className="mt-6 divide-y rounded-xl border bg-background">
          {pacientes.map((paciente) => (
            <li key={paciente.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 px-5 py-3">
              <div className="min-w-0">
                <Link href={`/pacientes/${paciente.id}/perfil`} prefetch={false} data-no-auto-translate="true" className="break-words font-medium underline-offset-4 hover:underline">{paciente.nombre}</Link>
                {paciente.telefono ? <p className="text-sm text-muted-foreground">Tel. {paciente.telefono}</p> : null}
              </div>
              <p className="text-sm text-muted-foreground">Última vez: {textoDia(paciente.dia, "d MMM yyyy")}</p>
            </li>
          ))}
        </ul>
        {pacientes.length === MAXIMO_PACIENTES ? <p className="mt-3 text-sm text-muted-foreground">Solo se muestran los {MAXIMO_PACIENTES} más recientes. El Excel de pacientes los trae todos.</p> : null}
      </div>
    );
  }

  const palabras = simple(buscar).split(/\s+/).filter(Boolean);
  const visibles = grupos.filter((grupo) => {
    const texto = simple([grupo.nombre, ...grupo.codigos, ...grupo.nombres].join(" "));
    return palabras.every((palabra) => texto.includes(palabra));
  });
  return (
    <div className="mx-auto max-w-4xl px-2 py-6 sm:px-4">
      <h1 className={TITULO}>Diagnósticos</h1>
      <p className="mt-1 text-muted-foreground">Cuántos pacientes tienen cada diagnóstico. Solo cuentan los que se anotaron con código en la consulta.</p>
      {grupos.length > 0 ? (
        <form className="mt-5 flex max-w-lg gap-2">
          <Input name="buscar" type="search" defaultValue={buscar} aria-label="Buscar un diagnóstico" placeholder="Hipertensión, diabetes, J45" className="h-11" />
          <Button type="submit" variant="outline" className="h-11">Buscar</Button>
        </form>
      ) : null}
      {visibles.length === 0 ? (
        <p className="mt-6 rounded-xl border bg-background px-5 py-8 text-center text-muted-foreground">{buscar ? `Ningún paciente tiene un diagnóstico con “${buscar}”.` : "Todavía no hay diagnósticos con código. Se agregan en la consulta, debajo del diagnóstico."}</p>
      ) : (
        <ul className="mt-6 divide-y rounded-xl border bg-background">
          {visibles.map((grupo) => (
            <li key={grupo.categoria}>
              <Link href={`/diagnosticos?codigo=${grupo.categoria}`} prefetch={false} className="flex min-h-14 items-center gap-4 px-5 py-2.5 hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600">
                <span className="w-10 shrink-0 text-sm tabular-nums text-muted-foreground">{grupo.categoria}</span>
                <span data-no-auto-translate="true" className="min-w-0 flex-1 break-words font-medium">{grupo.nombre}</span>
                <span className="shrink-0 text-sm">{cuantos(grupo.pacientes)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {medico ? null : <p className="mt-3 text-sm text-muted-foreground">Los diagnósticos reservados, como VIH y hepatitis, solo los ve un médico en esta lista.</p>}
    </div>
  );
}
