-- AlterTable
ALTER TABLE `Tenant` ADD COLUMN `odontologia` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `Medicos` ADD COLUMN `numeroColegiado` VARCHAR(40) NULL,
    ADD COLUMN `odontologia` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `Consulta` ADD COLUMN `examenFisico` TEXT NULL,
    ADD COLUMN `frecuenciaCardiaca` SMALLINT NULL,
    ADD COLUMN `frecuenciaRespiratoria` SMALLINT NULL,
    ADD COLUMN `pesoKg` DECIMAL(6, 3) NULL,
    ADD COLUMN `presionDiastolica` SMALLINT NULL,
    ADD COLUMN `presionSistolica` SMALLINT NULL,
    ADD COLUMN `saturacion` SMALLINT NULL,
    ADD COLUMN `tallaCm` DECIMAL(4, 1) NULL,
    ADD COLUMN `temperatura` DECIMAL(3, 1) NULL;

-- CreateTable
CREATE TABLE `Receta` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `pacienteId` VARCHAR(36) NOT NULL,
    `medicoId` VARCHAR(36) NOT NULL,
    `citaId` VARCHAR(36) NULL,
    `fecha` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `medicamentos` JSON NOT NULL,
    `indicaciones` TEXT NULL,
    `anulada` BOOLEAN NOT NULL DEFAULT false,
    `createAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updateAt` DATETIME(3) NOT NULL,

    INDEX `Receta_tenantId_idx`(`tenantId`),
    INDEX `Receta_pacienteId_idx`(`pacienteId`),
    INDEX `Receta_medicoId_idx`(`medicoId`),
    INDEX `Receta_citaId_idx`(`citaId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Receta` ADD CONSTRAINT `Receta_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Receta` ADD CONSTRAINT `Receta_pacienteId_fkey` FOREIGN KEY (`pacienteId`) REFERENCES `Paciente`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Receta` ADD CONSTRAINT `Receta_medicoId_fkey` FOREIGN KEY (`medicoId`) REFERENCES `Medicos`(`idEmpleado`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Receta` ADD CONSTRAINT `Receta_citaId_fkey` FOREIGN KEY (`citaId`) REFERENCES `Cita`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

