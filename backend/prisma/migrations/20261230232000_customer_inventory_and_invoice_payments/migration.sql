ALTER TABLE "CustomerWorkspaceProduct"
  ADD COLUMN "stockQuantity" DECIMAL(12,3) NOT NULL DEFAULT 0;

WITH normalized_items AS (
  SELECT
    invoice."accountId",
    regexp_replace(trim(item."productName"), '[[:space:]]+', ' ', 'g') AS "name",
    lower(regexp_replace(trim(item."productName"), '[[:space:]]+', ' ', 'g')) AS "nameKey",
    item."quantity",
    item."unitPrice",
    item."createdAt"
  FROM "CustomerWorkspaceInvoiceItem" AS item
  JOIN "CustomerWorkspaceInvoice" AS invoice ON invoice."id" = item."invoiceId"
  WHERE invoice."status" = 'POSTED'
), item_totals AS (
  SELECT "accountId", "nameKey", sum("quantity") AS "stockQuantity"
  FROM normalized_items
  GROUP BY "accountId", "nameKey"
), latest_items AS (
  SELECT DISTINCT ON ("accountId", "nameKey")
    "accountId", "name", "nameKey", "unitPrice"
  FROM normalized_items
  ORDER BY "accountId", "nameKey", "createdAt" DESC
)
INSERT INTO "CustomerWorkspaceProduct" (
  "id", "accountId", "name", "nameKey", "lastUnitPrice", "stockQuantity", "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid(), latest."accountId", latest."name", latest."nameKey", latest."unitPrice",
  totals."stockQuantity", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM latest_items AS latest
JOIN item_totals AS totals USING ("accountId", "nameKey")
ON CONFLICT ("accountId", "nameKey") DO UPDATE SET
  "stockQuantity" = EXCLUDED."stockQuantity",
  "name" = EXCLUDED."name",
  "lastUnitPrice" = EXCLUDED."lastUnitPrice",
  "updatedAt" = CURRENT_TIMESTAMP;

ALTER TABLE "CustomerWorkspacePayment"
  ADD COLUMN "invoiceId" UUID;

CREATE INDEX "CustomerWorkspacePayment_accountId_invoiceId_status_idx"
  ON "CustomerWorkspacePayment"("accountId", "invoiceId", "status");

ALTER TABLE "CustomerWorkspacePayment"
  ADD CONSTRAINT "CustomerWorkspacePayment_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "CustomerWorkspaceInvoice"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
