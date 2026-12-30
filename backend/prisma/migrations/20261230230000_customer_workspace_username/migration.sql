ALTER TABLE "CustomerWorkspaceAccount"
  ADD COLUMN "username" TEXT,
  ADD COLUMN "usernameKey" TEXT;

WITH account_names AS (
  SELECT
    "id",
    COALESCE(NULLIF(lower(regexp_replace("phone", '[^a-zA-Z0-9]', '', 'g')), ''),
      'customer_' || left(replace("id"::text, '-', ''), 8)) AS base_name,
    count(*) OVER (
      PARTITION BY lower(regexp_replace("phone", '[^a-zA-Z0-9]', '', 'g'))
    ) AS phone_count
  FROM "CustomerWorkspaceAccount"
)
UPDATE "CustomerWorkspaceAccount" AS account
SET
  "username" = CASE
    WHEN account_names.phone_count = 1 THEN account_names.base_name
    ELSE account_names.base_name || '_' || left(replace(account_names."id"::text, '-', ''), 8)
  END,
  "usernameKey" = CASE
    WHEN account_names.phone_count = 1 THEN account_names.base_name
    ELSE account_names.base_name || '_' || left(replace(account_names."id"::text, '-', ''), 8)
  END
FROM account_names
WHERE account."id" = account_names."id";

ALTER TABLE "CustomerWorkspaceAccount"
  ALTER COLUMN "username" SET NOT NULL,
  ALTER COLUMN "usernameKey" SET NOT NULL;

CREATE UNIQUE INDEX "CustomerWorkspaceAccount_usernameKey_key"
  ON "CustomerWorkspaceAccount"("usernameKey");
