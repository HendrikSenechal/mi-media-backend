CREATE TABLE `fiscal_quarter` (
	`YEAR` smallint NOT NULL,
	`QUARTER` tinyint NOT NULL,
	`CLOSED_BY` bigint,
	`CLOSED_AT` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `fiscal_quarter_YEAR_QUARTER_pk` PRIMARY KEY(`YEAR`,`QUARTER`)
);
--> statement-breakpoint
ALTER TABLE `fiscal_quarter` ADD CONSTRAINT `fiscal_quarter_CLOSED_BY_user_ID_fk` FOREIGN KEY (`CLOSED_BY`) REFERENCES `user`(`ID`) ON DELETE set null ON UPDATE restrict;