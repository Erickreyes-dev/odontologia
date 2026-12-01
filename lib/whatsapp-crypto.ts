import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

const PREFIX = "v1";

/**
 * Clave para cifrar tokens/PIN de WhatsApp en la base de datos.
 * Usa WHATSAPP_TOKEN_ENCRYPTION_KEY; si no existe, deriva una clave de META_APP_SECRET
 * para no romper despliegues existentes (si rotas el app secret, los tenants deberán reconectar).
 */
function getKey() {
  const material =
    process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY ||
    (process.env.META_APP_SECRET ? `whatsapp-token:${process.env.META_APP_SECRET}` : "");

  if (!material) {
    throw new Error("Configura WHATSAPP_TOKEN_ENCRYPTION_KEY para cifrar las credenciales de WhatsApp.");
  }

  return createHash("sha256").update(material).digest();
}

export function encryptSecret(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString("base64"), tag.toString("base64"), encrypted.toString("base64")].join(":");
}

export function decryptSecret(value: string | null | undefined) {
  if (!value) return null;
  const [prefix, iv, tag, data] = value.split(":");
  if (prefix !== PREFIX || !iv || !tag || !data) return null;

  try {
    const decipher = createDecipheriv("aes-256-gcm", getKey(), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch (error) {
    console.error("No se pudo descifrar la credencial de WhatsApp:", error);
    return null;
  }
}
