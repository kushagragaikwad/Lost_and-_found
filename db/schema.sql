-- Findwell Lost and Found System — MySQL 8.x Schema (InnoDB, utf8mb4)
-- Satisfies REQ-PERF-04 (indexed search & match queries) and SRS Section 4.1–4.8

CREATE DATABASE IF NOT EXISTS findwell CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE findwell;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('user', 'security', 'admin') NOT NULL DEFAULT 'user',
  phone VARCHAR(30) NULL,
  department VARCHAR(120) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  failed_logins INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at DATETIME NULL,
  INDEX idx_users_role (role),
  INDEX idx_users_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type ENUM('lost', 'found') NOT NULL,
  name VARCHAR(120) NOT NULL,
  category ENUM('Electronics', 'Documents', 'Accessories', 'Others') NOT NULL,
  description TEXT NOT NULL,
  event_date DATE NOT NULL,
  location VARCHAR(160) NOT NULL,
  status ENUM('active', 'matched', 'claimed', 'returned', 'closed', 'removed') NOT NULL DEFAULT 'active',
  owner_id INT NOT NULL,
  hidden_details TEXT NULL,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  moderation_state ENUM('ok', 'flagged', 'removed') NOT NULL DEFAULT 'ok',
  idempotency_key VARCHAR(128) NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_items_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_items_type_status_del (type, status, is_deleted),
  INDEX idx_items_category (category),
  INDEX idx_items_event_date (event_date),
  INDEX idx_items_location (location),
  INDEX idx_items_owner (owner_id),
  FULLTEXT INDEX ftx_items_search (name, description)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS item_images (
  id INT AUTO_INCREMENT PRIMARY KEY,
  item_id INT NOT NULL UNIQUE,
  mime VARCHAR(64) NOT NULL,
  bytes MEDIUMBLOB NULL,
  blob_url VARCHAR(512) NULL,
  width INT NOT NULL DEFAULT 0,
  height INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_item_images_item FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS matches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  lost_id INT NOT NULL,
  found_id INT NOT NULL,
  score INT NOT NULL,
  reasons JSON NOT NULL,
  status ENUM('suggested', 'dismissed', 'claimed') NOT NULL DEFAULT 'suggested',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_matches_pair (lost_id, found_id),
  CONSTRAINT fk_matches_lost FOREIGN KEY (lost_id) REFERENCES items(id) ON DELETE CASCADE,
  CONSTRAINT fk_matches_found FOREIGN KEY (found_id) REFERENCES items(id) ON DELETE CASCADE,
  INDEX idx_matches_score (score)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS claims (
  id INT AUTO_INCREMENT PRIMARY KEY,
  found_item_id INT NOT NULL,
  claimant_id INT NOT NULL,
  lost_item_id INT NULL,
  identifying_info TEXT NOT NULL,
  status ENUM('pending', 'approved', 'rejected', 'cancelled', 'returned') NOT NULL DEFAULT 'pending',
  decided_by INT NULL,
  decision_note TEXT NULL,
  decided_at DATETIME NULL,
  handover_name VARCHAR(120) NULL,
  handover_note TEXT NULL,
  id_checked TINYINT(1) NOT NULL DEFAULT 0,
  returned_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  pending_guard TINYINT AS (IF(status = 'pending', 1, NULL)) VIRTUAL,
  CONSTRAINT fk_claims_found FOREIGN KEY (found_item_id) REFERENCES items(id) ON DELETE CASCADE,
  CONSTRAINT fk_claims_claimant FOREIGN KEY (claimant_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_claims_lost FOREIGN KEY (lost_item_id) REFERENCES items(id) ON DELETE SET NULL,
  CONSTRAINT fk_claims_decider FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_claims_pending (found_item_id, claimant_id, pending_guard),
  INDEX idx_claims_found (found_item_id),
  INDEX idx_claims_claimant (claimant_id),
  INDEX idx_claims_status (status),
  INDEX idx_claims_found_claimant_status (found_item_id, claimant_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  type ENUM('match', 'claim_submitted', 'claim_approved', 'claim_rejected', 'item_returned', 'moderation', 'system') NOT NULL,
  title VARCHAR(180) NOT NULL,
  body TEXT NOT NULL,
  link VARCHAR(255) NOT NULL DEFAULT '/app#/notifications',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notif_user_read_date (user_id, is_read, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS flags (
  id INT AUTO_INCREMENT PRIMARY KEY,
  item_id INT NOT NULL,
  reporter_id INT NOT NULL,
  reason TEXT NOT NULL,
  status ENUM('open', 'dismissed', 'actioned') NOT NULL DEFAULT 'open',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_flags_item FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE,
  CONSTRAINT fk_flags_reporter FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_flags_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  actor_id INT NULL,
  actor_role VARCHAR(32) NOT NULL DEFAULT 'anonymous',
  action VARCHAR(80) NOT NULL,
  entity VARCHAR(60) NOT NULL,
  entity_id INT NULL,
  meta JSON NULL,
  ip VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_created (created_at),
  INDEX idx_audit_actor (actor_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  `key` VARCHAR(80) PRIMARY KEY,
  value JSON NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
