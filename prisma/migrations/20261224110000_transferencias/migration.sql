-- AlterTable
ALTER TABLE `TenantInvoice` ADD COLUMN `motivoRechazo` VARCHAR(200) NULL,
    ADD COLUMN `transferenciaBanco` VARCHAR(40) NULL,
    ADD COLUMN `transferenciaMoneda` VARCHAR(5) NULL,
    ADD COLUMN `transferenciaMonto` DECIMAL(12, 2) NULL,
    ADD COLUMN `transferenciaReferencia` VARCHAR(40) NULL;

-- CreateTable
CREATE TABLE `CuentaBancaria` (
    `id` VARCHAR(36) NOT NULL,
    `banco` VARCHAR(40) NOT NULL,
    `titular` VARCHAR(120) NOT NULL,
    `numero` VARCHAR(40) NOT NULL,
    `tipo` VARCHAR(20) NOT NULL DEFAULT 'ahorros',
    `moneda` VARCHAR(5) NOT NULL DEFAULT 'HNL',
    `tasa` DECIMAL(10, 4) NULL,
    `activa` BOOLEAN NOT NULL DEFAULT true,
    `createAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updateAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `TenantInvoice_transferenciaBanco_transferenciaReferencia_idx` ON `TenantInvoice`(`transferenciaBanco`, `transferenciaReferencia`);
