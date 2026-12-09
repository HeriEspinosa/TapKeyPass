/**
 * Configuración Playwright para pruebas E2E reales de Extensión Manifest V3 y Reproductor Demo.
 * Autor: Ing. Heri Espinosa
 */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
});
