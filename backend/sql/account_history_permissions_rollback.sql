-- Rollback for account_history_permissions.sql.
-- Removes only the account-history policy. No grants were added, so none are
-- revoked. GET /me/purchases keeps working through its own buyer filter.
-- Safe to run more than once.

BEGIN;
DROP POLICY IF EXISTS account_history_purchase_participants ON commerce.purchases;
COMMIT;
