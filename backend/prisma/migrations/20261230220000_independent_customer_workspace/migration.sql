CREATE TABLE "CustomerWorkspaceAccount" (
  "id" UUID NOT NULL,
  "registrationKey" TEXT NOT NULL,
  "businessName" TEXT NOT NULL,
  "businessNameKey" TEXT NOT NULL,
  "customerName" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerWorkspaceAccount_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomerWorkspaceAccount_registrationKey_key" UNIQUE ("registrationKey")
);

CREATE INDEX "CustomerWorkspaceAccount_businessNameKey_phone_idx"
  ON "CustomerWorkspaceAccount"("businessNameKey", "phone");

CREATE TABLE "CustomerWorkspaceInvoice" (
  "id" UUID NOT NULL,
  "accountId" UUID NOT NULL,
  "idempotencyKey" UUID NOT NULL,
  "invoiceNumber" TEXT,
  "notes" TEXT,
  "collectionDate" TIMESTAMP(3) NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "status" "RecordStatus" NOT NULL DEFAULT 'POSTED',
  "reversedAt" TIMESTAMP(3),
  "reversalReason" TEXT,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerWorkspaceInvoice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomerWorkspaceInvoice_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "CustomerWorkspaceAccount"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CustomerWorkspaceInvoice_accountId_idempotencyKey_key"
    UNIQUE ("accountId", "idempotencyKey"),
  CONSTRAINT "CustomerWorkspaceInvoice_accountId_invoiceNumber_key"
    UNIQUE ("accountId", "invoiceNumber")
);

CREATE INDEX "CustomerWorkspaceInvoice_accountId_collectionDate_createdAt_idx"
  ON "CustomerWorkspaceInvoice"("accountId", "collectionDate", "createdAt");

CREATE TABLE "CustomerWorkspaceInvoiceItem" (
  "id" UUID NOT NULL,
  "invoiceId" UUID NOT NULL,
  "productName" TEXT NOT NULL,
  "quantity" DECIMAL(12,3) NOT NULL,
  "unitPrice" DECIMAL(12,2),
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerWorkspaceInvoiceItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomerWorkspaceInvoiceItem_invoiceId_fkey"
    FOREIGN KEY ("invoiceId") REFERENCES "CustomerWorkspaceInvoice"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "CustomerWorkspaceInvoiceItem_invoiceId_idx"
  ON "CustomerWorkspaceInvoiceItem"("invoiceId");

CREATE TABLE "CustomerWorkspacePayment" (
  "id" UUID NOT NULL,
  "accountId" UUID NOT NULL,
  "idempotencyKey" UUID NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "paymentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "status" "RecordStatus" NOT NULL DEFAULT 'POSTED',
  "reversedAt" TIMESTAMP(3),
  "reversalReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerWorkspacePayment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomerWorkspacePayment_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "CustomerWorkspaceAccount"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CustomerWorkspacePayment_accountId_idempotencyKey_key"
    UNIQUE ("accountId", "idempotencyKey")
);

CREATE INDEX "CustomerWorkspacePayment_accountId_paymentDate_createdAt_idx"
  ON "CustomerWorkspacePayment"("accountId", "paymentDate", "createdAt");

ALTER TABLE "CreditEntry"
  ADD COLUMN "workspaceTransferredAt" TIMESTAMP(3);

ALTER TABLE "Payment"
  ADD COLUMN "workspaceTransferredAt" TIMESTAMP(3);

ALTER TABLE "CustomerOrder"
  ADD COLUMN "workspaceTransferredAt" TIMESTAMP(3);

INSERT INTO "CustomerWorkspaceAccount" (
  "id", "registrationKey", "businessName", "businessNameKey", "customerName", "phone",
  "passwordHash", "currency", "isActive", "createdAt", "updatedAt"
)
SELECT
  ca."id",
  'legacy:' || ca."id"::text,
  b."name",
  lower(regexp_replace(trim(b."name"), '\s+', ' ', 'g')),
  c."name",
  c."phone",
  ca."passwordHash",
  b."currency",
  true,
  ca."createdAt",
  CURRENT_TIMESTAMP
FROM "CustomerAccount" ca
JOIN "Business" b ON b."id" = ca."businessId"
JOIN "Customer" c ON c."id" = ca."customerId";

INSERT INTO "CustomerWorkspaceInvoice" (
  "id", "accountId", "idempotencyKey", "invoiceNumber", "notes",
  "collectionDate", "amount", "status", "reversedAt", "reversalReason",
  "submittedAt", "createdAt", "updatedAt"
)
SELECT
  o."id",
  ca."id",
  o."idempotencyKey",
  o."invoiceNumber",
  o."notes",
  COALESCE(o."collectionDate", o."submittedAt"),
  ce."amount",
  ce."status",
  ce."reversedAt",
  ce."reversalReason",
  o."submittedAt",
  o."createdAt",
  o."updatedAt"
FROM "CustomerOrder" o
JOIN "CustomerAccount" ca
  ON ca."businessId" = o."businessId"
  AND ca."customerId" = o."customerId"
JOIN "OrderFinancialLink" l
  ON l."businessId" = o."businessId"
  AND l."orderId" = o."id"
JOIN "CreditEntry" ce
  ON ce."businessId" = l."businessId"
  AND ce."id" = l."creditEntryId"
  AND ce."createdByCustomerAccountId" = ca."id"
WHERE o."type" = 'ALREADY_TAKEN';

INSERT INTO "CustomerWorkspaceInvoice" (
  "id", "accountId", "idempotencyKey", "invoiceNumber", "notes",
  "collectionDate", "amount", "status", "reversedAt", "reversalReason",
  "submittedAt", "createdAt", "updatedAt"
)
SELECT
  ce."id",
  ca."id",
  ce."id",
  NULL,
  ce."description",
  ce."entryDate",
  ce."amount",
  ce."status",
  ce."reversedAt",
  ce."reversalReason",
  ce."createdAt",
  ce."createdAt",
  ce."createdAt"
FROM "CreditEntry" ce
JOIN "CustomerAccount" ca ON ca."id" = ce."createdByCustomerAccountId"
WHERE ce."createdByCustomerAccountId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "OrderFinancialLink" l
    JOIN "CustomerWorkspaceInvoice" i ON i."id" = l."orderId"
    WHERE l."businessId" = ce."businessId"
      AND l."creditEntryId" = ce."id"
  );

INSERT INTO "CustomerWorkspaceInvoiceItem" (
  "id", "invoiceId", "productName", "quantity", "unitPrice", "notes", "createdAt"
)
SELECT
  i."id",
  o."id",
  i."productName",
  i."quantity",
  COALESCE(i."confirmedUnitPrice", i."expectedUnitPrice"),
  i."notes",
  i."createdAt"
FROM "CustomerOrderItem" i
JOIN "CustomerOrder" o ON o."id" = i."orderId"
JOIN "CustomerAccount" ca
  ON ca."businessId" = o."businessId"
  AND ca."customerId" = o."customerId"
JOIN "OrderFinancialLink" l
  ON l."businessId" = o."businessId"
  AND l."orderId" = o."id"
JOIN "CreditEntry" ce
  ON ce."businessId" = l."businessId"
  AND ce."id" = l."creditEntryId"
  AND ce."createdByCustomerAccountId" = ca."id"
WHERE o."type" = 'ALREADY_TAKEN';

INSERT INTO "CustomerWorkspacePayment" (
  "id", "accountId", "idempotencyKey", "amount", "paymentDate", "status",
  "reversedAt", "reversalReason", "createdAt"
)
SELECT
  p."id",
  ca."id",
  p."idempotencyKey",
  p."amount",
  p."paymentDate",
  p."status",
  p."reversedAt",
  p."reversalReason",
  p."createdAt"
FROM "Payment" p
JOIN "CustomerAccount" ca ON ca."id" = p."createdByCustomerAccountId";

UPDATE "CreditEntry" ce
SET "workspaceTransferredAt" = CURRENT_TIMESTAMP
WHERE ce."createdByCustomerAccountId" IS NOT NULL
  AND EXISTS (SELECT 1 FROM "CustomerWorkspaceAccount" a WHERE a."id" = ce."createdByCustomerAccountId");

UPDATE "Payment"
SET "workspaceTransferredAt" = CURRENT_TIMESTAMP
WHERE "createdByCustomerAccountId" IS NOT NULL;

UPDATE "CustomerOrder" o
SET "workspaceTransferredAt" = CURRENT_TIMESTAMP
WHERE EXISTS (
  SELECT 1
  FROM "CustomerWorkspaceInvoice" i
  WHERE i."id" = o."id"
);

UPDATE "CustomerAccount"
SET "isActive" = false;
