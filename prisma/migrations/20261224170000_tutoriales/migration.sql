-- CreateTable
CREATE TABLE `TutorialVideo` (
    `id` VARCHAR(36) NOT NULL,
    `modulo` VARCHAR(40) NOT NULL,
    `titulo` VARCHAR(120) NOT NULL,
    `descripcion` TEXT NULL,
    `videoKey` VARCHAR(120) NOT NULL,
    `imagenKey` VARCHAR(120) NULL,
    `duracion` INTEGER NULL,
    `publicado` BOOLEAN NOT NULL DEFAULT true,
    `createAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updateAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `TutorialVideo_videoKey_key`(`videoKey`),
    INDEX `TutorialVideo_modulo_idx`(`modulo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
