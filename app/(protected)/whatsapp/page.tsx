import HeaderComponent from "@/components/HeaderComponent";
import NoAcceso from "@/components/noAccess";
import { getSessionPermisos } from "@/auth";
import { MessageCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { obtenerUsoWhatsappWeb } from "@/lib/whatsapp-web";
import { getWhatsappConnection } from "./actions";
import { WhatsappSettingsClient } from "./components/whatsapp-settings-client";

export default async function WhatsappPage() {
  const permisos = await getSessionPermisos();

  if (!permisos?.includes("editar_tenant")) {
    return <NoAcceso />;
  }

  const [connection, uso] = await Promise.all([getWhatsappConnection(), obtenerUsoWhatsappWeb()]);

  return (
    <div className="container mx-auto space-y-4 py-2">
      <HeaderComponent
        Icon={MessageCircle}
        description="Escribe a tus pacientes por WhatsApp Web o conecta la clínica con Meta para enviar mensajes automáticos."
        screenName="WhatsApp"
      />
      <Card>
        <CardHeader>
          <CardTitle>WhatsApp Web</CardTitle>
          <CardDescription>
            Disponible sin conectar Meta. En citas, cotizaciones, planes, pagos, órdenes de cobro y pacientes, elige la opción de
            WhatsApp: se abre el chat con el mensaje escrito y tú presionas enviar.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-sm font-medium">{uso.usados} de {uso.limite} mensajes usados hoy</p>
          <Progress value={(uso.usados / uso.limite) * 100} />
          <p className="text-xs text-muted-foreground">
            El límite es para toda la clínica, se reinicia a medianoche y ayuda a reducir el riesgo de que WhatsApp bloquee el número.
            Cada chat abierto cuenta como un mensaje.
          </p>
        </CardContent>
      </Card>
      <WhatsappSettingsClient
        appId={process.env.NEXT_PUBLIC_META_APP_ID || ""}
        configId={process.env.NEXT_PUBLIC_META_WHATSAPP_CONFIG_ID || ""}
        connection={connection ? {
          businessAccountId: connection.businessAccountId,
          wabaId: connection.wabaId,
          phoneNumberId: connection.phoneNumberId,
          displayPhone: connection.displayPhone,
          verifiedName: connection.verifiedName,
          qualityRating: connection.qualityRating,
          messagingLimit: connection.messagingLimit,
          status: connection.status,
          connectedAt: connection.connectedAt.toISOString(),
          webhookSubscribed: Boolean(connection.webhookSubscribedAt),
          phoneRegistered: Boolean(connection.phoneRegisteredAt),
          templateStatus: connection.templateStatus,
          setupError: connection.setupError,
        } : null}
      />
    </div>
  );
}
