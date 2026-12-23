import { redirect } from "next/navigation";

/** La cita se crea en un panel de la agenda. Esta dirección lo abre con el paciente o el seguimiento ya puesto. */
export default async function CreateCitaPage({ searchParams }: { searchParams: Promise<{ pacienteId?: string; seguimientoId?: string }> }) {
  const { pacienteId, seguimientoId } = await searchParams;
  const params = new URLSearchParams({ nueva: "1" });
  if (pacienteId) params.set("pacienteId", pacienteId);
  if (seguimientoId) params.set("seguimientoId", seguimientoId);
  redirect(`/citas?${params}`);
}
