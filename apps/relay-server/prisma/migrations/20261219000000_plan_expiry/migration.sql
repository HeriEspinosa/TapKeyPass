-- Planes individuales y suscripciones: fecha de fin del periodo pagado de una organización.
-- Migración NO destructiva: añade una columna opcional. Las organizaciones existentes quedan con
-- NULL (su plan no caduca), es decir, exactamente como antes.

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "planExpiresAt" TIMESTAMP(3);
