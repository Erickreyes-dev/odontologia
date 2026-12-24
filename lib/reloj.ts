const relojes = globalThis as typeof globalThis & { relojesDelSitio?: Map<string, NodeJS.Timeout> };

/** Repite una tarea mientras el sitio esté encendido, sin encimar una vuelta con la siguiente. */
export function cadaTanto(nombre: string, cada: number, tarea: () => Promise<number>) {
  const activos = (relojes.relojesDelSitio ??= new Map());
  if (activos.has(nombre)) return;
  let trabajando = false;
  const revisar = async () => {
    if (trabajando) return;
    trabajando = true;
    try {
      const hechos = await tarea();
      if (hechos > 0) console.info(`${nombre}: ${hechos}`);
    } catch (error) {
      console.error(`No se pudo completar "${nombre}":`, error);
    } finally {
      trabajando = false;
    }
  };
  activos.set(nombre, setInterval(revisar, cada));
  setTimeout(revisar, 15_000);
}
