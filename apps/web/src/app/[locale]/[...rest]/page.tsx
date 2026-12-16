/**
 * Cualquier ruta desconocida bajo un idioma muestra el 404 localizado (`[locale]/not-found.tsx`).
 * Autor: Ing. Heri Espinosa
 */
import { notFound } from 'next/navigation';

export default function CatchAllPage() {
  notFound();
}
