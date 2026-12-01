-- Migration aman: hanya MEMBUAT tabel baru milik panel, tidak mengubah tabel gamemode.
CREATE TABLE IF NOT EXISTS `panel_audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actor_ucp` VARCHAR(22) NOT NULL,
  `actor_level` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `action` VARCHAR(32) NOT NULL,
  `target_pid` INT NULL,
  `target_name` VARCHAR(64) NULL,
  `field_name` VARCHAR(40) NULL,
  `old_value` VARCHAR(255) NULL,
  `new_value` VARCHAR(255) NULL,
  `note` VARCHAR(255) NULL,
  `ip` VARCHAR(45) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_actor` (`actor_ucp`),
  KEY `idx_target` (`target_pid`),
  KEY `idx_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `panel_login_attempts` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ucp` VARCHAR(22) NOT NULL,
  `ip` VARCHAR(45) NOT NULL,
  `success` TINYINT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ip` (`ip`,`created_at`),
  KEY `idx_ucp` (`ucp`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
