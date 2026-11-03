CREATE TABLE `cost` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`DATE` date NOT NULL,
	`DESCRIPTION` varchar(255) NOT NULL,
	`CATEGORY` varchar(20) NOT NULL DEFAULT 'other',
	`AMOUNT` decimal(10,2) NOT NULL,
	`COMMISSION_ID` bigint,
	`CREATED_BY` bigint,
	`CREATED_AT` timestamp NOT NULL DEFAULT (now()),
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `cost_ID` PRIMARY KEY(`ID`)
);
--> statement-breakpoint
ALTER TABLE `cost` ADD CONSTRAINT `cost_COMMISSION_ID_commission_ID_fk` FOREIGN KEY (`COMMISSION_ID`) REFERENCES `commission`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE `cost` ADD CONSTRAINT `cost_CREATED_BY_user_ID_fk` FOREIGN KEY (`CREATED_BY`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX `idx_cost_date` ON `cost` (`DATE`);--> statement-breakpoint
CREATE INDEX `idx_cost_commission` ON `cost` (`COMMISSION_ID`);