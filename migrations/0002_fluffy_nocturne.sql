CREATE TABLE `page_image` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`PAGE` varchar(50) NOT NULL,
	`SECTION` varchar(50) NOT NULL,
	`POSITION` int NOT NULL,
	`MEDIA_ID` bigint NOT NULL,
	CONSTRAINT `page_image_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_page_image_slot` UNIQUE(`PAGE`,`SECTION`,`POSITION`),
	CONSTRAINT `idx_page_image_media` UNIQUE(`MEDIA_ID`)
);
--> statement-breakpoint
ALTER TABLE `page_image` ADD CONSTRAINT `page_image_MEDIA_ID_media_ID_fk` FOREIGN KEY (`MEDIA_ID`) REFERENCES `media`(`ID`) ON DELETE restrict ON UPDATE restrict;