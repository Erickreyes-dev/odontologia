/** Lo que comparten la pantalla y el servidor sobre los pagos por transferencia. */
export const BANCOS = ["BAC Honduras", "Ficohsa"] as const;
export const TIPOS_DE_CUENTA = { ahorros: "Cuenta de ahorros", cheques: "Cuenta de cheques" } as const;
export const PLAZO_DE_REVISION = "1 a 2 días hábiles";

export type TipoDeCuenta = keyof typeof TIPOS_DE_CUENTA;
export type CuentaParaPagar = { id: string; banco: string; titular: string; numero: string; tipo: TipoDeCuenta; moneda: "HNL" | "USD"; tasa: number | null };
export type DatosTransferencia = { cuentaId: string; referencia: string; comprobante: File };

export const MAXIMO_COMPROBANTE = 5 * 1024 * 1024;
export const TIPOS_COMPROBANTE = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

/** Los planes cuestan en dólares: en una cuenta en lempiras se paga su equivalente. */
export const montoEnCuenta = (dolares: number, cuenta: Pick<CuentaParaPagar, "moneda" | "tasa">) =>
  Math.round(dolares * (cuenta.moneda === "HNL" ? (cuenta.tasa ?? 0) : 1) * 100) / 100;

export const textoMonto = (monto: number, moneda: string) =>
  `${moneda === "HNL" ? "L" : "US$"} ${monto.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
