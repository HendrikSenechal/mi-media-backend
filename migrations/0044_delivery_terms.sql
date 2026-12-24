CREATE TABLE `delivery_term` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`PHOTO_DAYS` int NOT NULL DEFAULT 3,
	`CLIPS_DAYS` int NOT NULL DEFAULT 7,
	`VIDEO_DAYS` int NOT NULL DEFAULT 21,
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `delivery_term_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
DROP INDEX `idx_assignment_delivery` ON `assignment`;--> statement-breakpoint
ALTER TABLE `assignment` DROP COLUMN `DELIVERY_DUE`;