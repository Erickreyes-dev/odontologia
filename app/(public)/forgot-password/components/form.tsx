"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/lib/i18n/translations";
import { CampoClave } from "../../components/acceso/campo";
import { textosAcceso } from "../../components/acceso/textos";
import { resetPassword } from "../actions";

export default function ResetPasswordForm({ token, lang }: { token: string; lang: Locale }) {
  const t = textosAcceso[lang];
  const router = useRouter();
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string>();
  const [pendiente, startTransition] = useTransition();

  const guardar = (evento: FormEvent) => {
    evento.preventDefault();
    if (clave.length < 8) return setError(t.nueva.corta);
    setError(undefined);
    startTransition(async () => {
      try {
        const respuesta = await resetPassword(token, clave);
        if (!respuesta.success) return setError(respuesta.error);
        toast.success(t.nueva.guardada);
        router.push("/login");
      } catch {
        setError(t.registro.sinConexion);
      }
    });
  };

  return (
    <form onSubmit={guardar} noValidate className="mt-7 space-y-5">
      <CampoClave
        name="nueva"
        etiqueta={t.nueva.contrasena}
        ayuda={t.nueva.minimo}
        error={error}
        value={clave}
        onChange={(evento) => setClave(evento.target.value)}
        autoComplete="new-password"
        autoFocus
        disabled={pendiente}
        textos={t.entrar}
      />
      <Button type="submit" variant="brand" disabled={pendiente} className="h-11 w-full text-[15px]">
        {pendiente ? t.nueva.guardando : t.nueva.boton}
      </Button>
    </form>
  );
}
