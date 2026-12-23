/** Montos de ejemplo de la landing, en lempiras. Los paquetes van aparte: se cobran en dólares por PayPal. */
export const lempiras = (value: number) => `${value < 0 ? "−" : ""}L ${Math.abs(Math.round(value)).toLocaleString("en-US")}`;
