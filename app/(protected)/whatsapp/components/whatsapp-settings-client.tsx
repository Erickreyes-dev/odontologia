"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CheckCircle2, Loader2, MessageCircle, PlugZap, Send, Unplug, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { completeWhatsappEmbeddedSignup, disconnectWhatsappConnection, sendWhatsappTestMessage } from "../actions";

type FacebookLoginResponse = {
  authResponse?: { code?: string };
  status?: string;
};

type FacebookSdk = {
  init: (options: { appId: string; cookie: boolean; xfbml: boolean; version: string }) => void;
  login: (
    callback: (response: FacebookLoginResponse) => void,
    options: { config_id: string; response_type: string; override_default_response_type: boolean; extras: Record<string, unknown> }
  ) => void;
};

declare global {
  interface Window {
    fbAsyncInit?: () => void;
    FB?: FacebookSdk;
  }
}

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
  graphVersion: string;
  connection: WhatsappConnectionView | null;
};

export function WhatsappSettingsClient({ appId, configId, graphVersion, connection }: Props) {
  const [isPending, startTransition] = useTransition();
  const [sdkReady, setSdkReady] = useState(false);
  const [testPhone, setTestPhone] = useState("");
  const [testMessage, setTestMessage] = useState("Mensaje de prueba desde MedisoftCore.");

  const isConfigured = useMemo(() => Boolean(appId && configId), [appId, configId]);

  useEffect(() => {
    if (!isConfigured || window.FB) {
      setSdkReady(Boolean(window.FB));
      return;
    }

    window.fbAsyncInit = () => {
      window.FB?.init({ appId, cookie: true, xfbml: true, version: graphVersion });
      setSdkReady(true);
    };

    const script = document.createElement("script");
    script.id = "facebook-jssdk";
    script.src = "https://connect.facebook.net/es_LA/sdk.js";
    script.async = true;
    script.defer = true;
    document.body.appendChild(script);
  }, [appId, graphVersion, isConfigured]);

  // Se usan refs (no estado) porque el callback de FB.login y el evento postMessage llegan en
  // momentos distintos y el callback quedaría con un valor viejo del estado.
  const sessionInfoRef = useRef<Record<string, unknown> | null>(null);
  const codeRef = useRef<string | null>(null);
  const submittedRef = useRef(false);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const submitSignup = useCallback(() => {
    const code = codeRef.current;
    if (!code || submittedRef.current) return;
    submittedRef.current = true;
    if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current);

    const payload = {
      ...(sessionInfoRef.current ?? {}),
      code,
      pageUrl: `${window.location.origin}${window.location.pathname}`,
    };
    startTransition(async () => {
      const result = await completeWhatsappEmbeddedSignup(payload);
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
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      let hostname = "";
      try {
        hostname = new URL(event.origin).hostname;
      } catch {
        return;
      }
      if (hostname !== "facebook.com" && !hostname.endsWith(".facebook.com")) return;
      if (typeof event.data !== "string") return;

      let payload: { type?: string; event?: string; data?: Record<string, unknown> };
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }
      if (payload.type !== "WA_EMBEDDED_SIGNUP") return;

      const eventName = payload.event ?? "";
      if (eventName.startsWith("FINISH")) {
        sessionInfoRef.current = payload.data ?? null;
        submitSignup();
      } else if (eventName === "CANCEL") {
        const step = typeof payload.data?.current_step === "string" ? ` (paso: ${payload.data.current_step})` : "";
        toast.info(`Se canceló la conexión con Meta${step}. No se guardó ninguna conexión.`);
      } else if (eventName === "ERROR") {
        const message = typeof payload.data?.error_message === "string" ? payload.data.error_message : undefined;
        toast.error("Meta reportó un error en el registro", { description: message });
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current);
    };
  }, [submitSignup]);

  const connect = () => {
    if (!window.FB) {
      toast.error("El SDK de Meta aún no está listo.");
      return;
    }

    sessionInfoRef.current = null;
    codeRef.current = null;
    submittedRef.current = false;

    window.FB.login(
      (response) => {
        if (!response.authResponse?.code) {
          toast.info("Se canceló el inicio de sesión de Meta. No se guardó ninguna conexión.");
          return;
        }

        codeRef.current = response.authResponse.code;
        if (sessionInfoRef.current) {
          submitSignup();
          return;
        }
        // Si el evento FINISH no llega, el servidor resuelve la WABA/número con el token del cliente.
        fallbackTimerRef.current = setTimeout(submitSignup, 5000);
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        // Embedded Signup v4 (v2/v3 deprecados por Meta desde el 15/10/2026).
        extras: { setup: {} },
      }
    );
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
            <Button onClick={connect} disabled={!isConfigured || !sdkReady || isPending}>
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
