-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Device" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "platform" VARCHAR(32) NOT NULL,
    "identity" JSONB NOT NULL,
    "prekey" JSONB NOT NULL,
    "pushToken" VARCHAR(128),
    "createdAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "Device_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthChallenge" (
    "id" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "nonce" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuthChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccessToken" (
    "tokenHash" CHAR(64) NOT NULL,
    "deviceId" UUID NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccessToken_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "MailboxItem" (
    "id" UUID NOT NULL,
    "envelopeId" UUID NOT NULL,
    "recipientDeviceId" UUID NOT NULL,
    "senderDeviceId" UUID NOT NULL,
    "kind" VARCHAR(32) NOT NULL,
    "envelope" JSONB NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MailboxItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecoveryBackup" (
    "id" VARCHAR(32) NOT NULL,
    "authKeyHash" CHAR(64) NOT NULL,
    "backup" JSONB NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecoveryBackup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Device_accountId_idx" ON "Device"("accountId");

-- CreateIndex
CREATE INDEX "AuthChallenge_expiresAt_idx" ON "AuthChallenge"("expiresAt");

-- CreateIndex
CREATE INDEX "AccessToken_deviceId_idx" ON "AccessToken"("deviceId");

-- CreateIndex
CREATE INDEX "AccessToken_expiresAt_idx" ON "AccessToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "MailboxItem_envelopeId_key" ON "MailboxItem"("envelopeId");

-- CreateIndex
CREATE INDEX "MailboxItem_recipientDeviceId_expiresAt_idx" ON "MailboxItem"("recipientDeviceId", "expiresAt");

-- CreateIndex
CREATE INDEX "MailboxItem_expiresAt_idx" ON "MailboxItem"("expiresAt");

-- AddForeignKey
ALTER TABLE "Device" ADD CONSTRAINT "Device_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailboxItem" ADD CONSTRAINT "MailboxItem_recipientDeviceId_fkey" FOREIGN KEY ("recipientDeviceId") REFERENCES "Device"("id") ON DELETE CASCADE ON UPDATE CASCADE;
