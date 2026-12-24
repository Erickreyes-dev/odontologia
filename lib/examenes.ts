import * as z from "zod";

export type Examen = { nombre: string; grupo: string };

/**
 * Lista con la que empieza cada clínica. Lo que agrega u oculta se guarda en `ExamenClinica` con el grupo y el nombre:
 * al cambiar un nombre de aquí, quien lo había ocultado lo vuelve a ver.
 */
const LABORATORIO: [grupo: string, examenes: string[]][] = [
  ["Sangre", [
    "Hemograma completo (biometría hemática)", "Hemoglobina y hematocrito", "Leucocitos y fórmula", "Plaquetas", "Índices hematimétricos", "Reticulocitos",
    "Velocidad de sedimentación (VES)", "Sedimentación Wintrobe", "Grupo sanguíneo y Rh", "Frotis de sangre periférica", "Hemoparásitos (gota gruesa)", "Coombs directo", "Coombs indirecto",
  ]],
  ["Azúcar y diabetes", ["Glucosa en ayunas", "Glucosa después de comer (posprandial)", "Curva de tolerancia a la glucosa", "Hemoglobina glicosilada (HbA1c)", "Insulina", "Péptido C"]],
  ["Colesterol y grasas", ["Colesterol total", "Colesterol HDL", "Colesterol LDL", "Colesterol VLDL", "Triglicéridos"]],
  ["Riñón y proteínas", ["Creatinina", "Urea", "Nitrógeno ureico (BUN)", "Ácido úrico", "Proteínas totales", "Albúmina", "Globulinas"]],
  ["Hígado y páncreas", ["TGO (AST)", "TGP (ALT)", "Gamma GT (GGT)", "Fosfatasa alcalina", "Bilirrubinas total, directa e indirecta", "Amilasa", "Lipasa"]],
  ["Corazón y músculo", ["CPK total", "CK-MB", "Troponina", "Deshidrogenasa láctica (LDH)"]],
  ["Electrolitos y minerales", ["Sodio", "Potasio", "Cloro", "Calcio", "Magnesio", "Fósforo"]],
  ["Hierro y vitaminas", ["Hierro sérico", "Ferritina", "Transferrina", "Capacidad de fijación de hierro", "Vitamina B12", "Ácido fólico", "Vitamina D"]],
  ["Coagulación", ["Tiempo de protrombina (TP/INR)", "Tiempo de tromboplastina (TPT)", "Tiempo de trombina", "Tiempo de sangría", "Tiempo de coagulación", "Fibrinógeno", "Dímero D"]],
  ["Hormonas y tiroides", [
    "TSH", "T3 total", "T3 libre", "T4 total", "T4 libre", "Anticuerpos antitiroglobulina", "Anticuerpos anti-TPO", "FSH", "LH", "Estradiol", "Progesterona", "Prolactina", "Testosterona", "Cortisol",
    "Prueba de embarazo en sangre (HCG)", "HCG beta cuantitativa",
  ]],
  ["Infecciones", [
    "VIH", "VDRL (sífilis)", "Hepatitis A IgG", "Hepatitis A IgM", "Hepatitis B (HBsAg)", "Hepatitis C (anti-HCV)", "Dengue IgG/IgM", "Dengue NS1", "Helicobacter pylori en sangre", "Aglutinaciones febriles", "ASTO",
  ]],
  ["Inflamación y defensas", ["Proteína C reactiva (PCR)", "Factor reumatoide (látex RF)", "Anticuerpos antinucleares (ANA)"]],
  ["TORCH", [
    "Toxoplasma IgG", "Toxoplasma IgM", "Rubéola IgG", "Rubéola IgM", "Citomegalovirus IgG", "Citomegalovirus IgM", "Herpes I IgG", "Herpes I IgM", "Herpes II IgG", "Herpes II IgM",
  ]],
  ["Marcadores tumorales", ["PSA total", "PSA libre", "CEA", "Alfafetoproteína (AFP)", "CA 125", "CA 19-9", "CA 15-3"]],
  ["Orina", [
    "General de orina", "Urocultivo con antibiograma", "Gram de orina", "Gota fresca de orina", "Creatinina en orina", "Depuración de creatinina en 24 horas", "Proteínas en orina de 24 horas", "Microalbuminuria", "Prueba de embarazo en orina",
  ]],
  ["Heces", [
    "General de heces", "Coproparasitario", "Coproparasitario seriado", "Coprocultivo", "Sangre oculta en heces", "Polimorfonucleares en heces", "Rotavirus", "Azúcares reductores", "Helicobacter pylori en heces",
  ]],
  ["Cultivos y otras muestras", [
    "Gram", "Cultivo de garganta (estreptococo grupo A)", "Cultivo de secreción con antibiograma", "Baciloscopia (BAAR)", "Examen de hongos (KOH)", "Eosinófilos en moco nasal", "Citología cervical (Papanicolaou)", "Espermatograma", "Citoquímico de líquidos",
  ]],
  ["Drogas", ["Marihuana", "Cocaína"]],
];

const IMAGEN: [grupo: string, examenes: string[]][] = [
  ["Rayos X", ["Rayos X de tórax", "Rayos X de senos paranasales", "Rayos X de columna cervical", "Rayos X de columna lumbar", "Rayos X de abdomen", "Rayos X de pelvis"]],
  ["Ultrasonido", [
    "Ultrasonido abdominal", "Ultrasonido renal y de vías urinarias", "Ultrasonido pélvico", "Ultrasonido transvaginal", "Ultrasonido obstétrico", "Ultrasonido de próstata", "Ultrasonido de mama", "Ultrasonido de tiroides",
  ]],
  ["Estudios especiales", ["Electrocardiograma", "Ecocardiograma", "Espirometría", "Mamografía", "Densitometría ósea", "Endoscopía", "Colonoscopía", "Tomografía", "Resonancia magnética"]],
];

/** Donde queda lo que el médico escribe a mano. */
export const OTRO_EXAMEN = "Otros exámenes";
export const OTRO_ESTUDIO = "Otros estudios";

const DE_IMAGEN = new Set([...IMAGEN.map(([grupo]) => grupo), OTRO_ESTUDIO]);
/** Los rayos X y demás estudios se hacen en otro lugar: van en su propia hoja. */
export const esDeImagen = (examen: { grupo: string }) => DE_IMAGEN.has(examen.grupo);

export const GRUPOS = [...LABORATORIO, ...IMAGEN].map(([grupo]) => grupo);
export const LISTA_BASE: Examen[] = [...LABORATORIO, ...IMAGEN].flatMap(([grupo, nombres]) => nombres.map((nombre) => ({ grupo, nombre })));

/** Lo que se suele pedir junto. Solo marca: el médico quita o agrega antes de guardar. */
export const PAQUETES: { nombre: string; examenes: string[] }[] = [
  { nombre: "Chequeo general", examenes: ["Hemograma completo (biometría hemática)", "Glucosa en ayunas", "Colesterol total", "Colesterol HDL", "Colesterol LDL", "Triglicéridos", "Creatinina", "Ácido úrico", "TGO (AST)", "TGP (ALT)", "General de orina", "General de heces"] },
  { nombre: "Control de diabetes", examenes: ["Glucosa en ayunas", "Hemoglobina glicosilada (HbA1c)", "Creatinina", "Microalbuminuria", "Colesterol total", "Colesterol HDL", "Colesterol LDL", "Triglicéridos", "General de orina"] },
  { nombre: "Control de presión alta", examenes: ["Creatinina", "Sodio", "Potasio", "Glucosa en ayunas", "Colesterol total", "Colesterol HDL", "Colesterol LDL", "Triglicéridos", "General de orina", "Electrocardiograma"] },
  { nombre: "Colesterol", examenes: ["Colesterol total", "Colesterol HDL", "Colesterol LDL", "Colesterol VLDL", "Triglicéridos"] },
  { nombre: "Riñón", examenes: ["Creatinina", "Urea", "Nitrógeno ureico (BUN)", "Ácido úrico", "Sodio", "Potasio", "General de orina"] },
  { nombre: "Hígado", examenes: ["TGO (AST)", "TGP (ALT)", "Gamma GT (GGT)", "Fosfatasa alcalina", "Bilirrubinas total, directa e indirecta", "Albúmina"] },
  { nombre: "Tiroides", examenes: ["TSH", "T3 total", "T4 libre"] },
  { nombre: "Anemia", examenes: ["Hemograma completo (biometría hemática)", "Reticulocitos", "Hierro sérico", "Ferritina", "Vitamina B12", "Ácido fólico"] },
  { nombre: "Prenatal", examenes: ["Hemograma completo (biometría hemática)", "Grupo sanguíneo y Rh", "Glucosa en ayunas", "VIH", "VDRL (sífilis)", "Hepatitis B (HBsAg)", "Toxoplasma IgG", "Toxoplasma IgM", "General de orina", "Urocultivo con antibiograma", "Ultrasonido obstétrico"] },
  { nombre: "Antes de una cirugía", examenes: ["Hemograma completo (biometría hemática)", "Grupo sanguíneo y Rh", "Tiempo de protrombina (TP/INR)", "Tiempo de tromboplastina (TPT)", "Glucosa en ayunas", "Creatinina", "General de orina", "Electrocardiograma", "Rayos X de tórax"] },
];

const CON_AYUNO = new Set(["Glucosa en ayunas", "Curva de tolerancia a la glucosa", "Insulina", "Péptido C", "Triglicéridos", "Colesterol LDL", "Colesterol VLDL"]);

/** Indicaciones para agregar con un clic, según lo marcado. */
export function sugerirIndicaciones(examenes: Examen[]) {
  const hay = (prueba: (examen: Examen) => boolean) => examenes.some(prueba);
  return [
    hay(({ nombre }) => CON_AYUNO.has(nombre)) && "Llegar en ayunas de 8 a 12 horas. Puede tomar agua.",
    hay(({ grupo, nombre }) => grupo === "Orina" && !nombre.includes("24 horas")) && "Llevar la primera orina de la mañana en un frasco estéril.",
    hay(({ nombre }) => nombre.includes("24 horas")) && "Pedir en el laboratorio el recipiente para juntar la orina de 24 horas.",
    hay(({ grupo }) => grupo === "Heces") && "Llevar la muestra de heces del mismo día en un frasco limpio.",
  ].filter((texto): texto is string => Boolean(texto));
}

/** Para comparar y buscar sin importar mayúsculas ni tildes. */
export const simple = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export const claveExamen = ({ grupo, nombre }: Examen) => `${simple(grupo)}|${simple(nombre)}`;

/** Los exámenes por grupo, en el orden de la lista. Los que no son de la lista van al final. */
export function porGrupo<T extends Examen>(examenes: T[]): [grupo: string, examenes: T[]][] {
  const grupos = new Map<string, T[]>([...GRUPOS, OTRO_EXAMEN, OTRO_ESTUDIO].map((grupo) => [grupo, []]));
  for (const examen of examenes) grupos.set(examen.grupo, [...(grupos.get(examen.grupo) ?? []), examen]);
  return [...grupos].filter(([, suyos]) => suyos.length > 0);
}

export const MAXIMO_EXAMENES = 60;
const nombreExamen = z.string().trim().min(2, "Escribe el nombre del examen.").max(120, "El nombre del examen es muy largo.");

export const examenSchema = z.object({ nombre: nombreExamen, grupo: z.string().max(60).refine((grupo) => [...GRUPOS, OTRO_EXAMEN, OTRO_ESTUDIO].includes(grupo), "Ese grupo de exámenes no existe.") });
export const examenClinicaSchema = z.object({ nombre: nombreExamen, grupo: z.string().refine((grupo) => GRUPOS.includes(grupo), "Elige el grupo del examen.") });

export const ordenExamenSchema = z.object({
  citaId: z.string().min(1).max(36),
  examenes: z.array(examenSchema).min(1, "Marca al menos un examen.").max(MAXIMO_EXAMENES, `Una orden lleva hasta ${MAXIMO_EXAMENES} exámenes.`),
  motivo: z.string().trim().max(255, "El motivo es muy largo."),
  indicaciones: z.string().trim().max(2000, "Las indicaciones son muy largas."),
});
export type NuevaOrdenExamen = z.infer<typeof ordenExamenSchema>;

export type ArchivoResultado = { id: string; nombre: string; key: string };

export type OrdenExamenGuardada = {
  id: string;
  citaId: string | null;
  /** Día en la zona de la clínica. */
  dia: string;
  medico: string;
  profesion: string;
  colegiado: string | null;
  examenes: Examen[];
  motivo: string | null;
  indicaciones: string | null;
  anulada: boolean;
  /** Día en que volvieron los resultados. */
  resultados: string | null;
  archivos: ArchivoResultado[];
};

export const cuantosExamenes = (total: number) => `${total} ${total === 1 ? "examen" : "exámenes"}`;
