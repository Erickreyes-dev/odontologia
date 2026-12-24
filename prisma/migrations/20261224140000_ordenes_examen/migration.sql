-- AlterTable
ALTER TABLE `PacienteArchivo` ADD COLUMN `ordenExamenId` VARCHAR(36) NULL;

-- CreateTable
CREATE TABLE `OrdenExamen` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `pacienteId` VARCHAR(36) NOT NULL,
    `medicoId` VARCHAR(36) NOT NULL,
    `citaId` VARCHAR(36) NULL,
    `fecha` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `examenes` JSON NOT NULL,
    `motivo` VARCHAR(255) NULL,
    `indicaciones` TEXT NULL,
    `anulada` BOOLEAN NOT NULL DEFAULT false,
    `resultadosAt` DATETIME(3) NULL,
    `createAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updateAt` DATETIME(3) NOT NULL,

    INDEX `OrdenExamen_tenantId_resultadosAt_idx`(`tenantId`, `resultadosAt`),
    INDEX `OrdenExamen_pacienteId_idx`(`pacienteId`),
    INDEX `OrdenExamen_medicoId_idx`(`medicoId`),
    INDEX `OrdenExamen_citaId_idx`(`citaId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ExamenClinica` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `grupo` VARCHAR(60) NOT NULL,
    `nombre` VARCHAR(120) NOT NULL,
    `oculto` BOOLEAN NOT NULL DEFAULT false,
    `createAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updateAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ExamenClinica_tenantId_grupo_nombre_key`(`tenantId`, `grupo`, `nombre`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `PacienteArchivo_ordenExamenId_idx` ON `PacienteArchivo`(`ordenExamenId`);

-- AddForeignKey
ALTER TABLE `PacienteArchivo` ADD CONSTRAINT `PacienteArchivo_ordenExamenId_fkey` FOREIGN KEY (`ordenExamenId`) REFERENCES `OrdenExamen`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrdenExamen` ADD CONSTRAINT `OrdenExamen_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrdenExamen` ADD CONSTRAINT `OrdenExamen_pacienteId_fkey` FOREIGN KEY (`pacienteId`) REFERENCES `Paciente`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrdenExamen` ADD CONSTRAINT `OrdenExamen_medicoId_fkey` FOREIGN KEY (`medicoId`) REFERENCES `Medicos`(`idEmpleado`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrdenExamen` ADD CONSTRAINT `OrdenExamen_citaId_fkey` FOREIGN KEY (`citaId`) REFERENCES `Cita`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ExamenClinica` ADD CONSTRAINT `ExamenClinica_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

