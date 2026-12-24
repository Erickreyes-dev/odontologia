"use client";

import { useId, useState } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { textoDia } from "@/lib/fecha-clinica";
import { aKilos, aLibras, describirSignos, masaCorporal, unDecimal, type SignosVitales as Signos } from "@/lib/signos-vitales";
import type { Consulta } from "../schema";

export type SignosAnteriores = { dia: string; signos: Signos } | null;

const UNIDAD = "medisoft-unidad-peso";
const aNumero = (texto: unknown) => {
  const limpio = String(texto ?? "").trim().replace(",", ".");
  return limpio === "" ? null : Number(limpio);
};
const unidadGuardada = (): "kg" | "lb" => {
  try {
    return window.localStorage.getItem(UNIDAD) === "lb" ? "lb" : "kg";
  } catch {
    return "kg";
  }
};
const escribirPeso = (kilos: number | null | undefined, unidad: "kg" | "lb") => (kilos && Number.isFinite(kilos) ? unDecimal(unidad === "lb" ? aLibras(kilos) : kilos) : "");

export function SignosVitales({ form, anteriores, esBebe }: { form: UseFormReturn<Consulta>; anteriores: SignosAnteriores; esBebe: boolean }) {
  const id = useId();
  const [unidad, setUnidad] = useState(unidadGuardada);
  const [pesoKg, tallaCm] = useWatch({ control: form.control, name: ["pesoKg", "tallaCm"] });
  const [verCabeza] = useState(() => esBebe || Boolean(form.getValues("perimetroCefalicoCm")));
  const [peso, setPeso] = useState(() => escribirPeso(form.getValues("pesoKg"), unidad));
  const imc = Number.isFinite(pesoKg) && Number.isFinite(tallaCm) && Number(tallaCm) >= 20 ? masaCorporal(pesoKg, tallaCm) : null;

  const numero = (nombre: keyof Signos, etiqueta: string, unidadTexto: string) => (
    <div className="min-w-0">
      <Label htmlFor={`${id}-${nombre}`} className="block">{etiqueta}</Label>
      <div className="mt-1.5 flex items-center gap-2">
        <Input id={`${id}-${nombre}`} inputMode="decimal" autoComplete="off" className="h-10 w-20 tabular-nums" aria-invalid={Boolean(form.formState.errors[nombre])} {...form.register(nombre, { setValueAs: aNumero })} />
        <span className="text-sm text-muted-foreground">{unidadTexto}</span>
      </div>
    </div>
  );
  const cambiarUnidad = (nueva: "kg" | "lb") => {
    setUnidad(nueva);
    // El valor guardado no cambia: solo se escribe en la otra unidad.
    setPeso(escribirPeso(form.getValues("pesoKg"), nueva));
    try {
      window.localStorage.setItem(UNIDAD, nueva);
    } catch {
      // Sin almacenamiento, la unidad dura lo que dure la página.
    }
  };

  return (
    <section aria-labelledby={`${id}-titulo`} className="rounded-xl border bg-background p-4">
      <h2 id={`${id}-titulo`} className="text-base font-semibold">Signos vitales</h2>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]">
        <fieldset className="col-span-2 min-w-0 sm:col-span-1">
          <legend className="text-sm font-medium leading-none">Presión</legend>
          <div className="mt-1.5 flex items-center gap-1.5">
            <Input aria-label="Presión alta (sistólica)" placeholder="120" inputMode="numeric" autoComplete="off" className="h-10 w-16 tabular-nums" aria-invalid={Boolean(form.formState.errors.presionSistolica)} {...form.register("presionSistolica", { setValueAs: aNumero })} />
            <span aria-hidden>/</span>
            <Input aria-label="Presión baja (diastólica)" placeholder="80" inputMode="numeric" autoComplete="off" className="h-10 w-16 tabular-nums" aria-invalid={Boolean(form.formState.errors.presionDiastolica)} {...form.register("presionDiastolica", { setValueAs: aNumero })} />
          </div>
        </fieldset>
        {numero("frecuenciaCardiaca", "Pulso", "por min")}
        {numero("frecuenciaRespiratoria", "Respiraciones", "por min")}
        {numero("temperatura", "Temperatura", "°C")}
        {numero("saturacion", "Oxígeno", "%")}
        <div className="min-w-0">
          <Label htmlFor={`${id}-peso`} className="block">Peso</Label>
          <div className="mt-1.5 flex items-center gap-2">
            <Input
              id={`${id}-peso`}
              inputMode="decimal"
              autoComplete="off"
              className="h-10 w-20 tabular-nums"
              aria-invalid={Boolean(form.formState.errors.pesoKg)}
              value={peso}
              onChange={(event) => {
                setPeso(event.target.value);
                const valor = aNumero(event.target.value);
                form.setValue("pesoKg", valor !== null && unidad === "lb" ? Math.round(aKilos(valor) * 1000) / 1000 : valor, { shouldDirty: true });
              }}
            />
            <div className="w-[4.5rem] shrink-0">
              <NativeSelect aria-label="Unidad del peso" className="h-10" value={unidad} onChange={(event) => cambiarUnidad(event.target.value as "kg" | "lb")}>
                <option value="kg">kg</option>
                <option value="lb">lb</option>
              </NativeSelect>
            </div>
          </div>
        </div>
        {numero("tallaCm", "Talla", "cm")}
        {verCabeza ? numero("perimetroCefalicoCm", "Perímetro cefálico", "cm") : null}
        {imc ? (
          <div className="min-w-0">
            <p className="text-sm font-medium leading-none">Masa corporal</p>
            <p className="mt-1.5 flex h-10 items-center text-[15px] tabular-nums">{imc}</p>
          </div>
        ) : null}
      </div>
      {anteriores ? (
        <p className="mt-4 text-sm text-muted-foreground">
          La vez anterior, {textoDia(anteriores.dia, "d MMM yyyy")}: {describirSignos(anteriores.signos).map(([nombre, valor]) => `${nombre.toLowerCase().replace("imc", "IMC")} ${valor}`).join(", ")}.
        </p>
      ) : null}
    </section>
  );
}
