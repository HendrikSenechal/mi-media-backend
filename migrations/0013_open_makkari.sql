CREATE TABLE `assignment` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`COMMISSION_ID` bigint NOT NULL,
	`TITLE` varchar(255) NOT NULL,
	`DESCRIPTION` text,
	`STATUS` varchar(10) NOT NULL DEFAULT 'planned',
	`LOCATION_ID` bigint,
	`AMOUNT` decimal(10,2),
	`INVOICED_AT` datetime,
	`IS_ACTIVE` tinyint NOT NULL DEFAULT 1,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `assignment_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `assignment_period` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`ASSIGNMENT_ID` bigint NOT NULL,
	`START_AT` datetime NOT NULL,
	`END_AT` datetime NOT NULL,
	`LABEL` varchar(255),
	`LOCATION_ID` bigint,
	`POSITION` int NOT NULL DEFAULT 1,
	CONSTRAINT `assignment_period_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `commission` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`CLIENT_ID` bigint NOT NULL,
	`REQUEST_ID` bigint,
	`TYPE` varchar(10) NOT NULL,
	`TITLE` varchar(255) NOT NULL,
	`DESCRIPTION` text,
	`CATEGORY` varchar(20) NOT NULL DEFAULT 'other',
	`STATUS` varchar(10) NOT NULL DEFAULT 'draft',
	`QUOTE_AMOUNT` decimal(10,2),
	`RATE_AMOUNT` decimal(10,2),
	`STARTS_ON` date,
	`ENDS_ON` date,
	`INVOICED_AT` datetime,
	`IS_ACTIVE` tinyint NOT NULL DEFAULT 1,
	`CREATED_BY` bigint,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `commission_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_commission_request` UNIQUE(`REQUEST_ID`)
);
--> statement-breakpoint
CREATE TABLE `location` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`NAME` varchar(255) NOT NULL,
	`STREET` varchar(255),
	`HOUSE_NUMBER` varchar(20),
	`POSTAL_CODE` varchar(20),
	`CITY` varchar(255),
	`COUNTRY` varchar(2) NOT NULL DEFAULT 'BE',
	`LATITUDE` decimal(9,6),
	`LONGITUDE` decimal(9,6),
	`NOTES` text,
	`IS_ACTIVE` tinyint NOT NULL DEFAULT 1,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `location_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
CREATE TABLE `period_crew` (
	`PERIOD_ID` bigint NOT NULL,
	`USER_ID` bigint NOT NULL,
	`ROLE` varchar(15) NOT NULL DEFAULT 'photographer',
	CONSTRAINT `period_crew_PERIOD_ID_USER_ID_pk` PRIMARY KEY(`PERIOD_ID`,`USER_ID`)
);
--> statement-breakpoint
ALTER TABLE `assignment` ADD CONSTRAINT `assignment_COMMISSION_ID_commission_ID_fk` FOREIGN KEY (`COMMISSION_ID`) REFERENCES `commission`(`ID`) ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `assignment` ADD CONSTRAINT `assignment_LOCATION_ID_location_ID_fk` FOREIGN KEY (`LOCATION_ID`) REFERENCES `location`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `assignment_period` ADD CONSTRAINT `assignment_period_ASSIGNMENT_ID_assignment_ID_fk` FOREIGN KEY (`ASSIGNMENT_ID`) REFERENCES `assignment`(`ID`) ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `assignment_period` ADD CONSTRAINT `assignment_period_LOCATION_ID_location_ID_fk` FOREIGN KEY (`LOCATION_ID`) REFERENCES `location`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `commission` ADD CONSTRAINT `commission_CLIENT_ID_client_ID_fk` FOREIGN KEY (`CLIENT_ID`) REFERENCES `client`(`ID`) ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `commission` ADD CONSTRAINT `commission_REQUEST_ID_request_ID_fk` FOREIGN KEY (`REQUEST_ID`) REFERENCES `request`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `commission` ADD CONSTRAINT `commission_CREATED_BY_user_ID_fk` FOREIGN KEY (`CREATED_BY`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `period_crew` ADD CONSTRAINT `period_crew_PERIOD_ID_assignment_period_ID_fk` FOREIGN KEY (`PERIOD_ID`) REFERENCES `assignment_period`(`ID`) ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `period_crew` ADD CONSTRAINT `period_crew_USER_ID_user_ID_fk` FOREIGN KEY (`USER_ID`) REFERENCES `user`(`ID`) ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX `idx_assignment_commission` ON `assignment` (`COMMISSION_ID`);--> statement-breakpoint
CREATE INDEX `idx_period_assignment` ON `assignment_period` (`ASSIGNMENT_ID`);--> statement-breakpoint
CREATE INDEX `idx_period_start` ON `assignment_period` (`START_AT`);--> statement-breakpoint
CREATE INDEX `idx_commission_client` ON `commission` (`CLIENT_ID`);--> statement-breakpoint
CREATE INDEX `idx_location_name` ON `location` (`NAME`);