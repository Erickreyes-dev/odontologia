"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { ClaveNueva } from "../../dashboard-admin/components/ClaveNueva";
import { crearClinica } from "../actions";
import { dolares, PERIODOS, type PaqueteOpcion, type Periodo } from "../clinicas-tipos";
import { nuevaClinicaSchema } from "../schema";

const aSlug = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 50)
    .replace(/^-|-$/g, "");

const aUsuario = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().split(/\s+/).slice(0, 2).join(".").replace(/[^a-z0-9._-]/g, "");

const VACIO = { nombre: "", slug: "", adminNombre: "", adminCorreo: "", adminUsuario: "" };

export function NuevaClinica({ paquetes, paises, dominio }: { paquetes: PaqueteOpcion[]; paises: { code: string; label: string }[]; dominio: string }) {
  const router = useRouter();
  const disponibles = paquetes.filter((paquete) => paquete.activo);
  const [abierto, setAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [datos, setDatos] = useState(VACIO);
  const [tocados, setTocados] = useState({ slug: false, usuario: false });
  const [paisCodigo, setPais] = useState("HN");
  const [odontologia, setOdontologia] = useState(true);
  const [paqueteId, setPaquete] = useState(disponibles[0]?.id ?? "");
  const [periodoPlan, setPeriodo] = useState<Periodo>("mensual");
  const [creada, setCreada] = useState<{ id: string; nombre: string; usuario: string; clave: string; url: string } | null>(null);

  const paquete = disponibles.find((opcion) => opcion.id === paqueteId);
  const slug = tocados.slug ? datos.slug : aSlug(datos.nombre);
  const adminUsuario = tocados.usuario ? datos.adminUsuario : aUsuario(datos.adminNombre);
  const cambiar = (campo: keyof typeof VACIO, valor: string) => setDatos((previos) => ({ ...previos, [campo]: valor }));

  const abrir = (valor: boolean) => {
    if (guardando) return;
    setAbierto(valor);
    if (valor) {
      setCreada(null);
      setError("");
      setDatos(VACIO);
      setTocados({ slug: false, usuario: false });
    }
  };

  const guardar = async (event: FormEvent) => {
    event.preventDefault();
    const revisado = nuevaClinicaSchema.safeParse({ ...datos, slug, adminUsuario, paisCodigo, odontologia, paqueteId, periodoPlan });
    if (!revisado.success) return setError(revisado.error.issues[0].message);
    setError("");
    setGuardando(true);
    try {
      const resultado = await crearClinica(revisado.data);
      if (!resultado.success) return setError(resultado.error);
      setCreada({ ...resultado, nombre: revisado.data.nombre });
      router.refresh();
    } catch {
      toast.error("No se pudo completar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <Button type="button" variant="brand" className="h-10" onClick={() => abrir(true)}>
        <Plus aria-hidden />
        Nueva clínica
      </Button>
      <Dialog open={abierto} onOpenChange={abrir}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-[family-name:var(--font-landing)] text-xl">{creada ? `${creada.nombre} está lista` : "Nueva clínica"}</DialogTitle>
            <DialogDescription>{creada ? "Entrega estos datos a la persona encargada." : "Se crea con su primer usuario, que tendrá todos los permisos de la clínica."}</DialogDescription>
          </DialogHeader>

          {creada ? (
            <>
              <ClaveNueva usuario={creada.usuario} clave={creada.clave} url={creada.url} />
              <Button asChild variant="brand" className="h-11">
                <Link href={`/tenants/${creada.id}`}>Ver la clínica</Link>
              </Button>
            </>
          ) : disponibles.length === 0 ? (
            <p className="text-sm">
              Primero crea un paquete en <Link href="/paquetes" className="font-medium text-cyan-800 underline underline-offset-4 dark:text-cyan-300">Paquetes</Link>.
            </p>
          ) : (
            <form onSubmit={guardar} noValidate className="space-y-5">
              <fieldset className="grid gap-4 sm:grid-cols-2">
                <legend className="mb-3 text-[15px] font-semibold">La clínica</legend>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="clinica-nombre">Nombre</Label>
                  <Input id="clinica-nombre" className="h-11" value={datos.nombre} onChange={(event) => cambiar("nombre", event.target.value)} autoComplete="off" />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="clinica-slug">Dirección web</Label>
                  <Input
                    id="clinica-slug"
                    className="h-11"
                    value={slug}
                    aria-describedby="clinica-slug-ayuda"
                    onChange={(event) => {
                      setTocados((previos) => ({ ...previos, slug: true }));
                      cambiar("slug", event.target.value.toLowerCase());
                    }}
                    autoComplete="off"
                  />
                  <p id="clinica-slug-ayuda" data-no-auto-translate="true" className="break-all text-sm text-muted-foreground">{slug || "nombre"}.{dominio}</p>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="clinica-especialidad">Especialidad</Label>
                  <NativeSelect id="clinica-especialidad" value={odontologia ? "odontologia" : "general"} onChange={(event) => setOdontologia(event.target.value === "odontologia")}>
                    <option value="odontologia">Odontología</option>
                    <option value="general">Consultorio general</option>
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="clinica-pais">País</Label>
                  <NativeSelect id="clinica-pais" value={paisCodigo} onChange={(event) => setPais(event.target.value)}>
                    {paises.map((pais) => <option key={pais.code} value={pais.code}>{pais.label}</option>)}
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="clinica-paquete">Paquete</Label>
                  <NativeSelect id="clinica-paquete" value={paqueteId} onChange={(event) => setPaquete(event.target.value)}>
                    {disponibles.map((opcion) => <option key={opcion.id} value={opcion.id}>{opcion.nombre}</option>)}
                  </NativeSelect>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="clinica-periodo">Paga cada</Label>
                  <NativeSelect id="clinica-periodo" value={periodoPlan} onChange={(event) => setPeriodo(event.target.value as Periodo)}>
                    {PERIODOS.map((periodo) => (
                      <option key={periodo.value} value={periodo.value}>
                        {periodo.meses === 1 ? "Mes" : `${periodo.meses} meses`}: {dolares(paquete?.precios[periodo.value] ?? 0)}
                      </option>
                    ))}
                  </NativeSelect>
                  <p className="text-sm text-muted-foreground">
                    {paquete?.trialDias ? `Empieza con ${paquete.trialDias} días de prueba gratis.` : "Empieza con el primer período activo. Aquí no se cobra nada."}
                  </p>
                </div>
              </fieldset>

              <fieldset className="grid gap-4 sm:grid-cols-2">
                <legend className="mb-3 text-[15px] font-semibold">Persona encargada</legend>
                <div className="space-y-1.5">
                  <Label htmlFor="admin-nombre">Nombre completo</Label>
                  <Input id="admin-nombre" className="h-11" value={datos.adminNombre} onChange={(event) => cambiar("adminNombre", event.target.value)} autoComplete="off" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="admin-usuario">Usuario para entrar</Label>
                  <Input
                    id="admin-usuario"
                    className="h-11"
                    value={adminUsuario}
                    onChange={(event) => {
                      setTocados((previos) => ({ ...previos, usuario: true }));
                      cambiar("adminUsuario", event.target.value.toLowerCase());
                    }}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="admin-correo">Correo</Label>
                  <Input id="admin-correo" type="email" className="h-11" value={datos.adminCorreo} onChange={(event) => cambiar("adminCorreo", event.target.value)} autoComplete="off" />
                </div>
              </fieldset>

              {error ? <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
              <Button type="submit" variant="brand" className="h-11 w-full" disabled={guardando}>{guardando ? "Creando…" : "Crear clínica"}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
