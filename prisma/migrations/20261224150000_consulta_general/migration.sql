-- AlterTable
ALTER TABLE `ConstanciaMedica` ADD COLUMN `dia` DATE NULL,
    ADD COLUMN `horaEntrada` VARCHAR(5) NULL,
    ADD COLUMN `horaSalida` VARCHAR(5) NULL,
    ADD COLUMN `tipo` VARCHAR(20) NOT NULL DEFAULT 'reposo';

-- AlterTable
ALTER TABLE `Consulta` ADD COLUMN `enfermedadActual` TEXT NULL,
    ADD COLUMN `motivoConsulta` VARCHAR(255) NULL,
    ADD COLUMN `perimetroCefalicoCm` DECIMAL(4, 1) NULL;

-- CreateTable
CREATE TABLE `ConsultaDiagnostico` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `consultaId` VARCHAR(36) NOT NULL,
    `codigo` VARCHAR(8) NOT NULL,
    `nombre` VARCHAR(160) NOT NULL,
    `orden` INTEGER NOT NULL DEFAULT 0,

    INDEX `ConsultaDiagnostico_tenantId_codigo_idx`(`tenantId`, `codigo`),
    UNIQUE INDEX `ConsultaDiagnostico_consultaId_codigo_key`(`consultaId`, `codigo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Control` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `pacienteId` VARCHAR(36) NOT NULL,
    `medicoId` VARCHAR(36) NOT NULL,
    `citaId` VARCHAR(36) NULL,
    `dia` DATE NOT NULL,
    `motivo` VARCHAR(255) NULL,
    `cerradoAt` DATETIME(3) NULL,
    `createAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updateAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Control_citaId_key`(`citaId`),
    INDEX `Control_tenantId_cerradoAt_dia_idx`(`tenantId`, `cerradoAt`, `dia`),
    INDEX `Control_pacienteId_idx`(`pacienteId`),
    INDEX `Control_medicoId_idx`(`medicoId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Referencia` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `pacienteId` VARCHAR(36) NOT NULL,
    `medicoId` VARCHAR(36) NOT NULL,
    `citaId` VARCHAR(36) NULL,
    `fecha` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `especialidad` VARCHAR(120) NOT NULL,
    `dirigidaA` VARCHAR(160) NULL,
    `motivo` TEXT NOT NULL,
    `resumen` TEXT NULL,
    `urgente` BOOLEAN NOT NULL DEFAULT false,
    `anulada` BOOLEAN NOT NULL DEFAULT false,
    `createAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updateAt` DATETIME(3) NOT NULL,

    INDEX `Referencia_tenantId_idx`(`tenantId`),
    INDEX `Referencia_pacienteId_idx`(`pacienteId`),
    INDEX `Referencia_medicoId_idx`(`medicoId`),
    INDEX `Referencia_citaId_idx`(`citaId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Vacuna` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(36) NOT NULL,
    `pacienteId` VARCHAR(36) NOT NULL,
    `nombre` VARCHAR(120) NOT NULL,
    `dosis` VARCHAR(60) NULL,
    `dia` DATE NOT NULL,
    `lote` VARCHAR(60) NULL,
    `createAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updateAt` DATETIME(3) NOT NULL,

    INDEX `Vacuna_tenantId_idx`(`tenantId`),
    INDEX `Vacuna_pacienteId_idx`(`pacienteId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ConsultaDiagnostico` ADD CONSTRAINT `ConsultaDiagnostico_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsultaDiagnostico` ADD CONSTRAINT `ConsultaDiagnostico_consultaId_fkey` FOREIGN KEY (`consultaId`) REFERENCES `Consulta`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Control` ADD CONSTRAINT `Control_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Control` ADD CONSTRAINT `Control_pacienteId_fkey` FOREIGN KEY (`pacienteId`) REFERENCES `Paciente`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Control` ADD CONSTRAINT `Control_medicoId_fkey` FOREIGN KEY (`medicoId`) REFERENCES `Medicos`(`idEmpleado`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Control` ADD CONSTRAINT `Control_citaId_fkey` FOREIGN KEY (`citaId`) REFERENCES `Cita`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Referencia` ADD CONSTRAINT `Referencia_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Referencia` ADD CONSTRAINT `Referencia_pacienteId_fkey` FOREIGN KEY (`pacienteId`) REFERENCES `Paciente`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Referencia` ADD CONSTRAINT `Referencia_medicoId_fkey` FOREIGN KEY (`medicoId`) REFERENCES `Medicos`(`idEmpleado`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Referencia` ADD CONSTRAINT `Referencia_citaId_fkey` FOREIGN KEY (`citaId`) REFERENCES `Cita`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Vacuna` ADD CONSTRAINT `Vacuna_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Vacuna` ADD CONSTRAINT `Vacuna_pacienteId_fkey` FOREIGN KEY (`pacienteId`) REFERENCES `Paciente`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
