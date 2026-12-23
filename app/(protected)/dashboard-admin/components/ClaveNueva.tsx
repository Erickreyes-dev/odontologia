"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Datos de entrada de una cuenta recién creada. La contraseña no se guarda en ningún lado: se ve solo aquí. */
export function ClaveNueva({ usuario, clave, url }: { usuario: string; clave: string; url: string }) {
  const [copiado, setCopiado] = useState(false);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(`Entra en: ${url}\nUsuario: ${usuario}\nContraseña temporal: ${clave}\nAl entrar te pedirá crear tu propia contraseña.`);
      setCopiado(true);
      toast.success("Datos copiados");
    } catch {
      toast.error("No se pudo copiar. Selecciona el texto y cópialo a mano.");
    }
  };

  return (
    <div className="space-y-4">
      <dl data-no-auto-translate="true" className="divide-y rounded-lg border">
        {[
          ["Entra en", url],
          ["Usuario", usuario],
          ["Contraseña temporal", clave],
        ].map(([nombre, valor]) => (
          <div key={nombre} className="px-4 py-3">
            <dt className="text-sm text-muted-foreground">{nombre}</dt>
            <dd className="select-all break-all text-[15px] font-semibold">{valor}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">Copia estos datos ahora: la contraseña no se vuelve a mostrar. Al entrar por primera vez, el sistema pide crear una propia.</p>
      <Button type="button" variant="outline" className="h-11 w-full" onClick={copiar}>
        {copiado ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copiado ? "Copiado" : "Copiar datos"}
      </Button>
    </div>
  );
}
