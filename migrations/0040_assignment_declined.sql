ALTER TABLE `assignment` ADD `DECLINED_BY` bigint;--> statement-breakpoint
ALTER TABLE `assignment` ADD `DECLINED_AT` datetime;--> statement-breakpoint
ALTER TABLE `assignment` ADD CONSTRAINT `assignment_DECLINED_BY_user_ID_fk` FOREIGN KEY (`DECLINED_BY`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE restrict;