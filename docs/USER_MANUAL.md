# Manual de Usuario — TapKeyPass

**Autor:** Ing. Heri Espinosa  
**Idioma:** Español (Guía paso a paso pensada también como referencia directa de demostración y narración)

---

## 1. ¿Qué es TapKeyPass?

TapKeyPass te permite guardar las credenciales de todos tus servicios web (como **Google, AWS, GitHub, Facebook, Outlook o Hotmail**) de forma cifrada únicamente en tu teléfono móvil, y rellenar formularios en tu computadora con un solo toque, sin escribir contraseñas en el teclado y sin almacenarlas en el navegador.

---

## 2. Instalación Paso a Paso

### 2.1. Puesta en marcha del Servidor Relay local
1. Abre una terminal en la carpeta raíz del proyecto `Tap_key_pass`.
2. Instala las dependencias ejecutando:
   ```powershell
   pnpm install
   ```
3. Compila todos los módulos y genera el paquete de la extensión:
   ```powershell
   pnpm build
   ```
4. Inicia el servidor relay:
   ```powershell
   pnpm dev:relay
   ```
   Verás el mensaje `TapKeyPass Zero-Knowledge Relay Server activo` escuchando en el puerto `8787`.

### 2.2. Instalación de la Extensión en Google Chrome, Edge o Brave
1. Abre el navegador y escribe en la barra de direcciones: `chrome://extensions/`.
2. Activa el interruptor **Modo de desarrollador** en la esquina superior derecha.
3. Haz clic en **Cargar descomprimida**.
4. Selecciona la carpeta `apps/extension/dist`.
5. Haz clic en el ícono de piezas del navegador y fija **TapKeyPass** para tenerlo siempre a mano.

### 2.3. Inicio de la Aplicación Móvil
1. En una segunda terminal, ejecuta:
   ```powershell
   pnpm dev:mobile
   ```
2. Escanea el código QR de Expo con tu dispositivo (o presiona `a` para emulador Android / `i` para simulador iOS).

### 2.4. Apariencia: modo claro u oscuro
TapKeyPass sigue la apariencia de tu sistema. Si tu computadora o tu teléfono están en modo oscuro, verás el fondo verde pino con el acento lima; en modo claro, el fondo niebla con el acento verde bosque. No hay que configurar nada: cambia la apariencia del sistema y la extensión y la app se adaptan solas. Ambos modos cumplen el contraste WCAG AA.

El icono de TapKeyPass es un **teléfono con dientes de llave** y un punto lima: búscalo en la barra de extensiones del navegador (fíjalo con el icono de la pieza de rompecabezas) y en la pantalla de inicio del teléfono.

---

## 3. Uso Diario — Flujo Completo

### Paso 1: Desbloquear tu bóveda y guardar una cuenta
1. Abre **TapKeyPass** en tu móvil y pulsa **«Desbloquear con biometría»** (Face ID, huella o código del dispositivo).
2. Pulsa el botón **`+`** en la esquina inferior derecha.
3. Selecciona un servicio popular del carrusel (por ejemplo **GitHub**, **AWS** u **Outlook**); el logo vectorial, el color y el dominio se completarán automáticamente.
4. Escribe tu correo o usuario y pulsa **«Generar segura»** si deseas crear una contraseña fuerte de 22 caracteres aleatorios.
5. Pulsa **«Guardar cifrada»**.

### Paso 2: Vincular el móvil con la extensión mediante QR
1. Haz clic en el ícono de **TapKeyPass** en tu navegador.
2. Verifica la URL del servidor relay (por defecto `ws://127.0.0.1:8787/ws`; si usas un teléfono físico en la misma red Wi-Fi, ingresa `ws://<IP-DE-TU-PC>:8787/ws` y pulsa **Guardar relay**).
3. Pulsa **«Vincular app móvil (QR)»**. Aparecerá un código QR válido durante 90 segundos.
4. En tu móvil, entra a la pestaña **Escanear QR** y apunta la cámara al código QR de la pantalla.
5. En menos de un segundo, ambos dispositivos completarán el acuerdo criptográfico post-cuántico **ML-KEM-1024 + X25519** y mostrarán el estado **Emparejado**. La extensión indica en su encabezado la suite activa.
6. Por seguridad, el teléfono **nunca envía tu bóveda completa** al navegador: solo envía la cuenta que tú tocas y autorizas con biometría.

### Paso 3: Detectar campos y autocompletar en un toque
1. Navega en tu computadora hacia cualquier página de inicio de sesión o registro (por ejemplo `https://github.com/login`).
2. Abre la extensión **TapKeyPass** y pulsa **«Detectar y resaltar campos»**.
3. Verás que los campos de **Usuario / Correo** y **Contraseña** se rodean temporalmente con un borde de color y una etiqueta flotante **TapKeyPass** confirmando exactamente dónde se escribirán los datos.
4. En tu teléfono móvil aparecerá automáticamente el aviso verde **«Navegador listo para rellenar»** y las cuentas correspondientes a ese dominio subirán al primer lugar de la lista.
5. Toca la cuenta deseada y autoriza con tu huella o Face ID.
6. Al instante, la extensión borrará cualquier texto previo de los campos, inyectará tu correo y tu contraseña, notificará al framework web (React, Vue, Angular, etc.) y limpiará de memoria los secretos.

---

## 4. Protección Anti-Phishing

Si intentas enviar una credencial de `facebook.com` mientras la pestaña activa en tu navegador es un sitio clonado como `facebook.com.sitio-falso.net`:
- El móvil te mostrará una alerta de confirmación antes de enviarla.
- La extensión bloqueará automáticamente la inyección y mostrará el cuadro rojo **«Advertencia Anti-Phishing»** indicando ambos dominios para que puedas cancelar con un solo clic.

---

## 5. Respaldo y Restauración Cifrada (`.tkpv`)

1. En la app móvil, abre la pestaña **Sincronía**.
2. En la tarjeta **Respaldo cifrado (.tkpv — Argon2id)**, introduce una contraseña maestra de respaldo de al menos 8 caracteres.
3. Pulsa **«Exportar respaldo .tkpv»** para guardar o compartir tu archivo completamente cifrado.
4. Para restaurar tus cuentas en otro dispositivo, introduce la misma contraseña maestra y pulsa **«Importar respaldo .tkpv»**.

---

## 6. Solución de Problemas Frecuentes (Troubleshooting)

| Síntoma | Causa probable | Solución |
| :--- | :--- | :--- |
| El código QR indica que expiró | Pasaron más de 90 segundos desde su creación. | Pulsa **Regenerar código QR** en la extensión y vuelve a escanearlo. |
| El móvil no conecta al relay local | `127.0.0.1` apunta al propio teléfono, no a tu computadora. | Usa la IP LAN de tu computadora (ejemplo `ws://192.168.1.25:8787/ws`) y asegúrate de permitir el puerto `8787` en el firewall local. |
| No se detectaron campos en la pestaña | Estás en una página interna del navegador (`chrome://...`) o el formulario aún no se ha renderizado. | Navega a una página `https://` o `http://` con un formulario visible y vuelve a pulsar **Detectar y resaltar campos**. |
| La extensión bloqueó el autocompletado | El dominio de la credencial no coincide con la pestaña abierta. | Verifica la URL real en la barra del navegador para descartar phishing antes de autorizar cualquier excepción. |

---

**Documentado por Ing. Heri Espinosa.**
