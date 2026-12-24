-- AlterTable
ALTER TABLE `Tenant` ADD COLUMN `avisoVencimiento` DATETIME(3) NULL,
    ADD COLUMN `avisoVencimientoDias` INTEGER NULL;

-- AlterTable
ALTER TABLE `TenantInvoice` ADD COLUMN `pagaditoReferencia` VARCHAR(60) NULL,
    ADD COLUMN `pagaditoToken` VARCHAR(120) NULL,
    ADD COLUMN `pasarela` VARCHAR(20) NOT NULL DEFAULT 'paypal';

-- CreateIndex
CREATE UNIQUE INDEX `TenantInvoice_pagaditoToken_key` ON `TenantInvoice`(`pagaditoToken`);

-- CreateIndex
CREATE INDEX `TenantInvoice_pasarela_estado_idx` ON `TenantInvoice`(`pasarela`, `estado`);
