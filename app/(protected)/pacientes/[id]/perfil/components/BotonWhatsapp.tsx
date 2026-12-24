"use client";

import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWhatsappWeb } from "@/components/whatsapp-web";

/** Con `controlId`, el mensaje ya invita a agendar el control. */
export function BotonWhatsapp({ pacienteId, controlId }: { pacienteId: string; controlId?: string }) {
  const { abrirWhatsapp } = useWhatsappWeb();
  return <Button type="button" variant="outline" onClick={() => (controlId ? abrirWhatsapp("control", controlId) : abrirWhatsapp("paciente", pacienteId))}><MessageCircle aria-hidden />WhatsApp</Button>;
}
