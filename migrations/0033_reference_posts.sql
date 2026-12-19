CREATE TABLE `reference_post` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`PLATFORM` varchar(20) NOT NULL,
	`TITLE` varchar(255),
	`CAPTION` text NOT NULL,
	`CONTENT_TYPE` varchar(20),
	`NICHES` json NOT NULL,
	`URL` varchar(1000),
	`OWN` tinyint NOT NULL DEFAULT 1,
	`NOTES` text,
	`ACTIVE` tinyint NOT NULL DEFAULT 1,
	`CREATED_BY` bigint,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `reference_post_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `reference_post` ADD CONSTRAINT `reference_post_CREATED_BY_user_ID_fk` FOREIGN KEY (`CREATED_BY`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_reference_post_platform` ON `reference_post` (`PLATFORM`,`ACTIVE`);