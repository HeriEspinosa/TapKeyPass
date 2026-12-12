# Marca TapKeyPass — Dirección B · «Llave»

**Autor:** Ing. Heri Espinosa
**Estado:** aprobada el 12 de diciembre de 2026. Esta carpeta es la referencia de diseño del proyecto: la UI de la extensión, el móvil y la futura web se alinean con lo que dice este documento.

---

## 1. La idea en una frase

> **Tu teléfono es la llave.**

TapKeyPass no guarda tus contraseñas en la nube ni en el navegador: viven en tu teléfono, y el navegador solo recibe lo que apruebas con un toque. La marca cuenta exactamente eso.

## 2. Isotipo

El isotipo es el **contorno de un teléfono** cuyo **costado derecho tiene los dientes de una llave**. Dentro, un **punto lima**: la pantalla que se enciende cuando apruebas un inicio de sesión.

| Archivo (`design-app/logo/`) | Uso |
|---|---|
| `isotipo.svg` | Sobre fondos claros: contorno Pino, punto Bosque. |
| `isotipo-inverso.svg` | Sobre fondos oscuros: contorno Menta, punto Lima. |
| `logotipo.svg` | Isotipo + nombre «TapKeyPass» en Space Grotesk 700. |
| `app-icon.svg` | Icono de app móvil a sangre completa (el sistema aplica la máscara). |
| `app-icon-redondeado.svg` | Extensión del navegador, favicon y PWA (esquinas de 14/64). |
| `adaptive-foreground.svg` | Primer plano del icono adaptativo de Android (zona segura del 66 %). |

Los PNG **no se editan a mano**. Se generan desde estos SVG con:

```powershell
pnpm brand:assets
```

### Usos correctos
- Respetar un margen libre alrededor del isotipo igual al diámetro del punto.
- Tamaño mínimo: 16 px (icono de barra del navegador). Por debajo, los dientes se pierden.
- El nombre siempre se escribe **TapKeyPass** (T, K y P mayúsculas, sin espacios).

### Usos incorrectos
- No rotar, deformar ni rellenar el contorno del teléfono.
- No cambiar el punto por otro color que no sea Lima (oscuro) o Bosque (claro).
- No añadir degradados, sombras de neón, escudos ni candados al isotipo.
- No colocar el isotipo claro sobre fondos claros ni el inverso sobre fondos oscuros.

## 3. Color

Los colores **no se copian a mano en el código**: todos salen de `packages/design-tokens` (formato DTCG). El build de tokens comprueba el contraste WCAG AA de 48 combinaciones por esquema y falla si alguna no cumple.

| Nombre | Hex | Papel |
|---|---|---|
| Pino | `#0E1F1B` | Fondo nocturno de la marca; tinta en modo claro. |
| Niebla | `#F3F7F4` | Fondo en modo claro. |
| Lima | `#C8F03C` | Acento de marca en modo oscuro (botones con texto Pino). |
| Bosque | `#1F6B4A` | Acento de marca en modo claro (botones con texto blanco). |
| Musgo | `#4E6660` | Texto secundario en modo claro. |
| Salvia | `#9DB8AE` | Texto secundario en modo oscuro. |

Estados (cada uno con relleno, fondo suave y texto): **Cielo** (información), **Brote** (éxito), **Miel** (advertencia) y **Brasa** (peligro).

La marca es **nocturna por diseño**, pero la extensión, el móvil y el deck siguen el modo claro u oscuro del sistema. Ambos esquemas cumplen AA.

## 4. Tipografía

| Rol | Familia | Uso |
|---|---|---|
| Titulares | **Space Grotesk** 600/700 | Nombre de la marca, títulos de pantalla y del deck. |
| Texto e interfaz | **IBM Plex Sans** 400/600 | Todo el texto de lectura y los controles. |
| Códigos | **IBM Plex Mono** 400/500 | Códigos de seguridad, huellas, TOTP y dominios. |

Las tres son de licencia abierta (SIL OFL 1.1) y viajan empaquetadas con la extensión (`@fontsource/*`, solo subconjunto latino) y con la app móvil (`expo-font` + `@expo-google-fonts/*`). Si una fuente no carga, cada app cae en la fuente del sistema definida en los tokens sin romper la composición.

## 5. Voz y tono

- **Técnica pero clara.** Explicamos qué protege cada cosa sin jerga innecesaria.
- **Precisa.** Solo afirmamos lo que el código y las pruebas demuestran. Nada de «el más seguro del mundo».
- **Tranquila.** La seguridad no se vende con miedo.

| Sí | No |
|---|---|
| «Aprueba en tu teléfono con un toque.» | «¡Protección militar inquebrantable!» |
| «Tu contraseña nunca sale del teléfono.» | «Seguridad de nivel bancario.» |
| «Approve on your phone with one tap.» | «Unhackable vault.» |

## 6. Forma y movimiento

- Rectángulos con esquinas moderadas (6, 10, 12 y 16 px) y cortes precisos, como los dientes de la llave.
- Espaciado en base 4 (4, 8, 12, 16, 24, 32 px).
- Tamaño táctil mínimo de **44 px**.
- Animaciones de 120, 200 y 320 ms; todas se desactivan con `prefers-reduced-motion`.
- Iconografía: Lucide (trazo) para la interfaz; el isotipo es el único glifo propio.

## 7. Originalidad (regla del proyecto)

La identidad de TapKeyPass es **100 % propia**. No se reutilizan colores, nombres de sección, estructura de página, imágenes ni textos de otros gestores de contraseñas. Toda pieza nueva parte de la metáfora del **toque** y del **teléfono como llave**.
