import { redirect } from "next/navigation";

/** La cita se edita en un panel de la agenda. Esta dirección lo abre con esa cita. */
export default async function EditCitaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/citas?editar=${encodeURIComponent(id)}`);
}
