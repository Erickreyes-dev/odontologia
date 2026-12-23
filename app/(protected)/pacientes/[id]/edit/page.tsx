
import { getSessionPermisos } from "@/auth";
import HeaderComponent from "@/components/HeaderComponent";
import NoAcceso from "@/components/noAccess";
import { Pencil } from "lucide-react";
import { redirect } from "next/navigation";
import { getPacienteById, getCatalogosPaciente } from "../../actions";
import { PacienteFormulario } from "../../components/Form";
import { getSegurosParaPaciente } from "@/app/(protected)/seguros/datos";

export default async function EditarPaciente(props: { params: Promise<{ id: string }> }) {
    const params = await props.params;
    // Verificar si hay una sesión activa

    const permisos = await getSessionPermisos();

    if (!permisos?.includes("editar_pacientes")) {
        return <NoAcceso />;
    }

    const paciente = await getPacienteById(params.id);
    if (!paciente) {
        redirect("/pacientes");
    }
    const [seguros, catalogos] = await Promise.all([getSegurosParaPaciente(paciente.seguroId), getCatalogosPaciente()]);
    const pacienteEdit = {
         id: paciente.id,
         nombre: paciente.nombre,
         apellido: paciente.apellido,
         activo: paciente.activo,
         identidad: paciente.identidad,
         fechaNacimiento: paciente.fechaNacimiento,
         genero: paciente.genero,
         telefono: paciente.telefono,
         correo: paciente.correo,
         direccion: paciente.direccion,
         seguroId: paciente.seguroId,
         conocioClinica: paciente.conocioClinica ?? null,
         conocioClinicaCatalogoId: paciente.conocioClinicaCatalogoId ?? null,
         decisionAgendarCatalogoId: paciente.decisionAgendarCatalogoId ?? null,
     }



    return (
        <div>
            <HeaderComponent
                Icon={Pencil}
                description="Actualiza los datos del paciente."
                screenName="Editar paciente"
            />
            <PacienteFormulario
                isUpdate={true}
                initialData={pacienteEdit}
                seguros={seguros}
                catalogos={catalogos}
            />
        </div>
    );
}
