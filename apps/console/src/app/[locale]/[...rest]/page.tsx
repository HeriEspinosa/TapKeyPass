/**
 * Cualquier ruta desconocida bajo un idioma muestra el 404 localizado.
 * Autor: Ing. Heri Espinosa
 */
import { notFound } from 'next/navigation';

export default function CatchAllPage() {
  notFound();
}
