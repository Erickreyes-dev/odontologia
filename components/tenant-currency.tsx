"use client";

import type { ReactNode } from "react";
import { TenantCurrencyContext, useTenantCurrency } from "@/hooks/use-tenant-currency";
import { formatMoneyAmount, type TenantCurrencyDisplay } from "@/lib/currency-format";

export function TenantCurrencyProvider({ currency, children }: { currency: TenantCurrencyDisplay; children: ReactNode }) {
  return <TenantCurrencyContext.Provider value={currency}>{children}</TenantCurrencyContext.Provider>;
}

/** Monto con la moneda de la clínica. */
export function Money({ value }: { value: number }) {
  return <>{formatMoneyAmount(value, useTenantCurrency())}</>;
}

export function CurrencySymbol() {
  return <>{useTenantCurrency().symbol}</>;
}
