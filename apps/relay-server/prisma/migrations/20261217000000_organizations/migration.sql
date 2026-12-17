-- Fase 7b: organizaciones, miembros, dispositivos por miembro, invitaciones y auditoría.
-- Migración NO destructiva: solo crea tablas, índices y claves foráneas nuevas.
-- No modifica ni borra datos existentes; los dispositivos actuales quedan sin organización
-- (siguen con el plan del relay, RELAY_DEFAULT_PLAN).

-- CreateTable
CREATE TABLE "Organization" (
    "id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "plan" VARCHAR(16) NOT NULL,
    "maxDevicesPerMember" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgMember" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "role" VARCHAR(16) NOT NULL,
    "label" VARCHAR(64) NOT NULL,
    "primaryDeviceId" UUID NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "OrgMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgDevice" (
    "deviceId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "attachedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgDevice_pkey" PRIMARY KEY ("deviceId")
);

-- CreateTable
CREATE TABLE "OrgInvite" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "role" VARCHAR(16) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "OrgInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "actorType" VARCHAR(16) NOT NULL,
    "actorMemberId" UUID,
    "action" VARCHAR(32) NOT NULL,
    "targetMemberId" UUID,
    "targetDeviceId" UUID,
    "detail" VARCHAR(64),
    "prevHash" CHAR(64) NOT NULL,
    "hash" CHAR(64) NOT NULL,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrgMember_orgId_removedAt_idx" ON "OrgMember"("orgId", "removedAt");

-- CreateIndex
CREATE INDEX "OrgDevice_memberId_idx" ON "OrgDevice"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "OrgInvite_codeHash_key" ON "OrgInvite"("codeHash");

-- CreateIndex
CREATE INDEX "OrgInvite_orgId_idx" ON "OrgInvite"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_orgId_seq_key" ON "AuditEvent"("orgId", "seq");

-- AddForeignKey
ALTER TABLE "OrgMember" ADD CONSTRAINT "OrgMember_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgDevice" ADD CONSTRAINT "OrgDevice_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgDevice" ADD CONSTRAINT "OrgDevice_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "OrgMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgInvite" ADD CONSTRAINT "OrgInvite_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

