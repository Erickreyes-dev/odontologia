import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getTutoriales, accesoATutoriales } from "@/lib/tutoriales-datos";
import { MODULOS_TUTORIAL } from "@/lib/tutoriales";
import { Tutoriales } from "./Tutoriales";

export default async function TutorialesPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const [acceso, { ver }] = await Promise.all([accesoATutoriales(), searchParams]);
  if (!acceso) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight">Los tutoriales son parte de tu suscripción</h1>
        <p className="mt-2 text-muted-foreground">Renueva tu plan para volver a verlos.</p>
        <Button asChild variant="brand" className="mt-5 h-11"><Link href="/billing">Ver mi plan</Link></Button>
      </div>
    );
  }
  const permisos = acceso.session.Permiso ?? [];
  const abribles = MODULOS_TUTORIAL.filter(({ permiso }) => !permiso || permisos.includes(permiso)).map(({ key }) => key);
  return <Tutoriales tutoriales={await getTutoriales()} abribles={abribles} inicial={typeof ver === "string" ? ver : null} />;
}
