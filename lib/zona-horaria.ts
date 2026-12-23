const ZONA_POR_PAIS: Record<string, string> = {
  AR: "America/Argentina/Buenos_Aires",
  BO: "America/La_Paz",
  BR: "America/Sao_Paulo",
  CL: "America/Santiago",
  CO: "America/Bogota",
  CR: "America/Costa_Rica",
  DO: "America/Santo_Domingo",
  EC: "America/Guayaquil",
  ES: "Europe/Madrid",
  GT: "America/Guatemala",
  HN: "America/Tegucigalpa",
  MX: "America/Mexico_City",
  NI: "America/Managua",
  PA: "America/Panama",
  PE: "America/Lima",
  PY: "America/Asuncion",
  SV: "America/El_Salvador",
  US: "America/New_York",
  UY: "America/Montevideo",
  VE: "America/Caracas",
};

/** Zona horaria de la clínica según su país. No depender de la del servidor, que puede ser otra. */
export function zonaHorariaDePais(paisCodigo: string | null | undefined) {
  return ZONA_POR_PAIS[(paisCodigo ?? "HN").toUpperCase()] ?? ZONA_POR_PAIS.HN;
}
