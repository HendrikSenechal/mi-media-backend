CREATE TABLE `baco_click` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`CLICKED_AT` timestamp NOT NULL DEFAULT (now()),
	`CLICKED_BY` bigint,
	CONSTRAINT `baco_click_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `baco_click` ADD CONSTRAINT `baco_click_CLICKED_BY_user_ID_fk` FOREIGN KEY (`CLICKED_BY`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX `idx_baco_click_at` ON `baco_click` (`CLICKED_AT`);