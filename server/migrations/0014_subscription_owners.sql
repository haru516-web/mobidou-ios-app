-- A "restore purchases" can move an auto-renewing subscription to another account (the app was reinstalled).
-- One row per moved subscription. No foreign key on purpose: it is still needed after an account is deleted.
CREATE TABLE IF NOT EXISTS subscription_owners (
  original_transaction_id TEXT PRIMARY KEY,
  -- The account id written into the subscription's transactions; the row applies to those transactions.
  app_account_token TEXT NOT NULL,
  -- The account that has the plan now, and the one that had it before the latest move.
  user_id TEXT NOT NULL,
  previous_user_id TEXT NOT NULL,
  -- Billing periods that began at or before this get no monthly 木札 again.
  moved_period_start TEXT NOT NULL,
  -- The latest two moves that count towards the limit (a return to the buying account does not).
  last_move_at TEXT,
  earlier_move_at TEXT
);
