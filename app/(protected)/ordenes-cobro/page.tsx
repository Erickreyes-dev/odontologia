import { redirect } from "next/navigation";

/** Las órdenes ahora están en Cobros. Se conserva la dirección por los enlaces guardados. */
export default function OrdenesCobroPage() {
  redirect("/pagos");
}
