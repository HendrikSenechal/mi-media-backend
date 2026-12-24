CREATE TABLE `calendar_day` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`RULE_KEY` varchar(40),
	`DATE` varchar(10),
	`YEARLY` tinyint NOT NULL DEFAULT 1,
	`TITLE` varchar(255) NOT NULL,
	`SUMMARY` text,
	`KIND` varchar(10) NOT NULL,
	`RELEVANCE` int NOT NULL DEFAULT 50,
	`PERCENTAGE` int NOT NULL DEFAULT 100,
	`HIDDEN` tinyint NOT NULL DEFAULT 0,
	CONSTRAINT `calendar_day_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_calendar_day_rule` UNIQUE(`RULE_KEY`)
);
--> statement-breakpoint
CREATE TABLE `standard_rate` (
	`TYPE` varchar(10) NOT NULL,
	`PER_JOB` decimal(10,2),
	`PER_HOUR` decimal(10,2),
	CONSTRAINT `standard_rate_TYPE` PRIMARY KEY(`TYPE`)
);
--> statement-breakpoint
CREATE TABLE `user_skill` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`USER_ID` bigint NOT NULL,
	`TYPE` varchar(10) NOT NULL,
	`POSITION` int NOT NULL,
	CONSTRAINT `user_skill_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_user_skill_user_type` UNIQUE(`USER_ID`,`TYPE`)
);
--> statement-breakpoint
ALTER TABLE `assignment` ADD `PRICE_BASIS` json;--> statement-breakpoint
ALTER TABLE `commission` ADD `AGENT_STATUS` varchar(10);--> statement-breakpoint
ALTER TABLE `commission` ADD `AGENT_REPORT` json;--> statement-breakpoint
ALTER TABLE `user_skill` ADD CONSTRAINT `user_skill_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX `idx_user_skill_type` ON `user_skill` (`TYPE`,`POSITION`);