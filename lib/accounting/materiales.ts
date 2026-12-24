/** El mismo tipo de egreso, con el nombre que corresponde a cada clínica. Sus compras suman al inventario. */
export const MATERIALES = { odontologia: "Materiales Odontológicos", general: "Materiales e Insumos Médicos" } as const;
export const NOMBRES_MATERIALES: string[] = Object.values(MATERIALES);
export const esMateriales = (nombre: string | null | undefined) => Boolean(nombre && NOMBRES_MATERIALES.includes(nombre));
