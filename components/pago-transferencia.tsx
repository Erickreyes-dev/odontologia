"use client";

import { Check, Copy, FileCheck2, Upload } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAXIMO_COMPROBANTE, montoEnCuenta, textoMonto, TIPOS_COMPROBANTE, TIPOS_DE_CUENTA, type CuentaParaPagar, type DatosTransferencia } from "@/lib/bancos";
import type { Locale } from "@/lib/i18n/translations";
import { cn } from "@/lib/utils";

const TEXTOS = {
  es: {
    banco: "¿A qué banco vas a transferir?",
    transfiere: "Transfiere exactamente",
    equivale: (dolares: string, tasa: string) => `${dolares} a L ${tasa} por dólar`,
    cuenta: "Número de cuenta",
    titular: "A nombre de",
    tipos: TIPOS_DE_CUENTA,
    copiar: "Copiar",
    copiado: "Copiado",
    referencia: "Número de referencia",
    ayuda: "Aparece en el comprobante de tu banco. Escríbelo después de transferir.",
    falta: "Escribe el número de referencia de tu comprobante",
    comprobante: "Comprobante",
    elegir: "Adjuntar foto o PDF",
    cambiar: "Cambiar",
    ayudaArchivo: "Una captura de pantalla, una foto o el PDF del banco. Solo lo ve quien revisa tu pago.",
    faltaArchivo: "Adjunta el comprobante de tu transferencia",
    tipoArchivo: "Elige una foto (JPG, PNG o WEBP) o un PDF",
    pesaArchivo: "El archivo pesa más de 5 MB. Prueba con una captura de pantalla",
    plazo: "Revisamos la transferencia en 1 a 2 días hábiles (de lunes a viernes, sin feriados). Tu plan se activa al confirmarla y te avisamos por correo.",
    enviar: "Ya transferí",
    enviando: "Enviando…",
    volver: "Volver",
  },
  en: {
    banco: "Which bank will you transfer to?",
    transfiere: "Transfer exactly",
    equivale: (dolares: string, tasa: string) => `${dolares} at L ${tasa} per dollar`,
    cuenta: "Account number",
    titular: "Account holder",
    tipos: { ahorros: "Savings account", cheques: "Checking account" },
    copiar: "Copy",
    copiado: "Copied",
    referencia: "Reference number",
    ayuda: "It's on your bank's receipt. Enter it after you transfer.",
    falta: "Enter the reference number on your receipt",
    comprobante: "Receipt",
    elegir: "Attach a photo or PDF",
    cambiar: "Change",
    ayudaArchivo: "A screenshot, a photo or the bank's PDF. Only the person reviewing your payment sees it.",
    faltaArchivo: "Attach the receipt for your transfer",
    tipoArchivo: "Choose a photo (JPG, PNG or WEBP) or a PDF",
    pesaArchivo: "The file is over 5 MB. Try a screenshot instead",
    plazo: "We review the transfer in 1 to 2 business days (Monday to Friday, except holidays). Your plan starts once it's confirmed and we'll email you.",
    enviar: "I've transferred",
    enviando: "Sending…",
    volver: "Back",
  },
};

/** Las fotos del teléfono pesan mucho: se achican antes de enviarlas. Si no se puede, va la original. */
async function aligerar(archivo: File): Promise<File> {
  if (!archivo.type.startsWith("image/") || archivo.size < 900 * 1024) return archivo;
  try {
    const foto = await createImageBitmap(archivo);
    const escala = Math.min(1, 1800 / Math.max(foto.width, foto.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(foto.width * escala);
    lienzo.height = Math.round(foto.height * escala);
    const dibujo = lienzo.getContext("2d");
    if (!dibujo) return archivo;
    dibujo.fillStyle = "#ffffff";
    dibujo.fillRect(0, 0, lienzo.width, lienzo.height);
    dibujo.drawImage(foto, 0, 0, lienzo.width, lienzo.height);
    foto.close();
    const liviana = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, "image/jpeg", 0.82));
    return liviana && liviana.size < archivo.size ? new File([liviana], "comprobante.jpg", { type: "image/jpeg" }) : archivo;
  } catch {
    return archivo;
  }
}

type Props = {
  cuentas: CuentaParaPagar[];
  dolares: number;
  lang?: Locale;
  ocupado: boolean;
  onEnviar: (datos: DatosTransferencia) => void;
  onVolver: () => void;
};

/** A dónde transferir, cuánto, y el número con el que después se busca el pago en el banco. */
export function PagoTransferencia({ cuentas, dolares, lang = "es", ocupado, onEnviar, onVolver }: Props) {
  const t = TEXTOS[lang];
  const [elegida, setElegida] = useState(cuentas[0]?.id);
  const [referencia, setReferencia] = useState("");
  const [falta, setFalta] = useState(false);
  const [copiado, setCopiado] = useState("");
  const [comprobante, setComprobante] = useState<{ nombre: string; archivo: File } | null>(null);
  const [errorArchivo, setErrorArchivo] = useState("");
  const selector = useRef<HTMLInputElement>(null);
  const campoReferencia = useRef<HTMLInputElement>(null);
  const cuenta = cuentas.find((item) => item.id === elegida) ?? cuentas[0];
  if (!cuenta) return null;

  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(texto);
    } catch {
      // Sin permiso para copiar, el número sigue a la vista para seleccionarlo.
    }
  };
  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    const sinReferencia = referencia.trim().length < 4;
    setFalta(sinReferencia);
    if (!comprobante) setErrorArchivo((anterior) => anterior || t.faltaArchivo);
    if (sinReferencia) return campoReferencia.current?.focus();
    if (!comprobante) return selector.current?.focus();
    onEnviar({ cuentaId: cuenta.id, referencia, comprobante: comprobante.archivo });
  };
  const elegirArchivo = async (elegido: File | undefined) => {
    if (!elegido) return;
    setComprobante(null);
    if (!TIPOS_COMPROBANTE.includes(elegido.type)) return setErrorArchivo(t.tipoArchivo);
    const archivo = await aligerar(elegido);
    if (archivo.size > MAXIMO_COMPROBANTE) return setErrorArchivo(t.pesaArchivo);
    setErrorArchivo("");
    setComprobante({ nombre: elegido.name, archivo });
  };

  return (
    <form onSubmit={enviar} noValidate className="max-w-md space-y-5">
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">{t.banco}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {cuentas.map((item) => (
            <label
              key={item.id}
              className="flex min-h-11 cursor-pointer flex-col justify-center rounded-lg border bg-background px-4 py-2 hover:border-cyan-700 has-[:checked]:border-cyan-700 has-[:checked]:bg-cyan-50 has-[:checked]:ring-1 has-[:checked]:ring-cyan-700 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cyan-600 dark:has-[:checked]:border-cyan-400 dark:has-[:checked]:bg-cyan-950/50"
            >
              <input type="radio" name="cuenta-destino" className="sr-only" checked={item.id === cuenta.id} onChange={() => setElegida(item.id)} disabled={ocupado} />
              <span data-no-auto-translate="true" className="font-medium">{item.banco}</span>
              <span className="text-sm text-muted-foreground">{t.tipos[item.tipo] ?? item.tipo}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <dl className="divide-y rounded-lg border">
        <div className="px-4 py-3">
          <dt className="text-sm text-muted-foreground">{t.transfiere}</dt>
          <dd className="font-[family-name:var(--font-landing)] text-2xl font-semibold tabular-nums">{textoMonto(montoEnCuenta(dolares, cuenta), cuenta.moneda)}</dd>
          {cuenta.moneda === "HNL" ? <dd className="text-sm text-muted-foreground">{t.equivale(textoMonto(dolares, "USD"), (cuenta.tasa ?? 0).toFixed(2))}</dd> : null}
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <dt className="text-sm text-muted-foreground">{t.cuenta}</dt>
            <dd data-no-auto-translate="true" className="break-all text-lg font-medium tabular-nums">{cuenta.numero}</dd>
          </div>
          <Button type="button" variant="outline" className="h-11 shrink-0" onClick={() => copiar(cuenta.numero)}>
            {copiado === cuenta.numero ? <Check aria-hidden /> : <Copy aria-hidden />}
            <span aria-live="polite">{copiado === cuenta.numero ? t.copiado : t.copiar}</span>
          </Button>
        </div>
        <div className="px-4 py-3">
          <dt className="text-sm text-muted-foreground">{t.titular}</dt>
          <dd data-no-auto-translate="true" className="break-words font-medium">{cuenta.titular}</dd>
        </div>
      </dl>

      <div className="space-y-1.5">
        <Label htmlFor="transferencia-referencia">{t.referencia}</Label>
        <Input
          ref={campoReferencia}
          id="transferencia-referencia"
          className="h-11"
          value={referencia}
          maxLength={40}
          autoComplete="off"
          disabled={ocupado}
          aria-invalid={falta}
          aria-describedby="transferencia-ayuda"
          onChange={(evento) => {
            setFalta(false);
            setReferencia(evento.target.value);
          }}
        />
        <p id="transferencia-ayuda" className={cn("text-sm", falta ? "font-medium text-red-700 dark:text-red-400" : "text-muted-foreground")}>{falta ? t.falta : t.ayuda}</p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="transferencia-comprobante">{t.comprobante}</Label>
        <label
          className={cn(
            "flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border bg-background px-4 py-2 hover:border-cyan-700 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cyan-600",
            errorArchivo ? "border-red-600 dark:border-red-500" : comprobante ? "border-cyan-700 dark:border-cyan-400" : "border-dashed border-slate-400 dark:border-slate-600",
          )}
        >
          <input
            ref={selector}
            id="transferencia-comprobante"
            type="file"
            accept={TIPOS_COMPROBANTE.join(",")}
            className="sr-only"
            disabled={ocupado}
            aria-invalid={Boolean(errorArchivo)}
            aria-describedby="transferencia-comprobante-ayuda"
            onChange={(evento) => {
              const elegido = evento.target.files?.[0];
              evento.target.value = "";
              void elegirArchivo(elegido);
            }}
          />
          {comprobante ? <FileCheck2 className="size-5 shrink-0 text-cyan-700 dark:text-cyan-300" aria-hidden /> : <Upload className="size-5 shrink-0 text-muted-foreground" aria-hidden />}
          <span data-no-auto-translate="true" className="min-w-0 flex-1 truncate font-medium">{comprobante?.nombre ?? t.elegir}</span>
          {comprobante ? <span className="shrink-0 text-sm font-medium text-cyan-800 dark:text-cyan-300">{t.cambiar}</span> : null}
        </label>
        <p id="transferencia-comprobante-ayuda" aria-live="polite" className={cn("text-sm", errorArchivo ? "font-medium text-red-700 dark:text-red-400" : "text-muted-foreground")}>{errorArchivo || t.ayudaArchivo}</p>
      </div>

      <p className="text-sm">{t.plazo}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="brand" className="h-11 flex-1 px-6 text-[15px] sm:flex-none" disabled={ocupado}>{ocupado ? t.enviando : t.enviar}</Button>
        <Button type="button" variant="ghost" className="h-11 px-4 text-[15px]" disabled={ocupado} onClick={onVolver}>{t.volver}</Button>
      </div>
    </form>
  );
}
