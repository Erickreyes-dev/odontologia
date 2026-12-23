"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { BadgeCheck, BookOpen, ChevronsUpDown, Globe, SunMoon, User } from "lucide-react";

import { useI18n } from "@/components/i18n/i18n-provider";
import LogoutButton from "@/components/signOut";
import { AppHelpGuide } from "@/components/tour/app-help-guide";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { SUPPORTED_LOCALES, type Locale } from "@/lib/i18n/translations";

const TEMAS = ["light", "dark", "system"] as const;

export function NavUser({
  usuario,
  packageName,
  canSeeBilling,
}: {
  usuario: { User: string; Rol: string };
  packageName: string;
  canSeeBilling: boolean;
}) {
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const [guideOpen, setGuideOpen] = useState(false);
  // El tema solo se conoce en el navegador.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const paquete = (
    <>
      <BadgeCheck aria-hidden />
      <span className="min-w-0">
        <span className="block text-xs text-muted-foreground">{t("nav.package")}</span>
        <span className="block truncate">{packageName}</span>
      </span>
    </>
  );

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              aria-label={t("nav.account", { name: usuario.User })}
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Avatar className="h-8 w-8 rounded-lg">
                <AvatarFallback className="rounded-lg bg-sidebar-accent font-semibold text-white">
                  {usuario.User.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight" data-no-auto-translate="true">
                <span className="truncate font-semibold text-white">{usuario.User}</span>
                <span className="truncate text-xs">{usuario.Rol}</span>
              </div>
              <ChevronsUpDown className="ml-auto size-4" aria-hidden />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-[--radix-dropdown-menu-trigger-width] min-w-60 rounded-lg" align="start" side="top" sideOffset={6}>
            <DropdownMenuItem asChild>
              <Link href="/profile">
                <User aria-hidden />
                {t("nav.profile")}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setGuideOpen(true)}>
              <BookOpen aria-hidden />
              {t("nav.guide")}
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <SunMoon aria-hidden />
                {t("nav.theme")}
              </DropdownMenuSubTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup value={mounted ? theme : undefined} onValueChange={setTheme}>
                    {TEMAS.map((tema) => (
                      <DropdownMenuRadioItem key={tema} value={tema}>
                        {t(`nav.theme.${tema}`)}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Globe aria-hidden />
                {t("language.label")}
              </DropdownMenuSubTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup value={locale} onValueChange={(value) => setLocale(value as Locale)}>
                    {SUPPORTED_LOCALES.map((item) => (
                      <DropdownMenuRadioItem key={item} value={item}>
                        {t(`language.${item}`)}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>

            <DropdownMenuSeparator />

            {canSeeBilling ? (
              <DropdownMenuItem asChild>
                <Link href="/billing">{paquete}</Link>
              </DropdownMenuItem>
            ) : (
              <div className="flex items-center gap-2 px-2 py-1.5 text-sm [&>svg]:size-4 [&>svg]:shrink-0">{paquete}</div>
            )}

            <DropdownMenuSeparator />

            <DropdownMenuItem>
              <LogoutButton />
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <AppHelpGuide open={guideOpen} onOpenChange={setGuideOpen} />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
