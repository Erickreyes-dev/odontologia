import "server-only";

import { randomInt } from "crypto";

// Sin letras que se confundan al dictarlas o copiarlas (0/O, 1/l/I).
const LETRAS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

export const claveTemporal = (largo = 14) => Array.from({ length: largo }, () => LETRAS[randomInt(LETRAS.length)]).join("");
