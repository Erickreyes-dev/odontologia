import { redirect } from "next/navigation";

/** El calendario ahora es una vista de la agenda. Se conserva la dirección por los enlaces guardados. */
export default function CitasCalendarioPage() {
  redirect("/citas?vista=mes");
}
