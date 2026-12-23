import "server-only";
import { cookies } from "next/headers";
import { type Locale, translate } from "./translations";
import { LANGUAGE_COOKIE_NAME, normalizeLocale } from "./shared";

export async function getLocaleFromCookieStore(): Promise<Locale> {
  const cookieValue = (await cookies()).get(LANGUAGE_COOKIE_NAME)?.value;
  return normalizeLocale(cookieValue);
}

export async function getServerTranslator() {
  const locale = await getLocaleFromCookieStore();

  return {
    locale,
    t: (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars),
  };
}
