import { getSessionPermisos } from "@/auth";
import HeaderComponent from "@/components/HeaderComponent";
import NoAcceso from "@/components/noAccess";
import { Pencil } from "lucide-react";
import { redirect } from "next/navigation";
import { getMedicoById } from "../../actions";
import { getEmpleados } from "@/app/(protected)/empleados/actions";
import { getProfesionesActivas } from "@/app/(protected)/profesiones/actions";
import { tieneOdontologia } from "@/lib/especialidad";
import { MedicoFormulario } from "../../components/Form";


export default async function EditMedico(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  // Verificar permisos
  const permisos = await getSessionPermisos();
  if (!permisos?.includes("editar_medicos")) {
    return <NoAcceso />;
  }

  // Obtener el médico por ID
  const medico = await getMedicoById(params.id);
  if (!medico) {
    redirect("/medicos"); // Redirige si no existe
  }

  const empleados = await getEmpleados();
  const profesiones = await getProfesionesActivas();
  // Inicializamos solo los campos que usará el formulario
  const initialData = {
    id: medico.id,
    idEmpleado: medico.idEmpleado,
    profesionId: medico.profesionId,
    activo: medico.activo,
    odontologia: medico.odontologia,
    numeroColegiado: medico.numeroColegiado ?? "",
  };

  return (
    <div>
      <HeaderComponent
        Icon={Pencil}
        description="En este apartado podrá editar un médico."
        screenName="Editar Médico"
      />
      <MedicoFormulario
        isUpdate={true}
        clinicaDental={await tieneOdontologia()}
        empleados={empleados}
        initialData={initialData}
        profesiones={profesiones}
      />
    </div>
  );
}
