CREATE TABLE `page_text` (
	`ID` bigint AUTO_INCREMENT NOT NULL,
	`PAGE` varchar(50) NOT NULL,
	`TEXT_KEY` varchar(150) NOT NULL,
	`LANG` varchar(5) NOT NULL,
	`VALUE` text NOT NULL,
	`UPDATED_AT` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `page_text_ID` PRIMARY KEY(`ID`),
	CONSTRAINT `idx_page_text_key_lang` UNIQUE(`TEXT_KEY`,`LANG`)
);
