"use client";

import { createContext, useContext } from "react";
import type { TenantCurrencyDisplay } from "@/lib/currency-format";

/** La llena el layout protegido con la moneda de la clínica de la sesión. */
export const TenantCurrencyContext = createContext<TenantCurrencyDisplay>({ currency: "HNL", symbol: "L" });

export function useTenantCurrency() {
  return useContext(TenantCurrencyContext);
}
