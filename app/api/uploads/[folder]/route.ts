import { NextResponse } from "next/server";
import { getSession } from "@/auth";
import { ARCHIVO_MUY_GRANDE, MAXIMO_ARCHIVO } from "@/lib/archivos";
import { deleteTenantFileFromS3, uploadTenantFileToS3 } from "@/lib/s3";

// Lista blanca de carpetas permitidas en el sistema
const ALLOWED_FOLDERS = ["logos", "imagenes", "perfiles", "ventas", "documentos", "notas", "consultas", "pacientes"];

/** Quién puede agregar o quitar archivos en cada carpeta. */
const PERMISOS: Record<string, string[]> = {
  consultas: ["crear_citas", "editar_citas"],
  pacientes: ["crear_pacientes", "editar_pacientes"],
};

const puedeModificar = (folder: string, permisos: string[]) => PERMISOS[folder]?.some((permiso) => permisos.includes(permiso)) ?? false;

type UploadFile = {
  name?: string;
  type?: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
};

function isUploadFile(value: unknown): value is UploadFile {
  return (
    typeof value === "object" &&
    value !== null &&
    "arrayBuffer" in value &&
    typeof value.arrayBuffer === "function" &&
    "size" in value &&
    typeof value.size === "number"
  );
}

class CuerpoMuyGrande extends Error {}

/** Lee el formulario contando lo que llega: se corta al pasar el tope, sin cargar el resto en memoria. */
async function leerFormulario(request: Request): Promise<FormData> {
  const tope = MAXIMO_ARCHIVO + 64 * 1024; // El formulario agrega un poco al peso del archivo.
  if (Number(request.headers.get("content-length")) > tope) throw new CuerpoMuyGrande();
  let recibido = 0;
  let pasado = false;
  const contador = new TransformStream<Uint8Array, Uint8Array>({
    transform(trozo, salida) {
      recibido += trozo.byteLength;
      if (recibido <= tope) return salida.enqueue(trozo);
      pasado = true;
      salida.error(new CuerpoMuyGrande());
    },
  });
  try {
    return await new Response(request.body?.pipeThrough(contador), { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData();
  } catch (error) {
    throw pasado ? new CuerpoMuyGrande() : error;
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ folder: string }> }
) {
  try {
    // 1. Validar autenticación
    const session = await getSession();


    
    if (!session || !session.TenantSlug) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { folder } = await params;

    // 2. Validar que la carpeta de destino esté permitida
    if (!ALLOWED_FOLDERS.includes(folder)) {
      return NextResponse.json({ error: "Carpeta de destino no válida" }, { status: 400 });
    }

    if (folder !== "consultas" && folder !== "pacientes") {
      return NextResponse.json({ error: "Esta carga de archivos solo está disponible para consultas y pacientes" }, { status: 400 });
    }
    if (!puedeModificar(folder, session.Permiso)) {
      return NextResponse.json({ error: "No tienes permiso para agregar archivos" }, { status: 403 });
    }

    const formData = await leerFormulario(request);
    const file = formData.get("file");

    if (!isUploadFile(file)) {
      return NextResponse.json({ error: "Archivo no proporcionado" }, { status: 400 });
    }
    if (file.size > MAXIMO_ARCHIVO) throw new CuerpoMuyGrande();

    const uploaded = await uploadTenantFileToS3({
      tenantFolder: session.TenantSlug || session.TenantNombre || session.TenantId,
      file,
      folder: folder as "consultas" | "pacientes",
    });

    return NextResponse.json({
      success: true,
      key: uploaded.key,
      nombre: uploaded.originalName,
      url: `/api/media/${uploaded.key}`,
    });
  } catch (error) {
    if (error instanceof CuerpoMuyGrande) return NextResponse.json({ error: ARCHIVO_MUY_GRANDE }, { status: 413 });
    console.error("Error en el endpoint de subida S3:", error);
    return NextResponse.json({ error: "No se pudo subir el archivo. Intenta de nuevo." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ folder: string }> }
) {
  try {
    // 1. Validar autenticación
    const session = await getSession();
    if (!session || !session.TenantSlug) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { folder } = await params;

    // 2. Validar que la carpeta de origen/destino esté permitida
    if (!ALLOWED_FOLDERS.includes(folder)) {
      return NextResponse.json({ error: "Carpeta no válida" }, { status: 400 });
    }
    if (!puedeModificar(folder, session.Permiso)) {
      return NextResponse.json({ error: "No tienes permiso para eliminar archivos" }, { status: 403 });
    }

    const payload = await request.json().catch(() => ({}));
    const { key } = payload;

    if (!key) {
      return NextResponse.json({ error: "Se requiere la clave (key) del archivo a eliminar" }, { status: 400 });
    }

    // 3. Validar que la clave (key) pertenezca al tenant actual y a la carpeta especificada
    const expectedPrefix = `tenants/${session.TenantSlug}/${folder}/`;
    if (typeof key !== "string" || !key.startsWith(expectedPrefix) || key.split("/").some((s: string) => s === ".." || s === ".")) {
      return NextResponse.json({ error: "No autorizado para eliminar este archivo" }, { status: 403 });
    }

    // 4. Eliminar el archivo de S3
    await deleteTenantFileFromS3(key);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error en el endpoint de eliminación S3:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error al procesar la eliminación" },
      { status: 500 }
    );
  }
}
