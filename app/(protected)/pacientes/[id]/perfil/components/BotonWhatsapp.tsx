"use client";

import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWhatsappWeb } from "@/components/whatsapp-web";

export function BotonWhatsapp({ pacienteId }: { pacienteId: string }) {
  const { abrirWhatsapp } = useWhatsappWeb();
  return <Button type="button" variant="outline" onClick={() => abrirWhatsapp("paciente", pacienteId)}><MessageCircle aria-hidden />WhatsApp</Button>;
}
