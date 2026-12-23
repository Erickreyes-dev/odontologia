/** Para textos que escribe un visitante y se insertan en un correo. */
export const escaparHtml = (texto: string) =>
  texto.replace(/[&<>"']/g, (letra) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[letra] ?? letra);
