-- AlterTable
ALTER TABLE `SolicitudCitaPublica`
  ADD COLUMN `atendidaAt` DATETIME(3) NULL,
  ADD COLUMN `citaId` VARCHAR(36) NULL;
