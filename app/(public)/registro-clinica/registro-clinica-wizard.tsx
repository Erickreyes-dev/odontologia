"use client";

import { ArrowLeft, Check, CircleCheck, Clock, Landmark } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { PagoTransferencia } from "@/components/pago-transferencia";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import type { DatosClinica } from "@/lib/alta-clinica";
import type { CuentaParaPagar, DatosTransferencia } from "@/lib/bancos";
import { resolveCurrencyByCountry, SUPPORTED_COUNTRIES } from "@/lib/country-currency";
import type { Locale } from "@/lib/i18n/translations";
import type { PeriodoPlan } from "@/lib/precio-paquete";
import { slugDeClinica } from "@/lib/slug-clinica";
import { cn } from "@/lib/utils";
import { BotonGoogle, hayGoogle } from "../components/acceso/boton-google";
import { Campo, CampoClave, Separador } from "../components/acceso/campo";
import { Marco, tituloAcceso } from "../components/acceso/marco";
import { errorEnIdioma, textosAcceso } from "../components/acceso/textos";
import { registerTenantWithEmail, requestEmailRegistrationVerification } from "../email-onboarding/actions";
import { cuentasParaTransferir, finalizeGoogleOnboardingPayment, loginGoogleExistingTenant, registerTenantWithGoogle } from "../google-onboarding/actions";

type Plan = {
  id: string;
  nombre: string;
  descripcion: string | null;
  maxUsuarios: number;
  diasDePrueba: number;
  primerCobro: string | null;
  precios: Record<PeriodoPlan, number>;
};

type Props = {
  lang: Locale;
  dominio: string;
  planes: Plan[];
  planPedido: string | null;
  /** Correo ya confirmado con el enlace, y lo que se había elegido antes de pedirlo. */
  enlace: { token: string; correo: string; nombre: string; datos: DatosClinica | null } | null;
  errorDelEnlace: string | null;
  /** Pago del que se vuelve: la orden de PayPal o la factura cobrada con tarjeta. */
  pago: { orden: string; conTarjeta: boolean } | "cancelado" | null;
  /** Si se puede pagar con tarjeta, además de PayPal. */
  conTarjeta: boolean;
  /** Si hay cuentas bancarias donde transferir. */
  conTransferencia: boolean;
};

/** La especialidad no se supone: queda sin elegir hasta que la persona la marca. */
type Respuestas = Omit<DatosClinica, "odontologia"> & { odontologia?: boolean };

type Listo = { url: string; correo: string | null; existia: boolean };

const EQUIPOS = ["1", "2", "3-5", ">5"] as const;
/** Personas que caben en cada respuesta: la menor para avisar que un plan queda corto, la mayor para sugerir uno. */
const PERSONAS: Record<(typeof EQUIPOS)[number], [number, number]> = { "1": [1, 1], "2": [2, 2], "3-5": [3, 5], ">5": [6, 6] };
const MESES: Record<PeriodoPlan, number> = { mensual: 1, trimestral: 3, semestral: 6, anual: 12 };
const PERIODOS = Object.keys(MESES) as PeriodoPlan[];
const BORRADOR = "registro_clinica";
const GOOGLE = "registro_google";

const dolares = (monto: number) =>
  `US$${monto.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(monto) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** Correo de la cuenta elegida en Google, o null si la credencial ya venció (dura una hora). El servidor la comprueba. */
function correoDeGoogle(credencial: string): string | null {
  try {
    const datos = JSON.parse(atob(credencial.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return datos.exp * 1000 > Date.now() + 30_000 ? String(datos.email) : null;
  } catch {
    return null;
  }
}

const enlaceTexto = "rounded font-medium text-cyan-800 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 dark:text-cyan-300";
const opcion =
  "cursor-pointer rounded-lg border bg-background transition-colors hover:border-cyan-700 has-[:checked]:border-cyan-700 has-[:checked]:bg-cyan-50 has-[:checked]:ring-1 has-[:checked]:ring-cyan-700 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cyan-600 dark:hover:border-cyan-400 dark:has-[:checked]:border-cyan-400 dark:has-[:checked]:bg-cyan-950/50 dark:has-[:checked]:ring-cyan-400";

export function RegistroClinicaWizard({ lang, dominio, planes, planPedido, enlace, errorDelEnlace, pago, conTarjeta, conTransferencia }: Props) {
  const t = textosAcceso[lang].registro;
  const textos = textosAcceso[lang];
  const plan0 = planes.find((plan) => plan.id === planPedido) ?? planes[0];

  const [datos, setDatos] = useState<Respuestas>(
    enlace?.datos ?? { consultorioNombre: "", teamSize: "1", paisCodigo: "HN", packageId: plan0?.id ?? "", periodoPlan: "mensual" },
  );
  const [planElegido, setPlanElegido] = useState(Boolean(planPedido || enlace?.datos));
  const [paso, setPaso] = useState(enlace?.datos ? 3 : 1);
  const [credencial, setCredencial] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(errorDelEnlace);
  const [aviso, setAviso] = useState(pago === "cancelado" ? t.pagoCancelado : null);
  const [faltaNombre, setFaltaNombre] = useState(false);
  const [faltaEspecialidad, setFaltaEspecialidad] = useState(false);
  const [listo, setListo] = useState<Listo | null>(null);
  const [pendiente, startTransition] = useTransition();
  const titulo = useRef<HTMLHeadingElement>(null);
  const [enCamino, setEnCamino] = useState(false);
  const [cuentas, setCuentas] = useState<CuentaParaPagar[] | null>(null);
  const [enRevision, setEnRevision] = useState(false);
  const ordenConfirmada = useRef(false);
  const ocupado = useRef(false);

  const plan = planes.find((item) => item.id === datos.packageId) ?? plan0;
  const orden = pago && pago !== "cancelado" ? pago.orden : null;
  const ordenConTarjeta = Boolean(pago && pago !== "cancelado" && pago.conTarjeta);
  const correoGoogle = credencial ? correoDeGoogle(credencial) : null;
  const direccion = `${slugDeClinica(datos.consultorioNombre || t.resumen.sinNombre)}.${dominio}`;
  const cambiar = (parte: Partial<Respuestas>) => setDatos((actual) => ({ ...actual, ...parte }));

  // Lo elegido se conserva al recargar o al volver de pagar, solo en esta pestaña.
  useEffect(() => {
    const guardada = window.sessionStorage.getItem(GOOGLE);
    if (guardada && correoDeGoogle(guardada)) setCredencial(guardada);
    if (enlace?.datos) return;
    try {
      const borrador = JSON.parse(window.sessionStorage.getItem(BORRADOR) ?? "null") as { datos: Respuestas; paso: number } | null;
      if (!borrador) return;
      const vigente = planes.some((item) => item.id === borrador.datos.packageId);
      setDatos((actual) => ({ ...actual, ...borrador.datos, packageId: planPedido || !vigente ? actual.packageId : borrador.datos.packageId }));
      setPlanElegido(true);
      // Un borrador guardado antes de que se preguntara la especialidad vuelve al primer paso.
      if (!planPedido) setPaso(borrador.datos.odontologia === undefined ? 1 : borrador.paso);
    } catch {
      window.sessionStorage.removeItem(BORRADOR);
    }
    // Solo al abrir la página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (datos.consultorioNombre) window.sessionStorage.setItem(BORRADOR, JSON.stringify({ datos, paso }));
  }, [datos, paso]);

  const irA = (siguiente: number) => {
    setError(null);
    setAviso(null);
    setPaso(siguiente);
    // El foco va al título para que se anuncie el paso nuevo y el teclado siga desde ahí.
    requestAnimationFrame(() => titulo.current?.focus());
  };

  const terminar = useCallback((resultado: Listo) => {
    window.sessionStorage.removeItem(BORRADOR);
    window.sessionStorage.removeItem(GOOGLE);
    setListo(resultado);
    requestAnimationFrame(() => titulo.current?.focus());
  }, []);

  const intentar = useCallback(
    (tarea: () => Promise<string | void>) => {
      // Un doble clic llega antes de que el botón se desactive.
      if (ocupado.current) return;
      ocupado.current = true;
      startTransition(async () => {
        setError(null);
        try {
          const fallo = await tarea();
          if (fallo) setError(fallo);
        } catch {
          setError(t.sinConexion);
        } finally {
          ocupado.current = false;
        }
      });
    },
    [t.sinConexion],
  );

  // De vuelta de pagar: confirma el pago en cuanto se sabe con qué cuenta se empezó. Si con tarjeta aún no hay
  // respuesta, vuelve a preguntar cada pocos segundos.
  useEffect(() => {
    if (!orden || !credencial || ordenConfirmada.current) return;
    ordenConfirmada.current = true;
    intentar(async () => {
      let resultado = await finalizeGoogleOnboardingPayment(orden, credencial, ordenConTarjeta);
      while (!resultado.success && resultado.situacion === "esperando") {
        setEnCamino(true);
        await new Promise((seguir) => setTimeout(seguir, 6_000));
        resultado = await finalizeGoogleOnboardingPayment(orden, credencial, ordenConTarjeta);
      }
      if (resultado.success) return terminar({ url: resultado.tenantUrl, correo: null, existia: false });
      if (resultado.situacion === "sinPago") return window.location.replace("/registro-clinica?paypal=cancelled");
      ordenConfirmada.current = false;
      setCredencial(null);
      return resultado.error;
    });
  }, [orden, ordenConTarjeta, credencial, intentar, terminar]);

  const elegirGoogle = (nueva: string) => {
    window.sessionStorage.setItem(GOOGLE, nueva);
    if (orden) return setCredencial(nueva);
    intentar(async () => {
      const cuenta = await loginGoogleExistingTenant(nueva);
      if (!cuenta.success) return cuenta.error;
      if (cuenta.exists) return terminar({ url: cuenta.tenantUrl ?? "", correo: null, existia: true });
      setCredencial(nueva);
    });
  };

  const verCuentas = () =>
    intentar(async () => {
      const resultado = await cuentasParaTransferir(credencial ?? "");
      if (!resultado.success) {
        setCredencial(null);
        return resultado.error;
      }
      setCuentas(resultado.cuentas);
    });

  const crearConGoogle = (tarjeta: boolean, transferencia?: DatosTransferencia) =>
    intentar(async () => {
      if (!credencial || !correoGoogle) {
        setCredencial(null);
        return "Tu sesión de Google venció. Vuelve a elegir tu cuenta.";
      }
      const resultado = await registerTenantWithGoogle({ ...datos, odontologia: datos.odontologia ?? true, packageId: plan.id, credential: credencial, conTarjeta: tarjeta, transferencia });
      if (!resultado.success) return resultado.error;
      if ("enRevision" in resultado) {
        window.sessionStorage.removeItem(BORRADOR);
        window.sessionStorage.removeItem(GOOGLE);
        setEnRevision(true);
        requestAnimationFrame(() => titulo.current?.focus());
        return;
      }
      if (resultado.requiresPayment) {
        window.location.assign(resultado.approveLink);
        // La página sigue visible mientras abre la de pago: el botón no debe volver a activarse.
        return new Promise<void>((seguir) => setTimeout(seguir, 8000));
      }
      terminar({ url: resultado.tenantUrl, correo: null, existia: Boolean(resultado.alreadyExists) });
    });

  const panel = (
    <Resumen t={t} plan={listo ? null : plan} nombre={datos.consultorioNombre.trim()} direccion={listo?.url.replace(/^https?:\/\//, "") ?? direccion} moneda={resolveCurrencyByCountry(datos.paisCodigo).currency} periodo={datos.periodoPlan} />
  );
  const esquina = listo || enRevision ? null : (
    <p className="mr-auto text-sm text-muted-foreground sm:mr-0">
      {t.yaTengo}{" "}
      <Link href={lang === "en" ? "/login?lang=en" : "/login"} className={enlaceTexto}>
        {t.entrar}
      </Link>
    </p>
  );
  const cabecera = (texto: ReactNode) => (
    <h1 ref={titulo} tabIndex={-1} className={cn(tituloAcceso, "outline-none")}>
      {texto}
    </h1>
  );
  const alerta = error ? (
    <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
      {errorEnIdioma(error, lang)}
    </p>
  ) : null;

  if (listo) {
    return (
      <Marco panel={panel} ancho="max-w-md">
        <CircleCheck className="mb-4 size-10 text-emerald-600 dark:text-emerald-400" aria-hidden />
        {cabecera(listo.existia ? t.listo.existia : t.listo.titulo)}
        <p className="mt-2 text-muted-foreground">{listo.existia ? t.listo.existiaAyuda : t.listo.direccion}</p>
        <dl className="mt-6 divide-y rounded-lg border">
          <div className="px-4 py-3">
            <dt className="text-sm text-muted-foreground">{textos.entrar.clinica}</dt>
            <dd className="break-all font-medium">{listo.url.replace(/^https?:\/\//, "")}</dd>
          </div>
          <div className="px-4 py-3">
            <dt className="text-sm text-muted-foreground">{t.listo.entras}</dt>
            <dd className="break-words font-medium">{listo.correo ? `${listo.correo} ${t.listo.yContrasena}` : t.listo.google}</dd>
          </div>
        </dl>
        <Button asChild variant="brand" className="mt-6 h-11 text-[15px]">
          <a href={listo.existia ? "/dashboard" : "/configuracion-inicial"}>{listo.existia ? t.listo.ir : t.listo.boton}</a>
        </Button>
      </Marco>
    );
  }

  if (enRevision) {
    return (
      <Marco panel={panel} ancho="max-w-md">
        <Clock className="mb-4 size-10 text-cyan-700 dark:text-cyan-400" aria-hidden />
        {cabecera(t.transferencia.titulo)}
        <p className="mt-2 text-muted-foreground">{t.transferencia.ayuda}</p>
        {correoGoogle ? <p className="mt-4 break-words">{t.transferencia.correo} <span className="font-medium">{correoGoogle}</span>.</p> : null}
        <Button asChild variant="outline" className="mt-6 h-11 text-[15px]">
          <Link href="/">{t.transferencia.salir}</Link>
        </Button>
      </Marco>
    );
  }

  if (orden) {
    return (
      <Marco panel={panel} esquina={esquina} ancho="max-w-md">
        {cabecera(credencial ? t.confirmandoPago : t.cuenta.titulo)}
        {credencial ? (
          enCamino ? <p role="status" className="mt-2 text-muted-foreground">{t.pagoEnCamino}</p> : null
        ) : (
          <div className="mt-2 space-y-5">
            <p className="text-muted-foreground">{t.confirmaGoogle}</p>
            {alerta}
            <BotonGoogle onCredencial={elegirGoogle} fallo={textos.google.fallo} />
          </div>
        )}
      </Marco>
    );
  }

  if (!plan) {
    return (
      <Marco panel={null} esquina={esquina} ancho="max-w-md">
        {cabecera(t.plan.titulo)}
        <p className="mt-2 text-muted-foreground">{t.plan.ninguno}</p>
      </Marco>
    );
  }

  const enviarClinica = (evento: FormEvent) => {
    evento.preventDefault();
    const sinNombre = datos.consultorioNombre.trim().length < 3;
    const sinEspecialidad = datos.odontologia === undefined;
    setFaltaNombre(sinNombre);
    setFaltaEspecialidad(sinEspecialidad);
    if (sinNombre || sinEspecialidad) return;
    if (!planElegido) {
      const [, personas] = PERSONAS[datos.teamSize];
      cambiar({ packageId: (planes.find((item) => item.maxUsuarios >= personas) ?? planes[planes.length - 1]).id });
    }
    irA(2);
  };

  return (
    <Marco panel={panel} esquina={esquina} ancho="max-w-xl">
      <nav aria-label={t.paso(paso)} className="mb-8">
        <ol className="grid grid-cols-3 gap-2 sm:gap-3">
          {t.pasos.map((nombre, indice) => {
            const numero = indice + 1;
            const hecho = numero < paso;
            return (
              <li key={nombre} aria-current={numero === paso ? "step" : undefined}>
                <button
                  type="button"
                  disabled={!hecho || pendiente}
                  onClick={() => irA(numero)}
                  className={cn(
                    "flex w-full items-center gap-1.5 border-t-[3px] pt-2 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600",
                    numero <= paso ? "border-cyan-700 dark:border-cyan-400" : "border-border text-muted-foreground",
                    numero === paso && "font-semibold",
                    hecho && "hover:text-cyan-800 dark:hover:text-cyan-300",
                  )}
                >
                  {hecho ? <Check className="size-4 shrink-0 text-cyan-700 dark:text-cyan-400" aria-hidden /> : null}
                  {nombre}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {aviso ? (
        <p role="status" className="mb-5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          {aviso}
        </p>
      ) : null}

      {paso === 1 ? (
        <form onSubmit={enviarClinica} noValidate>
          {cabecera(t.clinica.titulo)}
          <div className="mt-6 space-y-6">
            {alerta}
            <Campo
              name="clinica"
              etiqueta={t.clinica.nombre}
              placeholder={t.clinica.ejemplo}
              value={datos.consultorioNombre}
              onChange={(evento) => {
                setFaltaNombre(false);
                cambiar({ consultorioNombre: evento.target.value });
              }}
              error={faltaNombre ? t.clinica.falta : undefined}
              maxLength={120}
              autoComplete="organization"
            />
            <fieldset aria-describedby={faltaEspecialidad ? "especialidad-falta" : undefined}>
              <legend className="mb-1.5 text-sm font-medium">{t.clinica.especialidad}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(["general", "odontologia"] as const).map((clave) => (
                  <label key={clave} className={cn(opcion, "block px-4 py-3")}>
                    <input
                      type="radio"
                      name="especialidad"
                      className="sr-only"
                      checked={datos.odontologia === (clave === "odontologia")}
                      onChange={() => {
                        setFaltaEspecialidad(false);
                        cambiar({ odontologia: clave === "odontologia" });
                      }}
                    />
                    <span className="block font-medium">{t.clinica.especialidades[clave][0]}</span>
                    <span className="block text-sm text-muted-foreground">{t.clinica.especialidades[clave][1]}</span>
                  </label>
                ))}
              </div>
              {faltaEspecialidad ? (
                <p id="especialidad-falta" role="alert" className="mt-1.5 text-sm font-medium text-red-700 dark:text-red-400">{t.clinica.faltaEspecialidad}</p>
              ) : null}
            </fieldset>
            <div className="space-y-1.5">
              <label htmlFor="pais" className="block text-sm font-medium">
                {t.clinica.pais}
              </label>
              <NativeSelect id="pais" value={datos.paisCodigo} onChange={(evento) => cambiar({ paisCodigo: evento.target.value })} aria-describedby="pais-nota">
                {SUPPORTED_COUNTRIES.map((pais) => (
                  <option key={pais.code} value={pais.code}>
                    {pais.label}
                  </option>
                ))}
              </NativeSelect>
              <p id="pais-nota" className="text-sm text-muted-foreground">
                {t.clinica.paisAyuda}
              </p>
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">{t.clinica.equipo}</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {EQUIPOS.map((equipo) => (
                  <label key={equipo} className={cn(opcion, "flex min-h-11 items-center justify-center px-2 text-center text-sm font-medium")}>
                    <input type="radio" name="equipo" className="sr-only" checked={datos.teamSize === equipo} onChange={() => cambiar({ teamSize: equipo })} />
                    {t.clinica.equipos[equipo]}
                  </label>
                ))}
              </div>
            </fieldset>
            <Button type="submit" variant="brand" className="h-11 w-full px-6 text-[15px] sm:w-auto">
              {t.continuar}
            </Button>
          </div>
        </form>
      ) : null}

      {paso === 2 ? (
        <form
          onSubmit={(evento) => {
            evento.preventDefault();
            setPlanElegido(true);
            irA(3);
          }}
        >
          {cabecera(t.plan.titulo)}
          <div className="mt-6 space-y-6">
            {alerta}
            <fieldset className="space-y-2.5">
              <legend className="sr-only">{t.plan.titulo}</legend>
              {planes.map((item) => (
                <label key={item.id} className={cn(opcion, "flex flex-wrap items-start justify-between gap-x-6 gap-y-2 p-4")}>
                  <input
                    type="radio"
                    name="plan"
                    className="sr-only"
                    checked={plan.id === item.id}
                    onChange={() => {
                      setPlanElegido(true);
                      cambiar({ packageId: item.id });
                    }}
                  />
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="block text-lg font-semibold">{item.nombre}</span>
                    <span className="block text-sm text-muted-foreground">{t.plan.usuarios(item.maxUsuarios)}</span>
                    {item.descripcion ? <span className="mt-1.5 block whitespace-pre-line text-sm">{item.descripcion}</span> : null}
                    {PERSONAS[datos.teamSize][0] > item.maxUsuarios ? (
                      <span className="mt-1.5 block text-sm font-medium text-amber-800 dark:text-amber-300">{t.plan.quedaCorto(item.maxUsuarios)}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0">
                    <span className="font-[family-name:var(--font-landing)] text-2xl font-semibold tabular-nums">{dolares(item.precios.mensual)}</span>{" "}
                    <span className="text-sm text-muted-foreground">{t.plan.porMes}</span>
                    <span className={cn("block text-sm", item.diasDePrueba ? "font-medium text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>
                      {item.diasDePrueba ? t.plan.prueba(item.diasDePrueba) : t.plan.sinPrueba}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>

            {plan.diasDePrueba ? null : (
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium">{t.plan.frecuencia}</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {PERIODOS.map((periodo) => {
                    const ahorro = Math.round((1 - plan.precios[periodo] / (plan.precios.mensual * MESES[periodo])) * 100);
                    return (
                      <label key={periodo} className={cn(opcion, "flex min-h-[4.75rem] flex-col justify-center px-3 py-2 text-sm")}>
                        <input type="radio" name="periodo" className="sr-only" checked={datos.periodoPlan === periodo} onChange={() => cambiar({ periodoPlan: periodo })} />
                        <span className="font-medium">{t.plan.periodos[periodo]}</span>
                        <span className="tabular-nums text-muted-foreground">{dolares(plan.precios[periodo])}</span>
                        {ahorro > 0 ? <span className="text-emerald-700 dark:text-emerald-400">{t.plan.ahorro(ahorro)}</span> : null}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
            <Botones atras={t.atras} onAtras={() => irA(1)}>
              <Button type="submit" variant="brand" className="h-11 flex-1 px-6 text-[15px] sm:flex-none">
                {t.continuar}
              </Button>
            </Botones>
          </div>
        </form>
      ) : null}

      {paso === 3 ? (
        <Cuenta
          lang={lang}
          titulo={cabecera}
          alerta={alerta}
          plan={plan}
          datos={{ ...datos, odontologia: datos.odontologia ?? true, packageId: plan.id }}
          enlace={enlace}
          correoGoogle={correoGoogle}
          pendiente={pendiente}
          intentar={intentar}
          onGoogle={elegirGoogle}
          onOtraCuenta={() => {
            window.sessionStorage.removeItem(GOOGLE);
            setCredencial(null);
          }}
          onCrearConGoogle={crearConGoogle}
          conTarjeta={conTarjeta}
          conTransferencia={conTransferencia}
          cuentas={cuentas}
          onVerCuentas={verCuentas}
          onOcultarCuentas={() => {
            setError(null);
            setCuentas(null);
          }}
          onListo={terminar}
          onAtras={() => irA(2)}
        />
      ) : null}
    </Marco>
  );
}

function Botones({ atras, onAtras, disabled, children }: { atras: string; onAtras: () => void; disabled?: boolean; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="ghost" onClick={onAtras} disabled={disabled} className="h-11 px-3 text-[15px]">
        <ArrowLeft aria-hidden /> {atras}
      </Button>
      {children}
    </div>
  );
}

type CuentaProps = {
  lang: Locale;
  titulo: (texto: ReactNode) => ReactNode;
  alerta: ReactNode;
  plan: Plan;
  datos: DatosClinica;
  enlace: Props["enlace"];
  correoGoogle: string | null;
  pendiente: boolean;
  intentar: (tarea: () => Promise<string | void>) => void;
  onGoogle: (credencial: string) => void;
  onOtraCuenta: () => void;
  onCrearConGoogle: (tarjeta: boolean, transferencia?: DatosTransferencia) => void;
  conTarjeta: boolean;
  conTransferencia: boolean;
  cuentas: CuentaParaPagar[] | null;
  onVerCuentas: () => void;
  onOcultarCuentas: () => void;
  onListo: (resultado: Listo) => void;
  onAtras: () => void;
};

/** Último paso: quién será la cuenta principal. Con correo se confirma primero; con Google es inmediato. */
function Cuenta({ lang, titulo, alerta, plan, datos, enlace, correoGoogle, pendiente, intentar, onGoogle, onOtraCuenta, onCrearConGoogle, conTarjeta, conTransferencia, cuentas, onVerCuentas, onOcultarCuentas, onListo, onAtras }: CuentaProps) {
  const t = textosAcceso[lang].registro;
  const textos = textosAcceso[lang];
  const [nombre, setNombre] = useState(enlace?.nombre ?? "");
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [enviadoA, setEnviadoA] = useState<string | null>(null);
  const [veces, setVeces] = useState(0);
  const conPrueba = plan.diasDePrueba > 0;

  const pedirEnlace = () =>
    intentar(async () => {
      const resultado = await requestEmailRegistrationVerification({ correo, nombre }, datos);
      if (!resultado.success) return resultado.error;
      setEnviadoA(resultado.correo);
      setVeces((actual) => actual + 1);
    });

  const crear = (evento: FormEvent) => {
    evento.preventDefault();
    if (!enlace) return;
    intentar(async () => {
      const resultado = await registerTenantWithEmail({ ...datos, emailToken: enlace.token, contactName: nombre, password: clave });
      if (!resultado.success) return resultado.error;
      onListo({ url: resultado.tenantUrl, correo: enlace.correo, existia: false });
    });
  };

  if (enlace && conPrueba) {
    return (
      <form onSubmit={crear} noValidate>
        {titulo(t.cuenta.titulo)}
        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-muted-foreground">
          <Check className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden /> {t.cuenta.confirmado}:
          <span className="break-all font-medium text-foreground">{enlace.correo}</span>
        </p>
        <div className="mt-6 max-w-md space-y-5">
          {alerta}
          <Campo name="nombre" etiqueta={t.cuenta.nombre} value={nombre} onChange={(evento) => setNombre(evento.target.value)} autoComplete="name" maxLength={120} disabled={pendiente} />
          {/* Para que el administrador de contraseñas guarde el correo con la clave. */}
          <input type="email" name="correo" autoComplete="username" value={enlace.correo} readOnly hidden />
          <CampoClave
            name="contrasena"
            etiqueta={t.cuenta.contrasena}
            ayuda={textos.nueva.minimo}
            value={clave}
            onChange={(evento) => setClave(evento.target.value)}
            autoComplete="new-password"
            disabled={pendiente}
            textos={textos.entrar}
          />
          <Botones atras={t.atras} onAtras={onAtras} disabled={pendiente}>
            <Button type="submit" variant="brand" disabled={pendiente} className="h-11 flex-1 px-6 text-[15px] sm:flex-none">
              {pendiente ? t.cuenta.creando : t.cuenta.crear}
            </Button>
          </Botones>
        </div>
      </form>
    );
  }

  if (enviadoA) {
    return (
      <div>
        {titulo(t.cuenta.revisa)}
        <div className="mt-2 max-w-md space-y-5">
          <p className="break-words text-muted-foreground">
            {t.cuenta.revisaAyuda(enviadoA)} {t.cuenta.spam}
          </p>
          {alerta}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" disabled={pendiente} onClick={pedirEnlace} className="h-11 text-[15px]">
              {pendiente ? t.cuenta.enviando : t.cuenta.otraVez}
            </Button>
            <Button type="button" variant="ghost" disabled={pendiente} onClick={() => setEnviadoA(null)} className="h-11 text-[15px]">
              {t.cuenta.otroCorreo}
            </Button>
          </div>
          <p role="status" className="min-h-5 text-sm text-emerald-700 dark:text-emerald-400">
            {veces > 1 && !pendiente ? t.cuenta.reenviado : ""}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      {titulo(t.cuenta.titulo)}
      <p className="mt-2 max-w-md text-muted-foreground">{conPrueba ? t.cuenta.ayuda : hayGoogle ? t.cuenta.ayudaPago : t.cuenta.sinGoogle}</p>
      <div className="mt-6 max-w-md space-y-5">
        {alerta}
        {hayGoogle && correoGoogle ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">{t.cuenta.cuentaGoogle}</p>
                <p className="break-all font-medium">{correoGoogle}</p>
              </div>
              <button type="button" onClick={onOtraCuenta} disabled={pendiente} className={cn(enlaceTexto, "text-sm")}>
                {t.cuenta.otraCuenta}
              </button>
            </div>
            {cuentas?.length && !conPrueba ? (
              <PagoTransferencia
                cuentas={cuentas}
                dolares={plan.precios[datos.periodoPlan]}
                lang={lang}
                ocupado={pendiente}
                onEnviar={(transferencia) => onCrearConGoogle(false, transferencia)}
                onVolver={onOcultarCuentas}
              />
            ) : (
            <Botones atras={t.atras} onAtras={onAtras} disabled={pendiente}>
              <Button type="button" variant="brand" disabled={pendiente} onClick={() => onCrearConGoogle(!conPrueba && conTarjeta)} className="h-11 flex-1 px-6 text-[15px] sm:flex-none">
                {pendiente ? t.cuenta.creando : conPrueba ? t.cuenta.crear : conTarjeta ? t.cuenta.pagarTarjeta : t.cuenta.pagar}
              </Button>
              {!conPrueba && conTarjeta ? (
                <Button type="button" variant="outline" disabled={pendiente} onClick={() => onCrearConGoogle(false)} className="h-11 flex-1 px-6 text-[15px] sm:flex-none">
                  {t.cuenta.pagar}
                </Button>
              ) : null}
              {!conPrueba && conTransferencia ? (
                <Button type="button" variant="outline" disabled={pendiente} onClick={onVerCuentas} className="h-11 flex-1 px-6 text-[15px] sm:flex-none">
                  <Landmark aria-hidden /> {t.cuenta.transferir}
                </Button>
              ) : null}
            </Botones>
            )}
          </>
        ) : (
          <>
            {hayGoogle ? <BotonGoogle onCredencial={onGoogle} fallo={textos.google.fallo} /> : null}
            {hayGoogle && conPrueba ? <Separador>{t.cuenta.conCorreo}</Separador> : null}
            {conPrueba ? (
              <form
                noValidate
                onSubmit={(evento) => {
                  evento.preventDefault();
                  pedirEnlace();
                }}
                className="space-y-5"
              >
                <Campo name="nombre" etiqueta={t.cuenta.nombre} value={nombre} onChange={(evento) => setNombre(evento.target.value)} autoComplete="name" maxLength={120} disabled={pendiente} />
                <Campo name="correo" type="email" etiqueta={t.cuenta.correo} value={correo} onChange={(evento) => setCorreo(evento.target.value)} autoComplete="email" maxLength={150} disabled={pendiente} />
                <Botones atras={t.atras} onAtras={onAtras} disabled={pendiente}>
                  <Button type="submit" variant="brand" disabled={pendiente} className="h-11 flex-1 px-6 text-[15px] sm:flex-none">
                    {pendiente ? t.cuenta.enviando : t.cuenta.enviar}
                  </Button>
                </Botones>
              </form>
            ) : (
              <Botones atras={t.atras} onAtras={onAtras} disabled={pendiente} />
            )}
          </>
        )}
      </div>
    </div>
  );
}

type ResumenProps = { t: (typeof textosAcceso)["es"]["registro"]; plan: Plan | null; nombre: string; direccion: string; moneda: string; periodo: PeriodoPlan };

/** La clínica toma forma mientras se llena el registro: nombre, dirección y lo que se paga. */
function Resumen({ t, plan, nombre, direccion, moneda, periodo }: ResumenProps) {
  const cobro = plan ? dolares(plan.precios[plan.diasDePrueba ? "mensual" : periodo]) : "";
  return (
    <>
      <div className="min-w-0 lg:my-auto">
        <p
          className={cn(
            "text-balance break-words font-[family-name:var(--font-landing)] text-2xl font-semibold leading-[1.05] tracking-[-0.03em] lg:text-[clamp(2.6rem,4.6vw,4.5rem)]",
            nombre ? "text-white" : "text-[#5f8797]",
          )}
        >
          {nombre || t.resumen.sinNombre}
        </p>
        <p className="mt-2 break-all text-cyan-300 lg:mt-5 lg:text-xl">{direccion}</p>
      </div>
      {plan ? (
        <dl className="hidden divide-y divide-white/15 border-t border-white/15 text-[15px] lg:block">
          <Fila nombre={plan.nombre} valor={t.plan.usuarios(plan.maxUsuarios)} />
          <Fila nombre={t.resumen.hoy} valor={plan.diasDePrueba ? dolares(0) : cobro} fuerte />
          {plan.primerCobro ? <Fila nombre={t.resumen.despues(plan.primerCobro)} valor={`${cobro} ${t.plan.porMes}`} /> : null}
          <div className="pt-3 text-sm text-[#9fc3d0]">
            {t.resumen.moneda(moneda)}.{plan.diasDePrueba ? ` ${t.resumen.nota}` : ""}
          </div>
        </dl>
      ) : null}
    </>
  );
}

function Fila({ nombre, valor, fuerte }: { nombre: string; valor: string; fuerte?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3">
      <dt className="text-[#c5dbe3]">{nombre}</dt>
      <dd className={cn("text-right tabular-nums", fuerte && "font-[family-name:var(--font-landing)] text-2xl font-semibold")}>{valor}</dd>
    </div>
  );
}
