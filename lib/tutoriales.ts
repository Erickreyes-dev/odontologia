/** Los módulos que tienen tutorial, en el orden en que se muestran. `archivo` es el nombre con el que se reconoce el video al subirlo. */
export type ModuloTutorial = {
  key: string;
  nombre: string;
  /** Pantalla a la que lleva el botón "Ir a...". Sin permiso para abrirla, el botón no aparece. */
  url: string;
  permiso: string | null;
  titulo: string;
  descripcion: string;
  /** Otras palabras con las que alguien lo buscaría. */
  palabras: string;
};

export const MODULOS_TUTORIAL: ModuloTutorial[] = [
  { key: "inicio", nombre: "Inicio", url: "/dashboard", permiso: "ver_pagos", titulo: "Conoce tu pantalla de inicio", descripcion: "Qué muestra cada parte del inicio, cómo elegir las fechas y cómo moverte por el sistema con el menú y los accesos rápidos.", palabras: "dashboard resumen menú empezar accesos rápidos cifras" },
  { key: "agenda", nombre: "Agenda", url: "/citas", permiso: "ver_citas", titulo: "Agenda una cita en segundos", descripcion: "Cómo ver el día por doctor, crear una cita, cambiarla de hora y abrir la consulta cuando llega el paciente.", palabras: "citas calendario reservar solicitudes horario recordatorio" },
  { key: "consulta", nombre: "Consulta", url: "/citas", permiso: "ver_citas", titulo: "Atiende y registra una consulta", descripcion: "Cómo llenar la consulta: piezas trabajadas, diagnóstico, receta, exámenes y la cuenta que se envía a cobro.", palabras: "odontograma diagnóstico receta signos vitales atender doctor finalizar" },
  { key: "pacientes", nombre: "Pacientes", url: "/pacientes", permiso: "ver_pacientes", titulo: "Pacientes y su expediente", descripcion: "Cómo buscar y registrar pacientes, y qué encuentras en su expediente: historial, recetas, archivos y pagos.", palabras: "expediente historial alergias archivos radiografías registrar buscar" },
  { key: "controles", nombre: "Controles y exámenes", url: "/controles", permiso: "ver_pacientes", titulo: "Da seguimiento a tus pacientes", descripcion: "Cómo ver a quién le toca control, qué exámenes faltan y qué pacientes tienen un diagnóstico.", palabras: "próximos controles exámenes pendientes resultados diagnósticos seguimiento llamar" },
  { key: "planes", nombre: "Planes de tratamiento", url: "/planes-tratamiento", permiso: "ver_planes_tratamiento", titulo: "Arma un plan de tratamiento", descripcion: "Cómo dividir un tratamiento en etapas, asignarlo al paciente y seguir su avance.", palabras: "etapas tratamiento seguimiento avance ortodoncia" },
  { key: "cotizaciones", nombre: "Cotizaciones", url: "/cotizaciones", permiso: "ver_cotizaciones", titulo: "Prepara una cotización", descripcion: "Cómo crear una cotización, enviarla al paciente y marcarla como aceptada.", palabras: "presupuesto precio propuesta pdf aceptar" },
  { key: "cobros", nombre: "Cobros", url: "/pagos", permiso: "ver_pagos", titulo: "Cobra, recibe abonos y financia", descripcion: "Cómo cobrar una orden completa o por abonos, entregar el recibo y dividir un tratamiento en cuotas.", palabras: "dinero pagos recibo abono cuotas financiamiento anticipo orden de cobro caja deuda" },
  { key: "finanzas", nombre: "Finanzas", url: "/contabilidad/dashboard-financiero", permiso: "ver_contabilidad", titulo: "Entiende las finanzas de tu clínica", descripcion: "Cómo revisar ingresos y egresos, pagar honorarios a los doctores y leer el estado de resultados.", palabras: "dinero contabilidad ingresos egresos gastos honorarios utilidad ganancia reportes excel equipos" },
  { key: "servicios", nombre: "Servicios y promociones", url: "/servicios", permiso: "ver_servicios", titulo: "Tus servicios, precios y promociones", descripcion: "Cómo agregar un servicio con su precio y duración, decir quién lo hace y crear una promoción.", palabras: "catálogo precios duración descuento oferta comisión" },
  { key: "inventario", nombre: "Inventario", url: "/inventario", permiso: "ver_inventario", titulo: "Controla tu inventario", descripcion: "Cómo registrar productos, sumar o restar existencias y saber qué se está acabando.", palabras: "productos materiales existencias stock insumos compras" },
  { key: "seguros", nombre: "Seguros", url: "/seguros", permiso: "ver_seguros", titulo: "Trabaja con seguros médicos", descripcion: "Cómo registrar las aseguradoras que aceptas para asignarlas a tus pacientes.", palabras: "aseguradora póliza cobertura" },
  { key: "equipo", nombre: "Equipo y accesos", url: "/ajustes", permiso: null, titulo: "Tu equipo, usuarios y permisos", descripcion: "Cómo agregar empleados y doctores, crear sus usuarios y decidir qué puede ver cada uno.", palabras: "ajustes empleados médicos usuarios roles permisos contraseña puestos profesiones" },
  { key: "clinica", nombre: "Mi clínica", url: "/mi-clinica", permiso: "editar_tenant", titulo: "Configura tu clínica", descripcion: "Cómo poner tu logo y datos, crear consultorios, compartir tu página y usar WhatsApp.", palabras: "ajustes logo página web consultorios whatsapp facturación plan suscripción configuración" },
];

const POR_KEY = new Map(MODULOS_TUTORIAL.map((modulo) => [modulo.key, modulo]));
export const moduloTutorial = (key: string) => POR_KEY.get(key);

/** Sin tildes ni mayúsculas, para que "clinica" encuentre "Clínica". */
export const sinTildes = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** El módulo que corresponde a un archivo como "08-cobros.mp4". */
export function moduloDeArchivo(nombre: string) {
  const palabras = sinTildes(nombre).split(/[^a-z]+/);
  return MODULOS_TUTORIAL.find((modulo) => palabras.includes(modulo.key));
}

export const duracionTexto = (segundos: number) => `${Math.floor(segundos / 60)}:${String(Math.round(segundos) % 60).padStart(2, "0")}`;

/** Peso de cada parte al subir. S3 pide 5 MB como mínimo, salvo en la última. */
export const PARTE_VIDEO = 5 * 1024 * 1024;
export const MAXIMO_VIDEO = 500 * 1024 * 1024;
export const VIDEO_MUY_GRANDE = "El video pesa más de 500 MB. Usa uno más liviano.";
/** Va bajo `tenants/` porque el permiso de AWS solo cubre esa carpeta. Ninguna clínica puede llamarse así. */
export const CARPETA_TUTORIALES = "tenants/_tutoriales";
export const CLAVE_VIDEO = /^tenants\/_tutoriales\/[0-9a-f-]{36}\.mp4$/;
