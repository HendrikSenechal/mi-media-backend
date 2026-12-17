ALTER TABLE `assignment` ADD `FEE` decimal(10,2);--> statement-breakpoint
ALTER TABLE `assignment` ADD `FEE_PAID_AT` datetime;--> statement-breakpoint
ALTER TABLE `assignment` ADD `DELIVERY_DUE` date;--> statement-breakpoint
ALTER TABLE `assignment` ADD `DELIVERABLES` smallint;--> statement-breakpoint
ALTER TABLE `commission` ADD `INVOICE_NUMBER` varchar(50);--> statement-breakpoint
CREATE INDEX `idx_assignment_delivery` ON `assignment` (`DELIVERY_DUE`);