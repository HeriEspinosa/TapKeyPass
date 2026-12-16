/**
 * 404 para direcciones que no pasan por el enrutado de idioma (por ejemplo, un archivo con
 * extensión que no existe). Bilingüe porque aquí no hay idioma en la URL.
 * Autor: Ing. Heri Espinosa
 */
import '../common/theme/globals.css';

export default function GlobalNotFound() {
  return (
    <html lang="es">
      <body className="flex min-h-dvh items-center justify-center bg-surface p-6 text-ink">
        <main className="max-w-md text-center">
          <h1 className="font-display text-3xl font-bold">Página no encontrada</h1>
          <p className="mt-3 text-muted" lang="en">
            Page not found.
          </p>
          <p className="mt-6 flex justify-center gap-4">
            <a href="/es" className="font-semibold text-brand-ink underline underline-offset-4">
              Ir al inicio
            </a>
            <a href="/en" lang="en" className="font-semibold text-brand-ink underline underline-offset-4">
              Go home
            </a>
          </p>
        </main>
      </body>
    </html>
  );
}
