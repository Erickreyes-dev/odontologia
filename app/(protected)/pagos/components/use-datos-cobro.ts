import { useEffect, useState } from "react";
import { getDatosNuevoCobro } from "../cobros-actions";

type Datos = Awaited<ReturnType<typeof getDatosNuevoCobro>>;

/** Pacientes, planes y cotizaciones para los formularios. Se piden al abrirlos, para no hacer más lenta la pantalla. */
export function useDatosCobro() {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vigente = true;
    getDatosNuevoCobro().then(
      (nuevos) => vigente && setDatos(nuevos),
      () => vigente && setError(true),
    );
    return () => {
      vigente = false;
    };
  }, []);

  return { datos, error };
}
