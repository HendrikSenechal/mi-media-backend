CREATE TABLE `social_post` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`TITLE` varchar(255) NOT NULL,
	`CAPTION` text,
	`PLATFORMS` json NOT NULL,
	`CONTENT_TYPE` varchar(20) NOT NULL,
	`STATUS` varchar(20) NOT NULL DEFAULT 'draft',
	`PLANNED_AT` datetime NOT NULL,
	`NOTES` text,
	`CREATED_BY` bigint,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `social_post_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `social_post` ADD CONSTRAINT `social_post_CREATED_BY_user_ID_fk` FOREIGN KEY (`CREATED_BY`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_social_post_planned` ON `social_post` (`PLANNED_AT`);--> statement-breakpoint
CREATE INDEX `idx_social_post_status` ON `social_post` (`STATUS`);