"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { prepararMensajeWhatsappWeb, registrarEnvioWhatsappWeb } from "@/app/(protected)/whatsapp/web-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { TipoMensajeWhatsapp } from "@/lib/whatsapp-web";

type Contexto = {
  /** Muestra el mensaje sugerido para editarlo y abrirlo en WhatsApp. */
  abrirWhatsapp: (tipo: TipoMensajeWhatsapp, id: string | undefined) => void;
  /** La clínica tiene conectada la API de Meta, que envía sin abrir WhatsApp Web. */
  apiConectada: boolean;
};

type Mensaje = Extract<Awaited<ReturnType<typeof prepararMensajeWhatsappWeb>>, { ok: true }>;

const WhatsappWebContext = createContext<Contexto>({ abrirWhatsapp: () => {}, apiConectada: false });

export const useWhatsappWeb = () => useContext(WhatsappWebContext);

function urlDelChat(telefono: string, texto: string) {
  const mensaje = encodeURIComponent(texto);
  // WhatsApp Web no funciona en el celular: ahí el enlace abre la aplicación.
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    ? `https://wa.me/${telefono}?text=${mensaje}`
    : `https://web.whatsapp.com/send?phone=${telefono}&text=${mensaje}`;
}

export function WhatsappWebProvider({ apiConectada, children }: { apiConectada: boolean; children: ReactNode }) {
  const [destino, setDestino] = useState<{ tipo: TipoMensajeWhatsapp; id: string } | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const solicitud = useRef(0);

  const abrirWhatsapp = useCallback(async (tipo: TipoMensajeWhatsapp, id: string | undefined) => {
    if (!id) return;
    const actual = ++solicitud.current;
    setDestino({ tipo, id });
    setMensaje(null);
    setError(null);
    // Si se abre mientras el menú de acciones todavía se cierra, la página queda sin responder a los clics.
    setTimeout(() => setAbierto(true));

    const resultado = await prepararMensajeWhatsappWeb(tipo, id).catch(() => ({
      ok: false as const,
      error: "No se pudo preparar el mensaje. Revisa tu conexión e intenta de nuevo.",
    }));
    // Si mientras tanto se abrió otro mensaje, esta respuesta ya no corresponde.
    if (actual !== solicitud.current) return;
    if (!resultado.ok) return setError(resultado.error);
    setMensaje(resultado);
    setTexto(resultado.texto);
  }, []);

  const enviar = async () => {
    if (!destino) return;
    // La pestaña se abre antes de consultar al servidor: después, el navegador la bloquearía.
    const pestana = window.open("", "_blank");
    if (!pestana) {
      toast.error("El navegador bloqueó la ventana", { description: "Permite las ventanas emergentes de este sitio e intenta de nuevo." });
      return;
    }
    pestana.opener = null;

    setEnviando(true);
    try {
      const resultado = await registrarEnvioWhatsappWeb(destino.tipo, destino.id);
      if (!resultado.ok) {
        pestana.close();
        setError(resultado.error);
        return;
      }
      pestana.location.href = urlDelChat(resultado.telefono, texto.trim());
      setAbierto(false);
      toast.success("Chat abierto en WhatsApp", {
        description: `Presiona enviar en WhatsApp. Hoy quedan ${resultado.uso.limite - resultado.uso.usados} mensajes.`,
      });
    } catch {
      pestana.close();
      toast.error("No se pudo abrir WhatsApp", { description: "Revisa tu conexión e intenta de nuevo." });
    } finally {
      setEnviando(false);
    }
  };

  const contexto = useMemo(() => ({ abrirWhatsapp, apiConectada }), [abrirWhatsapp, apiConectada]);
  const sinCupo = mensaje !== null && mensaje.uso.usados >= mensaje.uso.limite;

  return (
    <WhatsappWebContext.Provider value={contexto}>
      {children}
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enviar por WhatsApp</DialogTitle>
            <DialogDescription>
              {mensaje ? `Para ${mensaje.nombre} (+${mensaje.telefono}). Puedes editar el mensaje antes de enviarlo.` : "Mensaje para el paciente."}
            </DialogDescription>
          </DialogHeader>

          {error ? (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          ) : mensaje ? (
            <div className="space-y-2">
              <Label htmlFor="mensaje-whatsapp">Mensaje</Label>
              <Textarea id="mensaje-whatsapp" value={texto} onChange={(event) => setTexto(event.target.value)} rows={10} maxLength={2000} />
              <p className={sinCupo ? "text-sm text-destructive" : "text-xs text-muted-foreground"}>
                {sinCupo
                  ? `La clínica ya usó los ${mensaje.uso.limite} mensajes de hoy. Podrás enviar más mañana.`
                  : `${mensaje.uso.usados} de ${mensaje.uso.limite} mensajes usados hoy en la clínica.`}
              </p>
            </div>
          ) : (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Preparando mensaje" />
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setAbierto(false)}>Cerrar</Button>
            {!error && (
              <Button onClick={enviar} disabled={!mensaje || sinCupo || enviando || !texto.trim()}>
                {enviando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MessageCircle className="mr-2 h-4 w-4" />}
                Abrir WhatsApp
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </WhatsappWebContext.Provider>
  );
}

export function WhatsappButton({ tipo, id, titulo }: { tipo: TipoMensajeWhatsapp; id: string | undefined; titulo: string }) {
  const { abrirWhatsapp } = useWhatsappWeb();
  return (
    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" title={titulo} onClick={() => abrirWhatsapp(tipo, id)}>
      <MessageCircle className="h-4 w-4" />
      <span className="sr-only">{titulo}</span>
    </Button>
  );
}
