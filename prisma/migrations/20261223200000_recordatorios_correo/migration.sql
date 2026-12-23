-- AlterTable
ALTER TABLE `Tenant` ADD COLUMN `recordatoriosCorreo` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `Cita` ADD COLUMN `recordatorioEnviadoAt` DATETIME(3) NULL;

-- CreateIndex
CREATE INDEX `Cita_fechaHora_idx` ON `Cita`(`fechaHora`);
