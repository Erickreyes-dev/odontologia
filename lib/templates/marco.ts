import { escaparHtml } from "@/lib/escapar-html";

/* Base de todos los correos. Recibe texto normal y aquí se escapa: ninguna plantilla escribe HTML.
   Se arma con tablas y estilos en línea porque Outlook y Gmail ignoran casi todo lo demás. */

export type Marca = {
  nombre: string;
  logo?: { cid: string; ancho: number; alto: number } | null;
  telefono?: string | null;
  correo?: string | null;
};

type Filas = [nombre: string, valor: string | null | undefined][];

export type Contenido = {
  /** Sin marca, el correo es de MediSoftCore. */
  marca?: Marca;
  /** Lo que se lee junto al asunto en la bandeja de entrada. */
  previa: string;
  titulo: string;
  parrafos?: string[];
  /** Lo que la persona vino a buscar: la hora de la cita, el monto. */
  destacado?: { valor: string; detalle?: string };
  datos?: Filas;
  grupos?: { titulo: string; filas: Filas }[];
  lista?: { titulo: string; numerada?: boolean; items: { texto: string; valor?: string }[]; total?: { texto: string; valor: string } };
  boton?: { texto: string; enlace: string } | null;
  cierre?: string[];
};

export type CorreoArmado = { html: string; text: string };

const PLATAFORMA = "MediSoftCore";
const TINTA = "#062a38";
const GRIS = "#475569";
const LINEA = "#e2e8f0";
const LETRA = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const TABLA = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';

/** También evita que "10:15 a. m." se parta en dos líneas. */
const seguro = (texto: string) =>
  escaparHtml(texto).replace(/\r?\n/g, "<br>").replace(/ ([ap])\. m\./g, "&nbsp;$1.&nbsp;m.");
const conValor = (filas: Filas = []) => filas.filter((fila): fila is [string, string] => Boolean(fila[1]?.trim()));

const parrafo = (texto: string) => `<p style="margin:0 0 14px;">${seguro(texto)}</p>`;

const subtitulo = (texto: string) => `<h2 style="margin:26px 0 6px;font-size:15px;line-height:22px;color:${TINTA};">${seguro(texto)}</h2>`;

const tabla = (filas: [string, string][]) =>
  filas.length
    ? `<table ${TABLA} style="margin:0 0 20px;border-bottom:1px solid ${LINEA};">${filas
        .map(
          ([nombre, valor]) => `<tr>
<td width="36%" valign="top" style="padding:10px 14px 10px 0;border-top:1px solid ${LINEA};font-size:14px;line-height:21px;color:${GRIS};">${seguro(nombre)}</td>
<td valign="top" style="padding:10px 0;border-top:1px solid ${LINEA};font-size:15px;line-height:21px;font-weight:600;word-break:break-word;">${seguro(valor)}</td>
</tr>`,
        )
        .join("")}</table>`
    : "";

function listado({ titulo, numerada, items, total }: NonNullable<Contenido["lista"]>) {
  const celda = `padding:10px 0;border-top:1px solid ${LINEA};font-size:15px;line-height:21px;`;
  const fila = (texto: string, valor: string | undefined, estilo = "") => `<tr>
<td valign="top" style="${celda}${estilo}word-break:break-word;">${seguro(texto)}</td>
${valor === undefined ? "" : `<td valign="top" align="right" style="${celda}${estilo}padding-left:14px;white-space:nowrap;">${seguro(valor)}</td>`}
</tr>`;
  return `${subtitulo(titulo)}<table ${TABLA} style="margin:0 0 20px;border-bottom:1px solid ${LINEA};">
${items.map(({ texto, valor }, indice) => fila(numerada ? `${indice + 1}. ${texto}` : texto, valor)).join("")}
${total ? fila(total.texto, total.valor, `font-weight:700;font-size:17px;color:${TINTA};`) : ""}</table>`;
}

function encabezado(marca: Marca | undefined) {
  if (!marca) {
    return `<td class="lado" bgcolor="${TINTA}" style="padding:20px 32px;background:${TINTA};color:#ffffff;font-size:18px;line-height:24px;font-weight:700;">${PLATAFORMA}</td>`;
  }
  const { nombre, logo } = marca;
  return `<td class="lado" style="padding:24px 32px 20px;border-bottom:1px solid ${LINEA};">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
${logo ? `<td valign="middle" style="padding-right:14px;"><img src="cid:${logo.cid}" width="${logo.ancho}" height="${logo.alto}" alt="" style="display:block;width:${logo.ancho}px;height:${logo.alto}px;border:0;border-radius:8px;"></td>` : ""}
<td valign="middle" style="font-size:18px;line-height:24px;font-weight:700;color:${TINTA};">${seguro(nombre)}</td>
</tr></table></td>`;
}

export function armarCorreo(contenido: Contenido): CorreoArmado {
  const { marca, previa, titulo, parrafos = [], destacado, grupos = [], lista, boton, cierre = [] } = contenido;
  const datos = conValor(contenido.datos);
  const secciones = grupos.map((grupo) => ({ titulo: grupo.titulo, filas: conValor(grupo.filas) })).filter(({ filas }) => filas.length);
  const contacto = [marca?.telefono, marca?.correo].filter((dato): dato is string => Boolean(dato?.trim()));
  const enlace = boton && escaparHtml(boton.enlace);

  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${seguro(titulo)}</title>
<style>@media (max-width:480px){.lado{padding-left:20px!important;padding-right:20px!important}.titulo{font-size:22px!important;line-height:28px!important}}</style></head>
<body style="margin:0;padding:0;background:#eef3f6;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${seguro(previa)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table ${TABLA} bgcolor="#eef3f6" style="background:#eef3f6;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;text-align:left;${LETRA}color:#0f172a;">
<tr>${encabezado(marca)}</tr>
<tr><td class="lado" style="padding:28px 32px 14px;font-size:16px;line-height:25px;">
<h1 class="titulo" style="margin:0 0 14px;font-size:25px;line-height:32px;font-weight:700;color:${TINTA};">${seguro(titulo)}</h1>
${parrafos.map(parrafo).join("")}
${destacado ? `<table ${TABLA} style="margin:6px 0 20px;"><tr><td bgcolor="#e6f7fa" style="padding:16px 20px;background:#e6f7fa;border-radius:10px;color:${TINTA};">
<div style="font-size:22px;line-height:29px;font-weight:700;">${seguro(destacado.valor)}</div>
${destacado.detalle ? `<div style="margin-top:2px;font-size:16px;line-height:24px;">${seguro(destacado.detalle)}</div>` : ""}
</td></tr></table>` : ""}
${tabla(datos)}
${secciones.map((grupo) => subtitulo(grupo.titulo) + tabla(grupo.filas)).join("")}
${lista?.items.length ? listado(lista) : ""}
${boton ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 22px;"><tr><td bgcolor="#0e7490" style="background:#0e7490;border-radius:8px;"><a href="${enlace}" style="display:inline-block;padding:13px 22px;font-size:16px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;">${seguro(boton.texto)}</a></td></tr></table>` : ""}
${cierre.map(parrafo).join("")}
</td></tr>
<tr><td class="lado" style="padding:18px 32px 24px;border-top:1px solid ${LINEA};font-size:13px;line-height:20px;color:${GRIS};">
${marca ? `<strong style="color:${TINTA};">${seguro(marca.nombre)}</strong>${contacto.length ? `<br>${contacto.map(seguro).join(" &middot; ")}` : ""}<br>Enviado con ${PLATAFORMA}` : `${PLATAFORMA}, el sistema para tu clínica`}
</td></tr></table>
</td></tr></table></body></html>`;

  const lineas = (filas: [string, string][]) => filas.map(([nombre, valor]) => `${nombre}: ${valor}`).join("\n");
  const text = [
    titulo,
    ...parrafos,
    destacado && [destacado.valor, destacado.detalle].filter(Boolean).join("\n"),
    lineas(datos),
    ...secciones.map((grupo) => `${grupo.titulo}\n${lineas(grupo.filas)}`),
    lista?.items.length &&
      [lista.titulo, ...lista.items.map(({ texto, valor }, i) => `${lista.numerada ? `${i + 1}.` : "-"} ${texto}${valor ? `: ${valor}` : ""}`), lista.total && `${lista.total.texto}: ${lista.total.valor}`].filter(Boolean).join("\n"),
    boton && `${boton.texto}: ${boton.enlace}`,
    ...cierre,
    [marca?.nombre ?? PLATAFORMA, ...contacto].join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");

  return { html, text };
}
