-- AlterTable
ALTER TABLE `WhatsappConnection`
  ADD COLUMN `accessToken` TEXT NULL,
  ADD COLUMN `registrationPin` VARCHAR(255) NULL,
  ADD COLUMN `webhookSubscribedAt` DATETIME(3) NULL,
  ADD COLUMN `phoneRegisteredAt` DATETIME(3) NULL,
  ADD COLUMN `setupError` TEXT NULL,
  ADD COLUMN `templateName` VARCHAR(100) NULL,
  ADD COLUMN `templateLanguage` VARCHAR(10) NULL,
  ADD COLUMN `templateStatus` VARCHAR(30) NULL;

-- CreateIndex
CREATE INDEX `WhatsappConnection_phoneNumberId_status_idx` ON `WhatsappConnection`(`phoneNumberId`, `status`);

-- CreateTable
CREATE TABLE `WhatsappMessage` (
  `id` VARCHAR(36) NOT NULL,
  `tenantId` VARCHAR(36) NOT NULL,
  `connectionId` VARCHAR(36) NOT NULL,
  `direction` VARCHAR(10) NOT NULL,
  `metaMessageId` VARCHAR(191) NULL,
  `phone` VARCHAR(30) NOT NULL,
  `messageType` VARCHAR(30) NOT NULL,
  `status` VARCHAR(30) NOT NULL,
  `errorCode` VARCHAR(20) NULL,
  `errorMessage` TEXT NULL,
  `createAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updateAt` DATETIME(3) NOT NULL,

  UNIQUE INDEX `WhatsappMessage_metaMessageId_key`(`metaMessageId`),
  INDEX `WhatsappMessage_connectionId_phone_direction_createAt_idx`(`connectionId`, `phone`, `direction`, `createAt`),
  INDEX `WhatsappMessage_tenantId_createAt_idx`(`tenantId`, `createAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `WhatsappMessage`
  ADD CONSTRAINT `WhatsappMessage_tenantId_fkey`
  FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `WhatsappMessage`
  ADD CONSTRAINT `WhatsappMessage_connectionId_fkey`
  FOREIGN KEY (`connectionId`) REFERENCES `WhatsappConnection`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
