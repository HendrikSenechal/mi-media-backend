CREATE TABLE `supplier` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`TYPE` varchar(20) NOT NULL DEFAULT 'be_company',
	`ENTERPRISE_NUMBER` varchar(30),
	`NAME` varchar(255) NOT NULL,
	`EMAIL` varchar(255),
	`TELEPHONE` varchar(30),
	`STREET` varchar(255),
	`HOUSE_NUMBER` varchar(20),
	`BOX` varchar(20),
	`POSTAL_CODE` varchar(20),
	`CITY` varchar(255),
	`COUNTRY` varchar(2) NOT NULL DEFAULT 'BE',
	`DEFAULT_CATEGORY` varchar(30),
	`DEFAULT_PROFESSIONAL_USE` tinyint NOT NULL DEFAULT 100,
	`DEFAULT_VAT_DEDUCTION` tinyint NOT NULL DEFAULT 100,
	`REMARKS` text,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `supplier_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `cost` MODIFY COLUMN `DESCRIPTION` varchar(255);--> statement-breakpoint
ALTER TABLE `cost` MODIFY COLUMN `CATEGORY` varchar(30) NOT NULL DEFAULT 'other';--> statement-breakpoint
ALTER TABLE `cost` ADD `BOOKING_DATE` date;--> statement-breakpoint
ALTER TABLE `cost` ADD `DUE_DATE` date;--> statement-breakpoint
ALTER TABLE `cost` ADD `REFERENCE` varchar(100);--> statement-breakpoint
ALTER TABLE `cost` ADD `VALID_VAT_INVOICE` tinyint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `cost` ADD `PROFESSIONAL_USE` tinyint DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE `cost` ADD `VAT_DEDUCTION` tinyint DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE `cost` ADD `AMOUNT_INCLUDES_VAT` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cost` ADD `VAT_RATE` tinyint DEFAULT 21 NOT NULL;--> statement-breakpoint
ALTER TABLE `cost` ADD `SUPPLIER_ID` bigint;--> statement-breakpoint
ALTER TABLE `cost` ADD `REMARKS` text;--> statement-breakpoint
CREATE INDEX `idx_supplier_name` ON `supplier` (`NAME`);--> statement-breakpoint
ALTER TABLE `cost` ADD CONSTRAINT `cost_SUPPLIER_ID_supplier_ID_fk` FOREIGN KEY (`SUPPLIER_ID`) REFERENCES `supplier`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX `idx_cost_supplier` ON `cost` (`SUPPLIER_ID`);