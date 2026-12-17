-- Fase 7c: consola de administración con SSO (OIDC) y actor `sso` en la auditoría.
-- Migración NO destructiva: añade una columna opcional (AuditEvent.actorRef) y crea las tablas
-- OrgSsoConfig y ConsoleSession con sus índices. No modifica ni borra datos existentes: los
-- eventos de auditoría anteriores conservan su hash (actorRef queda vacío para ellos).

-- AlterTable
ALTER TABLE "AuditEvent" ADD COLUMN     "actorRef" CHAR(32);

-- CreateTable
CREATE TABLE "OrgSsoConfig" (
    "orgId" UUID NOT NULL,
    "issuer" VARCHAR(512) NOT NULL,
    "clientId" VARCHAR(255) NOT NULL,
    "groupsClaim" VARCHAR(64) NOT NULL,
    "grants" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgSsoConfig_pkey" PRIMARY KEY ("orgId")
);

-- CreateTable
CREATE TABLE "ConsoleSession" (
    "tokenHash" CHAR(64) NOT NULL,
    "idTokenHash" CHAR(64) NOT NULL,
    "issuer" VARCHAR(512) NOT NULL,
    "clientId" VARCHAR(255) NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "ref" CHAR(32) NOT NULL,
    "email" VARCHAR(254),
    "groups" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "ConsoleSession_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateIndex
CREATE INDEX "OrgSsoConfig_issuer_idx" ON "OrgSsoConfig"("issuer");

-- CreateIndex
CREATE UNIQUE INDEX "ConsoleSession_idTokenHash_key" ON "ConsoleSession"("idTokenHash");

-- CreateIndex
CREATE INDEX "ConsoleSession_expiresAt_idx" ON "ConsoleSession"("expiresAt");

-- AddForeignKey
ALTER TABLE "OrgSsoConfig" ADD CONSTRAINT "OrgSsoConfig_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

