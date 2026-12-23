-- CreateTable
CREATE TABLE `WhatsappWebEnvio` (
  `id` VARCHAR(36) NOT NULL,
  `tenantId` VARCHAR(36) NOT NULL,
  `usuarioId` VARCHAR(36) NULL,
  `pacienteId` VARCHAR(36) NOT NULL,
  `tipo` VARCHAR(30) NOT NULL,
  `referenciaId` VARCHAR(36) NOT NULL,
  `telefono` VARCHAR(20) NOT NULL,
  `dia` VARCHAR(10) NOT NULL,
  `numero` INTEGER NOT NULL,
  `createAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `WhatsappWebEnvio_tenantId_dia_numero_key`(`tenantId`, `dia`, `numero`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `WhatsappWebEnvio`
  ADD CONSTRAINT `WhatsappWebEnvio_tenantId_fkey`
  FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
