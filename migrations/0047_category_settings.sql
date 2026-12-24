CREATE TABLE `category_setting` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`CATEGORY` varchar(20) NOT NULL,
	`TYPE` varchar(10) NOT NULL,
	`PER_JOB` decimal(10,2),
	`PER_HOUR` decimal(10,2),
	`DELIVERY_DAYS` int,
	CONSTRAINT `category_setting_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_category_setting_category_type` UNIQUE(`CATEGORY`,`TYPE`)
);
