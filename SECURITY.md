# Política de seguridad de TapKeyPass

**Autor:** Ing. Heri Espinosa
**Última actualización:** 17 de diciembre de 2026

TapKeyPass protege contraseñas. Un fallo de seguridad en este proyecto puede afectar a personas reales, así que agradecemos de verdad cada reporte hecho de forma responsable. Esta página explica cómo reportar un fallo, qué puedes esperar de nosotros y qué protección te damos mientras investigas de buena fe.

> **English summary.** Report vulnerabilities privately to **ing.espinosareyes@gmail.com**. We reply within **48 to 72 hours**. We follow coordinated disclosure (90 days by default), we offer safe harbor for good-faith research, and we credit reporters publicly in the *Agradecimientos* (Acknowledgments) section below. There is no paid bug bounty at this time. Reports in Spanish or English are welcome.

---

## 1. Cómo reportar un fallo

Envía un correo a **ing.espinosareyes@gmail.com** con el asunto `[SEGURIDAD] <resumen corto>`.

**No abras un issue público ni una pull request** con los detalles del fallo hasta que esté corregido y publicado. Un issue público avisa a los atacantes antes que a las personas que usan TapKeyPass.

Por ahora no publicamos una clave PGP. Si tu reporte incluye datos sensibles (por ejemplo, una prueba de concepto que funciona contra una instalación real), dilo en el primer correo sin adjuntar esos datos y acordamos un canal cifrado antes de que los envíes.

### Qué incluir

Para que podamos reproducir el fallo rápido, incluye todo lo que puedas de esta lista:

1. **Componente afectado:** extensión del navegador, aplicación móvil, servidor relay, consola de administración, sitio público o una librería compartida (`packages/*`).
2. **Versión o commit** donde lo encontraste, y navegador o sistema operativo si aplica.
3. **Descripción del fallo** y su impacto: qué puede hacer un atacante y qué necesita para lograrlo (por ejemplo, controlar el relay, tener una página web abierta en la misma pestaña o tener el teléfono desbloqueado en la mano).
4. **Pasos para reproducirlo**, idealmente con una prueba de concepto mínima.
5. **Tu propuesta de corrección**, si tienes una. Es opcional.
6. **Cómo quieres aparecer** en los agradecimientos: nombre, alias, enlace, o si prefieres no aparecer.

---

## 2. Qué puedes esperar de nosotros

| Momento | Compromiso |
| :--- | :--- |
| Acuse de recibo | Entre **48 y 72 horas** después de tu correo. |
| Evaluación inicial | Te decimos si podemos reproducir el fallo y su gravedad estimada (usamos CVSS 4.0 como referencia). |
| Durante la corrección | Te mantenemos al tanto del avance, al menos una vez cada dos semanas. |
| Publicación | Corregimos, publicamos la versión y luego publicamos el aviso de seguridad, con tu crédito si lo aceptas. |

### Divulgación coordinada

- El plazo por defecto es de **90 días** desde tu reporte hasta la publicación de los detalles.
- Si el fallo se está explotando activamente, publicamos antes, en cuanto haya una corrección o una medida para mitigarlo.
- Si la corrección necesita más tiempo (por ejemplo, porque depende de la revisión de una tienda de aplicaciones), lo hablamos contigo y acordamos una nueva fecha.
- Puedes publicar tu propio análisis después de que se publique el aviso.

### Recompensas

**Por ahora no hay recompensas económicas.** El reconocimiento es público: tu nombre o alias aparece en la sección de agradecimientos de esta página y en el aviso de seguridad. Si eso cambia en el futuro, lo anunciaremos aquí.

---

## 3. Puerto seguro para la investigación de buena fe

Si investigas y reportas siguiendo esta política, consideramos tu investigación **autorizada**. No emprenderemos acciones legales contra ti ni pediremos que otros lo hagan por esa investigación. Si un tercero inicia acciones legales por actividades que cumplieron esta política, lo diremos públicamente.

Para estar dentro del puerto seguro, te pedimos que:

- Pruebes contra **tu propia instalación**: un relay en tu máquina (`docker compose`), la extensión cargada sin empaquetar y la aplicación móvil en modo de desarrollo. El repositorio incluye un entorno de pruebas (`pnpm sandbox`) pensado para esto.
- No accedas a datos de otras personas, no los modifiques y no los guardes más allá de lo necesario para demostrar el fallo.
- No hagas pruebas de denegación de servicio ni pruebas de carga contra instalaciones que no son tuyas.
- No uses ingeniería social, phishing ni ataques físicos contra personas del proyecto o usuarios.
- Nos des un tiempo razonable para corregir antes de publicar nada (ver «Divulgación coordinada»).

---

## 4. Alcance

### Dentro del alcance

- Todo el código de este repositorio: `apps/extension`, `apps/mobile`, `apps/relay-server`, `apps/console`, `apps/web` y `packages/*`.
- El protocolo criptográfico descrito en [docs/TECHNICAL.md](docs/TECHNICAL.md): emparejamiento, canal híbrido, identidad de dispositivo, buzón cifrado, recuperación, llaves de acceso y auditoría encadenada.
- Las afirmaciones públicas de [docs/CLAIMS.md](docs/CLAIMS.md). Si demuestras que una afirmación es falsa, eso es un fallo de seguridad para nosotros.
- Los paquetes publicados de la extensión, su reproducibilidad y su firma: si un paquete publicado no coincide con el que sale del código, o si su atestación no se verifica con `gh attestation verify` (ver el manual de usuario, «Verificar una versión»), queremos saberlo.

### Fuera del alcance

- Instalaciones de terceros del relay o de la consola (repórtalas a quien las opera; si el fallo está en nuestro código, sí entra).
- Ataques que necesitan un teléfono **desbloqueado** en manos del atacante, o un sistema operativo o navegador ya comprometido con privilegios de administrador.
- Reportes generados solo por escáneres automáticos, sin un impacto demostrado.
- Ausencia de cabeceras o de buenas prácticas sin un ataque concreto que las aproveche.
- Fallos en dependencias de terceros que ya tienen un aviso público y una versión corregida que todavía no adoptamos. Avísanos igual, pero no lo tratamos como un hallazgo nuevo.

El modelo de amenazas completo, con lo que TapKeyPass protege y lo que no, está en [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

---

## 5. Versiones con soporte

| Versión | Recibe correcciones de seguridad |
| :--- | :--- |
| 1.0.x (la más reciente) | Sí |
| Versiones anteriores a 1.0 | No |

---

## Agradecimientos

<!-- Sin número a propósito: `security.txt` enlaza a `#agradecimientos`. -->

Aquí reconocemos públicamente a quienes reportaron fallos de seguridad de forma responsable.

*Todavía no hay reportes publicados. Tu nombre puede ser el primero.*

<!--
Formato de cada entrada (la más reciente arriba):
- AAAA-MM-DD — Nombre o alias (enlace opcional) — componente — resumen de una línea — aviso
-->

---

También publicamos esta información en formato estándar (RFC 9116) en `/.well-known/security.txt` del sitio público.

**Ing. Heri Espinosa**
