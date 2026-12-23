export type Surface = "M" | "D" | "V" | "L" | "O" | "FULL";
export type ToothSurface = Exclude<Surface, "FULL">;
export type Dentition = "permanente" | "temporal";
export type EstadoTratamiento = "bueno" | "malo";

export type OdontogramaEntry = {
  toothId: number;
  surface: Surface;
  treatmentId: string;
  treatmentName: string;
  category: string;
  color: string;
  icon: string;
  state?: EstadoTratamiento;
};

export const BAD_STATE_COLOR = "#dc2626";
export const SURFACES: ToothSurface[] = ["O", "M", "D", "V", "L"];

const WHOLE_TOOTH_IDS = new Set([
  "fractura-radicular", "ausencia", "impactacion", "movilidad", "gingivitis", "periodontitis",
  "absceso", "necrosis", "maloclusion", "desgaste", "rct", "retratamiento", "pulpotomia",
  "pulpectomia", "apicectomia", "profilaxis", "raspado", "curetaje", "cirugia-periodontal",
  "injerto-gingival", "mantenimiento-periodontal", "extraccion-simple", "extraccion-quirurgica",
  "terceros-molares", "drenaje", "frenectomia", "implante", "injerto-oseo", "elevacion-seno",
  "corona-implante", "rehabilitacion-implantes", "brackets-metalicos", "brackets-esteticos",
  "alineadores", "retenedores", "expansion-maxilar", "fluorizacion", "higiene",
]);

const STATEABLE_IDS = new Set([
  "obturacion", "amalgama", "incrustacion", "corona", "carilla", "reconstruccion",
  "implante", "corona-implante", "rehabilitacion-implantes", "brackets-metalicos",
  "brackets-esteticos", "alineadores", "retenedores", "sellantes", "rct", "retratamiento",
]);

export const TREATMENTS = [
  ["caries", "Caries dental", "Diagnóstico", "#dc2626", "/images/svg/odontograma/caries.svg"],
  ["caries-profunda", "Caries profunda", "Diagnóstico", "#b91c1c", "/images/svg/odontograma/caries.svg"],
  ["fractura-coronaria", "Fractura coronaria", "Diagnóstico", "#ef4444", "/images/svg/odontograma/caries.svg"],
  ["fractura-radicular", "Fractura radicular", "Diagnóstico", "#991b1b", "/images/svg/odontograma/caries.svg"],
  ["ausencia", "Ausencia dentaria", "Diagnóstico", "#6b7280", "/images/svg/odontograma/ausencia.svg"],
  ["impactacion", "Impactación", "Diagnóstico", "#7f1d1d", "/images/svg/odontograma/cirugia.svg"],
  ["movilidad", "Movilidad dental", "Diagnóstico", "#f43f5e", "/images/svg/odontograma/periodoncia.svg"],
  ["gingivitis", "Gingivitis", "Diagnóstico", "#22c55e", "/images/svg/odontograma/periodoncia.svg"],
  ["periodontitis", "Periodontitis", "Diagnóstico", "#15803d", "/images/svg/odontograma/periodoncia.svg"],
  ["absceso", "Absceso dental", "Diagnóstico", "#be123c", "/images/svg/odontograma/cirugia.svg"],
  ["necrosis", "Necrosis pulpar", "Diagnóstico", "#0f172a", "/images/svg/odontograma/endodoncia.svg"],
  ["maloclusion", "Maloclusión", "Diagnóstico", "#7c3aed", "/images/svg/odontograma/ortodoncia.svg"],
  ["desgaste", "Desgaste dental (bruxismo)", "Diagnóstico", "#f97316", "/images/svg/odontograma/preventivo.svg"],
  ["obturacion", "Obturación (resina / composite)", "Restaurador", "#2563eb", "/images/svg/odontograma/restauracion.svg"],
  ["amalgama", "Amalgama", "Restaurador", "#64748b", "/images/svg/odontograma/restauracion.svg"],
  ["incrustacion", "Incrustación (inlay / onlay)", "Restaurador", "#1d4ed8", "/images/svg/odontograma/restauracion.svg"],
  ["corona", "Corona dental", "Restaurador", "#0ea5e9", "/images/svg/odontograma/restauracion.svg"],
  ["carilla", "Carilla (veneer)", "Restaurador", "#38bdf8", "/images/svg/odontograma/restauracion.svg"],
  ["reconstruccion", "Reconstrucción dental", "Restaurador", "#0284c7", "/images/svg/odontograma/restauracion.svg"],
  ["rct", "Tratamiento de conducto (RCT)", "Endodoncia", "#0284c7", "/images/svg/odontograma/endodoncia.svg"],
  ["retratamiento", "Retratamiento endodóntico", "Endodoncia", "#0369a1", "/images/svg/odontograma/endodoncia.svg"],
  ["pulpotomia", "Pulpotomía", "Endodoncia", "#0e7490", "/images/svg/odontograma/endodoncia.svg"],
  ["pulpectomia", "Pulpectomía", "Endodoncia", "#0891b2", "/images/svg/odontograma/endodoncia.svg"],
  ["apicectomia", "Apicectomía", "Endodoncia", "#155e75", "/images/svg/odontograma/endodoncia.svg"],
  ["profilaxis", "Limpieza dental (profilaxis)", "Periodoncia", "#16a34a", "/images/svg/odontograma/periodoncia.svg"],
  ["raspado", "Raspado y alisado radicular", "Periodoncia", "#15803d", "/images/svg/odontograma/periodoncia.svg"],
  ["curetaje", "Curetaje subgingival", "Periodoncia", "#166534", "/images/svg/odontograma/periodoncia.svg"],
  ["cirugia-periodontal", "Cirugía periodontal", "Periodoncia", "#14532d", "/images/svg/odontograma/periodoncia.svg"],
  ["injerto-gingival", "Injerto gingival", "Periodoncia", "#22c55e", "/images/svg/odontograma/periodoncia.svg"],
  ["mantenimiento-periodontal", "Mantenimiento periodontal", "Periodoncia", "#4ade80", "/images/svg/odontograma/periodoncia.svg"],
  ["extraccion-simple", "Extracción simple", "Cirugía oral", "#111827", "/images/svg/odontograma/cirugia.svg"],
  ["extraccion-quirurgica", "Extracción quirúrgica", "Cirugía oral", "#374151", "/images/svg/odontograma/cirugia.svg"],
  ["terceros-molares", "Extracción de terceros molares", "Cirugía oral", "#4b5563", "/images/svg/odontograma/cirugia.svg"],
  ["drenaje", "Drenaje de absceso", "Cirugía oral", "#6b7280", "/images/svg/odontograma/cirugia.svg"],
  ["frenectomia", "Frenectomía", "Cirugía oral", "#1f2937", "/images/svg/odontograma/cirugia.svg"],
  ["implante", "Implante dental", "Implantología", "#4f46e5", "/images/svg/odontograma/implante.svg"],
  ["injerto-oseo", "Injerto óseo", "Implantología", "#6366f1", "/images/svg/odontograma/implante.svg"],
  ["elevacion-seno", "Elevación de seno maxilar", "Implantología", "#818cf8", "/images/svg/odontograma/implante.svg"],
  ["corona-implante", "Corona sobre implante", "Implantología", "#4338ca", "/images/svg/odontograma/implante.svg"],
  ["rehabilitacion-implantes", "Rehabilitación sobre implantes", "Implantología", "#3730a3", "/images/svg/odontograma/implante.svg"],
  ["brackets-metalicos", "Brackets metálicos", "Ortodoncia", "#7c3aed", "/images/svg/odontograma/ortodoncia.svg"],
  ["brackets-esteticos", "Brackets estéticos", "Ortodoncia", "#8b5cf6", "/images/svg/odontograma/ortodoncia.svg"],
  ["alineadores", "Alineadores", "Ortodoncia", "#a78bfa", "/images/svg/odontograma/ortodoncia.svg"],
  ["retenedores", "Retenedores", "Ortodoncia", "#6d28d9", "/images/svg/odontograma/ortodoncia.svg"],
  ["expansion-maxilar", "Expansión maxilar", "Ortodoncia", "#5b21b6", "/images/svg/odontograma/ortodoncia.svg"],
  ["sellantes", "Sellantes de fosas y fisuras", "Preventivo", "#f97316", "/images/svg/odontograma/preventivo.svg"],
  ["fluorizacion", "Fluorización", "Preventivo", "#fb923c", "/images/svg/odontograma/preventivo.svg"],
  ["higiene", "Educación en higiene oral", "Preventivo", "#ea580c", "/images/svg/odontograma/preventivo.svg"],
].map(([id, name, category, color, icon]) => ({
  id,
  name,
  category,
  color,
  icon,
  wholeTooth: WHOLE_TOOTH_IDS.has(id),
  hasStates: STATEABLE_IDS.has(id),
}));

export type Treatment = (typeof TREATMENTS)[number];

/** Cómo se dibuja en el diente un registro de pieza completa. */
export type Glyph = "missing" | "cross" | "canal" | "pulp" | "apex" | "implant" | "gum" | "mobility" | "bracket" | "fracture" | "outline";

const GLYPHS: Record<string, Glyph> = {
  ausencia: "missing",
  "extraccion-simple": "cross",
  "extraccion-quirurgica": "cross",
  "terceros-molares": "cross",
  rct: "canal",
  retratamiento: "canal",
  pulpectomia: "canal",
  necrosis: "canal",
  pulpotomia: "pulp",
  apicectomia: "apex",
  absceso: "apex",
  drenaje: "apex",
  implante: "implant",
  "corona-implante": "implant",
  "rehabilitacion-implantes": "implant",
  gingivitis: "gum",
  periodontitis: "gum",
  profilaxis: "gum",
  raspado: "gum",
  curetaje: "gum",
  "cirugia-periodontal": "gum",
  "injerto-gingival": "gum",
  "mantenimiento-periodontal": "gum",
  "injerto-oseo": "gum",
  "elevacion-seno": "gum",
  movilidad: "mobility",
  "brackets-metalicos": "bracket",
  "brackets-esteticos": "bracket",
  alineadores: "bracket",
  retenedores: "bracket",
  "expansion-maxilar": "bracket",
  "fractura-radicular": "fracture",
};

export const glyphOf = (treatmentId: string): Glyph => GLYPHS[treatmentId] ?? "outline";
