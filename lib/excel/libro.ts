import "server-only";

import * as XLSX from "xlsx";

export type TipoColumna = "texto" | "numero" | "moneda" | "porcentaje" | "fecha" | "fechaHora" | "mes" | "siNo";

export type Columna<T> = {
  titulo: string;
  valor: (fila: T) => unknown;
  tipo?: TipoColumna;
};

export type Hoja = {
  nombre: string;
  descripcion: string;
  registros: number;
  encabezados: string[];
  tipos: TipoColumna[];
  filas: () => Iterable<unknown[]>;
};

export type FormatoLibro = {
  zonaHoraria: string;
  simboloMoneda: string;
};

/** Límite de Excel por celda. La librería falla con textos más largos. */
const MAX_TEXTO = 32767;
const AVISO_RECORTE = " … [texto recortado]";
const MS_POR_DIA = 86_400_000;
/** Día 0 de Excel, expresado en UTC. */
const EPOCA_EXCEL = Date.UTC(1899, 11, 30);

export function crearHoja<T>(nombre: string, descripcion: string, filas: T[], columnas: Columna<T>[]): Hoja {
  return {
    nombre,
    descripcion,
    registros: filas.length,
    encabezados: columnas.map((columna) => columna.titulo),
    tipos: columnas.map((columna) => columna.tipo ?? "texto"),
    *filas() {
      for (const fila of filas) yield columnas.map((columna) => columna.valor(fila));
    },
  };
}

/**
 * Limpia un texto para guardarlo en una celda. Los que empiezan como una fórmula reciben un apóstrofo, para
 * que sigan siendo texto si se editan en Excel o se guardan como CSV. Los teléfonos (+504 …) no son peligrosos.
 */
export function textoSeguro(valor: string): string {
  // eslint-disable-next-line no-control-regex
  let texto = valor.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");
  if (/^\s*[=+\-@]/.test(texto) && !/^[+-][\d\s().-]*$/.test(texto)) texto = `'${texto}`;
  return texto.length > MAX_TEXTO ? texto.slice(0, MAX_TEXTO - AVISO_RECORTE.length) + AVISO_RECORTE : texto;
}

const formateadores = new Map<string, Intl.DateTimeFormat>();

/** Fecha y hora de pared en la zona de la clínica, guardada en los campos UTC del resultado. */
export function enZona(fecha: Date, zonaHoraria: string): Date {
  let formateador = formateadores.get(zonaHoraria);
  if (!formateador) {
    formateador = new Intl.DateTimeFormat("en-US", {
      timeZone: zonaHoraria,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formateadores.set(zonaHoraria, formateador);
  }
  const partes = Object.fromEntries(formateador.formatToParts(fecha).map((parte) => [parte.type, Number(parte.value)]));
  return new Date(Date.UTC(partes.year, partes.month - 1, partes.day, partes.hour, partes.minute, partes.second));
}

/**
 * Día de calendario de una fecha, a medianoche UTC. Los formularios que solo piden el día lo guardan a
 * medianoche UTC exacta: esos ya traen el día correcto y convertirlos de zona lo movería al día anterior.
 */
export function diaDe(fecha: Date, zonaHoraria: string): Date {
  const local = fecha.getTime() % MS_POR_DIA === 0 ? fecha : enZona(fecha, zonaHoraria);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

const serialExcel = (fechaUtc: Date) => (fechaUtc.getTime() - EPOCA_EXCEL) / MS_POR_DIA;

function crearCelda(valor: unknown, tipo: TipoColumna, formato: FormatoLibro): XLSX.CellObject | null {
  if (valor === null || valor === undefined || valor === "") return null;

  switch (tipo) {
    case "fecha":
    case "fechaHora":
    case "mes": {
      const fecha = valor as Date;
      if (Number.isNaN(fecha.getTime())) return null;
      const local = tipo === "fechaHora" ? enZona(fecha, formato.zonaHoraria) : tipo === "mes" ? fecha : diaDe(fecha, formato.zonaHoraria);
      const serial = serialExcel(local);
      // Excel no representa fechas anteriores a 1900: se conservan como texto.
      if (serial < 1) return { t: "s", v: local.toISOString().slice(0, 10) };
      return { t: "n", v: serial, z: tipo === "fechaHora" ? "dd/mm/yyyy hh:mm" : tipo === "mes" ? "mm/yyyy" : "dd/mm/yyyy" };
    }
    case "moneda":
      return { t: "n", v: Number(valor), z: `"${formato.simboloMoneda}" #,##0.00` };
    case "porcentaje":
      return { t: "n", v: Number(valor) / 100, z: "0.00%" };
    case "numero":
      return { t: "n", v: Number(valor), z: "#,##0.##" };
    case "siNo":
      return { t: "s", v: valor ? "Sí" : "No" };
    default:
      return { t: "s", v: textoSeguro(String(valor)) };
  }
}

const ANCHO_POR_TIPO: Record<TipoColumna, number> = {
  texto: 14,
  numero: 10,
  moneda: 16,
  porcentaje: 10,
  fecha: 12,
  fechaHora: 17,
  mes: 10,
  siNo: 8,
};

function crearHojaXlsx(hoja: Hoja, formato: FormatoLibro): XLSX.WorkSheet {
  const celdas: (XLSX.CellObject | undefined)[][] = [hoja.encabezados.map((titulo) => ({ t: "s", v: titulo }))];
  const anchos = hoja.encabezados.map((titulo, i) => Math.max(titulo.length + 3, ANCHO_POR_TIPO[hoja.tipos[i]]));

  for (const fila of hoja.filas()) {
    celdas.push(
      fila.map((valor, i) => {
        const celda = crearCelda(valor, hoja.tipos[i], formato);
        if (celda?.t === "s") anchos[i] = Math.max(anchos[i], Math.min(String(celda.v).length + 2, 50));
        return celda ?? undefined;
      }),
    );
  }
  if (hoja.registros === 0) celdas.push([{ t: "s", v: "No hay datos registrados." }]);

  const ultimaColumna = Math.max(hoja.encabezados.length - 1, 0);
  // Matriz de filas en vez de un objeto por celda: con muchos registros usa bastante menos memoria.
  const xlsx = celdas as unknown as XLSX.WorkSheet;
  xlsx["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: celdas.length - 1, c: ultimaColumna } });
  xlsx["!cols"] = anchos.map((wch) => ({ wch }));
  if (hoja.registros > 0) {
    xlsx["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: hoja.registros, c: ultimaColumna } }) };
  }
  return xlsx;
}

export type Resumen = {
  titulo: string;
  datos: { etiqueta: string; valor: unknown; tipo?: TipoColumna }[];
  notas: string[];
};

function crearResumenXlsx(resumen: Resumen, hojas: Hoja[], formato: FormatoLibro): XLSX.WorkSheet {
  const filas: (XLSX.CellObject | undefined)[][] = [[{ t: "s", v: resumen.titulo }], []];
  for (const { etiqueta, valor, tipo } of resumen.datos) {
    filas.push([{ t: "s", v: etiqueta }, crearCelda(valor, tipo ?? "texto", formato) ?? undefined]);
  }
  filas.push([], [{ t: "s", v: "Hoja" }, { t: "s", v: "Registros" }, { t: "s", v: "Contenido" }]);
  for (const hoja of hojas) {
    filas.push([
      { t: "s", v: hoja.nombre, l: { Target: `#'${hoja.nombre}'!A1`, Tooltip: `Ir a ${hoja.nombre}` } },
      { t: "n", v: hoja.registros, z: "#,##0" },
      { t: "s", v: hoja.descripcion },
    ]);
  }
  filas.push([], [{ t: "s", v: "Notas" }]);
  for (const nota of resumen.notas) filas.push([{ t: "s", v: textoSeguro(nota) }]);

  const xlsx = filas as unknown as XLSX.WorkSheet;
  xlsx["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: filas.length - 1, c: 2 } });
  xlsx["!cols"] = [{ wch: 34 }, { wch: 26 }, { wch: 80 }];
  return xlsx;
}

export function crearLibro(resumen: Resumen, hojas: Hoja[], formato: FormatoLibro): Buffer {
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, crearResumenXlsx(resumen, hojas, formato), "Resumen");
  for (const hoja of hojas) XLSX.utils.book_append_sheet(libro, crearHojaXlsx(hoja, formato), hoja.nombre);
  return XLSX.write(libro, { type: "buffer", bookType: "xlsx", bookSST: true, compression: true }) as Buffer;
}
