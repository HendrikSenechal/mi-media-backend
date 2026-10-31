CREATE TABLE `request` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`TYPE` varchar(10) NOT NULL,
	`STATUS` varchar(10) NOT NULL DEFAULT 'new',
	`FIRST_NAME` varchar(255) NOT NULL,
	`SURNAME` varchar(255),
	`EMAIL` varchar(255) NOT NULL,
	`PHONE` varchar(50),
	`MESSAGE` text NOT NULL,
	`COMPANY_NAME` varchar(255),
	`VAT_NUMBER` varchar(50),
	`VAT_NORMALIZED` varchar(20),
	`BILLING_ADDRESS` varchar(500),
	`LOCATION` varchar(500),
	`EVENT_DAYS` json,
	`PAGE` varchar(255),
	`LANGUAGE` varchar(2),
	`CLIENT_ID` bigint,
	`LINKED_BY` varchar(10),
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `request_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `request` ADD CONSTRAINT `request_CLIENT_ID_client_ID_fk` FOREIGN KEY (`CLIENT_ID`) REFERENCES `client`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX `idx_request_client` ON `request` (`CLIENT_ID`);--> statement-breakpoint
CREATE INDEX `idx_request_vat` ON `request` (`VAT_NORMALIZED`);--> statement-breakpoint
CREATE INDEX `idx_request_status` ON `request` (`STATUS`);