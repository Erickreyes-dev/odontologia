"use client";

import { requestTenantAppointmentAction, type TenantAppointmentFormState } from "@/app/(public)/actions";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { format } from "date-fns";
import { enUS, es } from "date-fns/locale";
import { startTransition, useActionState, useEffect, useMemo, useRef, useState, type FormEvent } from "react";

const initialState: TenantAppointmentFormState = {
  status: "idle",
  message: "",
};

const TEXT = {
  es: {
    pickDay: "Elige un día",
    change: "Cambiar día",
    name: "Nombre completo",
    phone: "Teléfono",
    email: "Correo",
    reason: "Motivo de la cita",
    reasonHint: "Por ejemplo: limpieza, dolor en una muela",
    send: "Solicitar cita",
    sending: "Enviando solicitud...",
    sentTitle: "Solicitud enviada",
    sentBody: null,
    errorBody: null,
    another: "Solicitar otra cita",
  },
  en: {
    pickDay: "Pick a day",
    change: "Change day",
    name: "Full name",
    phone: "Phone",
    email: "Email",
    reason: "Reason for the visit",
    reasonHint: "For example: cleaning, toothache",
    send: "Request appointment",
    sending: "Sending request...",
    sentTitle: "Request sent",
    // Los mensajes del servidor están en español.
    sentBody: "The clinic will contact you soon to confirm.",
    errorBody: "We could not send the request. Check your details and try again.",
    another: "Request another appointment",
  },
} as const;

const actionClass =
  "inline-flex h-12 w-full items-center justify-center rounded-lg bg-cyan-700 px-6 font-medium text-white transition-colors hover:bg-cyan-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 disabled:opacity-60 dark:bg-cyan-400 dark:text-slate-950 dark:hover:bg-cyan-300";
const inputClass = "h-11 border-foreground/25 text-base focus-visible:ring-2 focus-visible:ring-cyan-600 md:text-base dark:border-foreground/25 dark:focus-visible:ring-cyan-400";

/** `closedWeekdays` usa la numeración de Date.getDay(): 0 es domingo. */
export function TenantAppointmentForm({ lang = "es", closedWeekdays = [] }: { lang?: "es" | "en"; closedWeekdays?: number[] }) {
  const text = TEXT[lang];
  const locale = lang === "en" ? enUS : es;
  const nameRef = useRef<HTMLInputElement>(null);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [sent, setSent] = useState(false);
  const [state, formAction, pending] = useActionState(requestTenantAppointmentAction, initialState);

  const minDate = useMemo(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    return date;
  }, []);

  useEffect(() => {
    if (state.status === "success") setSent(true);
  }, [state]);

  useEffect(() => {
    if (selectedDate) nameRef.current?.focus({ preventScroll: true });
  }, [selectedDate]);

  // Se envía a mano para que React no vacíe los campos cuando el servidor devuelve un error.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  };

  if (sent) {
    return (
      <div role="status" className="py-6">
        <p className="text-2xl font-semibold">{text.sentTitle}</p>
        <p className="mt-2 text-muted-foreground">{text.sentBody ?? state.message}</p>
        <button
          type="button"
          onClick={() => {
            setSent(false);
            setSelectedDate(undefined);
          }}
          className="mt-6 font-medium text-cyan-700 underline-offset-4 hover:underline dark:text-cyan-300"
        >
          {text.another}
        </button>
      </div>
    );
  }

  if (!selectedDate) {
    return (
      <div>
        <p className="mb-3 text-muted-foreground">{text.pickDay}</p>
        <Calendar
          mode="single"
          locale={locale}
          selected={selectedDate}
          onSelect={setSelectedDate}
          disabled={(date) => date < minDate || closedWeekdays.includes(date.getDay())}
          captionLayout="label"
          startMonth={minDate}
          showOutsideDays={false}
          className="w-full bg-transparent p-0 [--cell-size:2.2rem] min-[380px]:[--cell-size:2.75rem]"
        />
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <input type="hidden" name="appointmentDate" value={format(selectedDate, "yyyy-MM-dd")} />

      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-4">
        <p className="text-lg font-semibold first-letter:uppercase">
          {format(selectedDate, lang === "en" ? "EEEE, MMMM d" : "EEEE d 'de' MMMM", { locale })}
        </p>
        <button type="button" onClick={() => setSelectedDate(undefined)} className="text-cyan-700 underline-offset-4 hover:underline dark:text-cyan-300">
          {text.change}
        </button>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="name">{text.name}</Label>
        <Input ref={nameRef} id="name" name="name" required minLength={3} autoComplete="name" className={inputClass} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="phone">{text.phone}</Label>
          <Input id="phone" name="phone" type="tel" required minLength={7} autoComplete="tel" className={inputClass} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">{text.email}</Label>
          <Input id="email" name="email" type="email" required autoComplete="email" className={inputClass} />
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="reason">{text.reason}</Label>
        <Textarea id="reason" name="reason" required minLength={5} placeholder={text.reasonHint} rows={3} className={`${inputClass} h-auto`} />
      </div>

      {state.status === "error" && state.message ? (
        <p role="alert" className="text-red-700 dark:text-red-400">
          {text.errorBody ?? state.message}
        </p>
      ) : null}

      <button type="submit" disabled={pending} className={actionClass}>
        {pending ? text.sending : text.send}
      </button>
    </form>
  );
}
