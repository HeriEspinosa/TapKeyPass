-- Fase 7a: aprobación de dispositivos por un administrador (RELAY_POLICY_DEVICE_APPROVAL).
-- Migración NO destructiva: solo añade una columna con valor por defecto y un índice.
-- Los dispositivos existentes quedan aprobados ('approved'), así que nada cambia para ellos.

-- AlterTable
ALTER TABLE "Device" ADD COLUMN "approval" VARCHAR(16) NOT NULL DEFAULT 'approved';

-- CreateIndex
CREATE INDEX "Device_approval_idx" ON "Device"("approval");
