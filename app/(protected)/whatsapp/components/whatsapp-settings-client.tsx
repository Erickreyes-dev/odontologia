"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CheckCircle2, Loader2, MessageCircle, PlugZap, Send, Unplug, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  completeWhatsappEmbeddedSignup,
  disconnectWhatsappConnection,
  sendWhatsappTestMessage,
  startWhatsappEmbeddedSignup,
} from "../actions";

type WhatsappConnectionView = {
  businessAccountId: string;
  wabaId: string;
  phoneNumberId: string;
  displayPhone: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  messagingLimit: string | null;
  status: string;
  connectedAt: string;
  webhookSubscribed: boolean;
  phoneRegistered: boolean;
  templateStatus: string | null;
  setupError: string | null;
};

type Props = {
  appId: string;
  configId: string;
  connection: WhatsappConnectionView | null;
};

export function WhatsappSettingsClient({ appId, configId, connection }: Props) {
  const [isPending, startTransition] = useTransition();
  const [testPhone, setTestPhone] = useState("");
  const [testMessage, setTestMessage] = useState("Mensaje de prueba desde MedisoftCore.");
  const router = useRouter();
  const searchParams = useSearchParams();
  const handledCodeRef = useRef<string | null>(null);

  const isConfigured = useMemo(() => Boolean(appId && configId), [appId, configId]);

  // Meta redirige de vuelta a /whatsapp?code=...&state=... (o ?error_reason=... si se canceló).
  useEffect(() => {
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const errorReason = searchParams.get("error_reason") || searchParams.get("error");

    if (errorReason && !code) {
      const description = searchParams.get("error_description") || undefined;
      toast.info("No se completó la conexión con Meta. No se guardó ninguna conexión.", { description });
      router.replace("/whatsapp");
      return;
    }

    if (!code || handledCodeRef.current === code) return;
    handledCodeRef.current = code;

    startTransition(async () => {
      const result = await completeWhatsappEmbeddedSignup({ code, state: state ?? "" });
      router.replace("/whatsapp");
      if (!result.ok) {
        toast.error("No se pudo conectar WhatsApp", { description: result.error });
        return;
      }
      if (result.warnings.length) {
        toast.warning("WhatsApp conectado con advertencias", { description: result.warnings.join(" · ") });
      } else {
        toast.success("WhatsApp conectado correctamente.");
      }
    });
  }, [router, searchParams]);

  const connect = () => {
    startTransition(async () => {
      const result = await startWhatsappEmbeddedSignup();
      if (!result.ok) {
        toast.error("No se pudo iniciar la conexión con Meta", { description: result.error });
        return;
      }
      // Misma pestaña: Meta vuelve a redirect_uri con el code, y el code queda ligado a esa URL exacta.
      window.location.assign(result.url);
    });
  };

  const disconnect = () => {
    startTransition(async () => {
      const result = await disconnectWhatsappConnection();
      if (result.ok) toast.success("Conexión de WhatsApp desactivada.");
      else toast.error("No se pudo desconectar WhatsApp", { description: result.error });
    });
  };

  const sendTest = () => {
    startTransition(async () => {
      const result = await sendWhatsappTestMessage({ to: testPhone, message: testMessage });
      if (result.success) {
        if (result.warning) toast.warning("Mensaje enviado con advertencia", { description: result.warning });
        else toast.success("Mensaje de prueba enviado por WhatsApp.");
        return;
      }
      toast.error("No se pudo enviar el WhatsApp", { description: result.error });
    });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><MessageCircle className="h-5 w-5 text-emerald-600" /> Conectar WhatsApp Business</CardTitle>
          <CardDescription>El administrador de la clínica autoriza tu app de Meta y el sistema guarda el WABA ID y Phone Number ID automáticamente.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!isConfigured ? (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Faltan variables públicas de Meta</AlertTitle>
              <AlertDescription>Configura NEXT_PUBLIC_META_APP_ID y NEXT_PUBLIC_META_WHATSAPP_CONFIG_ID para habilitar el botón.</AlertDescription>
            </Alert>
          ) : null}

          <div className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
            <ol className="list-decimal space-y-2 pl-4">
              <li>La clínica hace clic en <strong>Conectar WhatsApp</strong>.</li>
              <li>Meta abre Embedded Signup para iniciar sesión, escoger empresa y seleccionar número.</li>
              <li>El backend valida la respuesta, consulta Graph API y persiste la conexión por tenant.</li>
            </ol>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={connect} disabled={!isConfigured || isPending}>
              {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />}
              Conectar WhatsApp
            </Button>
            {connection?.status === "connected" ? (
              <Button variant="outline" onClick={disconnect} disabled={isPending}>
                <Unplug className="mr-2 h-4 w-4" /> Desconectar
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Estado de conexión</CardTitle>
          <CardDescription>Datos guardados para enviar mensajes con WhatsApp Cloud API.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {connection ? (
            <>
              <Badge className="bg-emerald-600"><CheckCircle2 className="mr-1 h-3 w-3" /> {connection.status}</Badge>
              <Info label="Nombre verificado" value={connection.verifiedName} />
              <Info label="Teléfono" value={connection.displayPhone} />
              <Info label="Phone Number ID" value={connection.phoneNumberId} />
              <Info label="WABA ID" value={connection.wabaId} />
              <Info label="Business ID" value={connection.businessAccountId} />
              <Info label="Calidad" value={connection.qualityRating} />
              <Info label="Límite" value={connection.messagingLimit} />
              <Info label="Webhooks" value={connection.webhookSubscribed ? "Suscritos" : "Pendiente"} />
              <Info label="Número registrado en Cloud API" value={connection.phoneRegistered ? "Sí" : "Pendiente"} />
              <Info label="Plantilla de notificaciones" value={connection.templateStatus ?? "Pendiente"} />
              {connection.setupError ? (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Pasos pendientes en Meta</AlertTitle>
                  <AlertDescription className="whitespace-pre-line">{connection.setupError}</AlertDescription>
                </Alert>
              ) : null}
            </>
          ) : (
            <p className="text-muted-foreground">Aún no hay una cuenta de WhatsApp conectada para esta clínica.</p>
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Send className="h-5 w-5 text-emerald-600" /> Mensaje de prueba</CardTitle>
          <CardDescription>Envía un texto libre usando el Phone Number ID conectado para validar que la integración de Cloud API responde.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[260px_1fr]">
            <div className="space-y-2">
              <Label htmlFor="testPhone">Número destino</Label>
              <Input id="testPhone" value={testPhone} onChange={(event) => setTestPhone(event.target.value)} placeholder="50499999999" disabled={!connection || isPending} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="testMessage">Mensaje</Label>
              <Textarea id="testMessage" value={testMessage} onChange={(event) => setTestMessage(event.target.value)} rows={3} disabled={!connection || isPending} />
            </div>
          </div>
          <Button onClick={sendTest} disabled={!connection || isPending || !testPhone.trim() || !testMessage.trim()}>
            {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
            Enviar prueba
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="rounded-md border p-3">
      <p className="text-xs uppercase text-muted-foreground">{label}</p>
      <p className="font-medium break-all">{value || "—"}</p>
    </div>
  );
}
