CREATE TABLE `client` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`TYPE` varchar(10) NOT NULL,
	`NAME` varchar(255) NOT NULL,
	`CONTACT_NAME` varchar(255),
	`EMAIL` varchar(255),
	`TELEPHONE` varchar(30),
	`STREET` varchar(255),
	`HOUSE_NUMBER` varchar(20),
	`POSTAL_CODE` varchar(20),
	`CITY` varchar(255),
	`COUNTRY` varchar(2) NOT NULL DEFAULT 'BE',
	`LATITUDE` decimal(9,6),
	`LONGITUDE` decimal(9,6),
	`WEBSITE` varchar(255),
	`ENTERPRISE_NUMBER` varchar(10),
	`NOTES` text,
	`IS_ACTIVE` tinyint NOT NULL DEFAULT 1,
	`CREATED_BY` bigint,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `client_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_client_enterprise_number` UNIQUE(`ENTERPRISE_NUMBER`)
);
--> statement-breakpoint
ALTER TABLE `client` ADD CONSTRAINT `client_CREATED_BY_user_ID_fk` FOREIGN KEY (`CREATED_BY`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX `idx_client_name` ON `client` (`NAME`);