# Guía de Pruebas Locales antes de Producción

**Autor:** Ing. Heri Espinosa
**Versión del proyecto:** 1.0.0
**Para quién:** quien mantiene TapKeyPass y quiere comprobar la aplicación móvil, la extensión, el relay y el sitio en su propio equipo antes de desplegar.

Esta guía va de lo automático a lo manual. Cada fase se apoya en la anterior: síguelas en orden. Todos los comandos son de PowerShell y se ejecutan desde la raíz del proyecto, salvo que se indique otra carpeta.

> **Dos detalles que conviene saber desde el principio:**
> - `pnpm dev:relay` **no lee el archivo `.env`**: solo ve las variables de la sesión de PowerShell. El archivo `.env` lo usa Docker Compose. Por eso aquí el relay se levanta con Docker.
> - El servicio `postgres` de `docker-compose.yml` no publica su puerto en tu equipo, a propósito: en producción la base de datos solo es accesible dentro de la red de Docker. Para las pruebas de la base de datos se usa un contenedor temporal aparte.

En los ejemplos, la IP local del PC es `192.168.1.50`. Cámbiala por la tuya en todos los comandos.

---

## Fase 0 · Preparación (una sola vez)

### Paso 1: Instalar las herramientas

- Node.js 24 y pnpm 12.11.2.
- Docker Desktop, abierto.
- Chrome y Firefox 142 o posterior.
- Un teléfono con **Expo Go** de la versión del SDK 58.
- El teléfono y el PC conectados a la **misma red Wi-Fi**.

### Paso 2: Averiguar la IP local del PC

Ejecuta `ipconfig` y anota la «Dirección IPv4» del adaptador Wi-Fi.

### Paso 3: Instalar las dependencias

```powershell
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
```

---

## Fase 1 · Pruebas automáticas

### Paso 1: Verificación completa

Cada línea debe terminar sin errores:

```powershell
pnpm release:version          # "Versión 1.0.0 en 11 piezas."
pnpm build                    # 8 de 8 tareas
pnpm typecheck                # 11 de 11 tareas
pnpm lint                     # sin mensajes
pnpm test                     # todas pasan; el relay omite 34 (son las de PostgreSQL, paso 2)
pnpm test:tools               # 10 de 10
pnpm --filter @tapkeypass/mobile bundle:check   # "Exported: dist" (paquetes de Android e iOS)
pnpm test:e2e                 # 48 de 48; tarda unos 4 minutos, no toques el navegador que abre
pnpm audit:security           # termina sin error: "2 ignored" es la excepción documentada de domutils
pnpm --filter @tapkeypass/extension build:firefox
pnpm --filter @tapkeypass/extension lint:firefox   # errors 0
pnpm release:sbom             # "Todas las dependencias ... compatibles con la AGPL"
```

### Paso 2: Pruebas del relay contra PostgreSQL real

Usan un contenedor temporal, separado de tus otros proyectos, que se borra solo al detenerlo:

```powershell
docker run -d --rm --name tkp-test-pg -e POSTGRES_USER=tkp -e POSTGRES_PASSWORD=solo-pruebas -e POSTGRES_DB=tkp_test -p 55499:5432 postgres:17.11-alpine
Start-Sleep 8
$env:DATABASE_URL = "postgresql://tkp:solo-pruebas@127.0.0.1:55499/tkp_test"
pnpm --filter @tapkeypass/relay-server prisma:migrate:deploy
$env:TEST_DATABASE_URL = $env:DATABASE_URL
pnpm --filter @tapkeypass/relay-server test        # 98 passed, 0 skipped
docker stop tkp-test-pg
Remove-Item Env:DATABASE_URL, Env:TEST_DATABASE_URL
```

### Paso 3: Reproducibilidad del paquete de la extensión

```powershell
pnpm release:extension
pnpm --filter @tapkeypass/extension build
pnpm --filter @tapkeypass/extension build:firefox
pnpm release:extension --check   # "Empaquetado reproducible: los SHA-256 coinciden."
```

---

## Fase 2 · Levantar el relay como en producción

### Paso 1: Crear el archivo de entorno

```powershell
Copy-Item .env.example .env
```

Si ya existe, no lo sobrescribas: edítalo.

### Paso 2: Generar la contraseña de la base de datos y el token de administración

```powershell
node -e "console.log('POSTGRES_PASSWORD=' + require('crypto').randomBytes(24).toString('base64url'))"
$token = node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
node -e "console.log('RELAY_ADMIN_TOKEN_SHA256=' + require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" $token
```

`$token` es tu contraseña de administrador durante esta sesión de PowerShell. En el archivo `.env` solo se guarda su huella SHA-256.

### Paso 3: Editar el archivo `.env`

```
POSTGRES_PASSWORD=<la que generaste>
RELAY_ADMIN_TOKEN_SHA256=<la huella que generaste>
RELAY_BIND_IP=0.0.0.0
RELAY_DEFAULT_PLAN=free
```

- `RELAY_BIND_IP=0.0.0.0` permite que el teléfono alcance el relay.
- `RELAY_DEFAULT_PLAN=free` sirve para comprobar que el plan Plus desbloquea funciones.

### Paso 4: Arrancar el relay

```powershell
docker compose up -d --build relay-server
```

Docker levanta PostgreSQL, aplica las migraciones y arranca el relay.

### Paso 5: Comprobar que responde

```powershell
Invoke-RestMethod http://127.0.0.1:8787/health
```

Debe decir `mailbox: persistent` e incluir la licencia y el enlace al código.

### Paso 6: Abrir el puerto en el firewall

Primero prueba el Paso 7: Docker Desktop suele crear su propio permiso y este paso sobra. Si el teléfono no llega al relay, comprueba con `Get-NetConnectionProfile` que tu Wi-Fi es `Private` (la regla no actúa en redes `Public`) y ejecuta en PowerShell como administrador:

```powershell
New-NetFirewallRule -DisplayName "TapKeyPass relay (pruebas)" -Direction Inbound -Protocol TCP -LocalPort 8787 -Action Allow -Profile Private
```

### Paso 7: Comprobar desde el teléfono

En el navegador del teléfono, abre `http://192.168.1.50:8787/health`. Debe verse el mismo resultado.

---

## Fase 3 · La extensión en Chrome (compilación de desarrollo)

1. Ejecuta `pnpm --filter @tapkeypass/extension build`.
2. En Chrome, abre `chrome://extensions` y activa **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida** y elige la carpeta `apps/extension/dist`.
4. Fija el icono de TapKeyPass y abre la ventana de la extensión.
5. En el campo del relay escribe `ws://192.168.1.50:8787/ws` y guarda. Esa dirección viaja dentro del código QR: el teléfono no puede usar `127.0.0.1`.

---

## Fase 4 · La app en el teléfono (Expo Go)

1. Crea el archivo `apps/mobile/.env` con:
   ```
   EXPO_PUBLIC_APP_ENV=development
   EXPO_PUBLIC_RELAY_URL=ws://192.168.1.50:8787/ws
   ```
2. Indica a Expo la IP del PC y arranca la app. La primera línea evita que elija la de otro adaptador (VMware, WSL, Docker):
   ```powershell
   $env:REACT_NATIVE_PACKAGER_HOSTNAME = "192.168.1.50"
   pnpm dev:mobile
   ```
3. Escanea el código de Expo: con Expo Go en Android, o con la cámara en iOS.
4. Desbloquea con tu huella, tu cara o el PIN del teléfono (debe tener bloqueo de pantalla). La primera vez se crea la bóveda.
5. Añade dos o tres credenciales de prueba. Una de ellas para el sandbox: dominio `127.0.0.1`, con cualquier usuario y contraseña.

Expo Go no recibe avisos push y muestra un aviso sobre `expo-notifications`: es normal. Esa parte se prueba en la Fase 11.

**Con un emulador de Android** (sirve para ver la app; para emparejar hace falta la cámara de un teléfono): si aparece «Compiling JS failed» con una línea distinta cada vez, la red del emulador está cortando el paquete. Ejecuta `adb reverse tcp:8081 tcp:8081` y abre `exp://127.0.0.1:8081`.

---

## Fase 5 · Flujos principales

Arranca el sandbox en otra terminal:

```powershell
pnpm sandbox
```

Marca cada prueba:

| # | Prueba | Cómo | Resultado esperado |
| :--- | :--- | :--- | :--- |
| 1 | Emparejar | En la extensión, «Generar QR». En la app, la pestaña Escáner. | Los dos muestran el **mismo código de seguridad**; lo confirmas en el teléfono. |
| 2 | Rellenar | Abre `http://127.0.0.1:4177/login` y pulsa el icono de la extensión o `Alt+Shift+K`. | El teléfono pide biometría y el formulario se rellena. |
| 3 | Reconectar sin QR | Cierra Chrome por completo, vuelve a abrirlo y repite la prueba 2. | Funciona sin volver a escanear. |
| 4 | Guardar un inicio nuevo | En `/register`, escribe un usuario y una contraseña a mano y envía. | Aparece el aviso «Guardar» en la página; el teléfono lo guarda con biometría. |
| 5 | Código 2FA | Crea en la app una credencial con TOTP y abre `/otp`. | El código llega al campo. |
| 6 | Antiphishing | Abre `/phishing`. | Aviso de dominio que no coincide; no se envía nada. |
| 7 | Shadow DOM | Abre `/shadow-dom`. | Rellena dentro del componente. |
| 8 | Llaves de acceso | Activa «Llaves de acceso con el teléfono» en la extensión. Abre `http://localhost:4177/passkey` (con **localhost**, no con la IP). Registra una llave y entra con ella. | El teléfono crea la llave y después firma el inicio de sesión. |
| 9 | Salud | Pestaña Salud. | Puntaje y avisos de contraseñas débiles o repetidas. |
| 10 | Respaldo `.tkpv` | En Sincronía, exporta con una contraseña y luego importa. | «Importados N elementos». |
| 11 | Kit de recuperación | En Sincronía, activa la recuperación en línea. | Con el plan `free` **debe fallar** con «el plan no incluye esa función». Es lo correcto: se usa en la Fase 6. |
| 12 | Revocar | En la app, desvincula el navegador. | La extensión queda «sin vincular» y rellenar se rechaza. |

Antes de pasar a la Fase 6, vuelve a emparejar (prueba 1).

---

## Fase 6 · Plus individual, caducidad y límites

Usa la misma terminal donde guardaste `$token`.

### Paso 1: Crear la compra Plus y su código de dueño

```powershell
$relay = "http://127.0.0.1:8787"
$admin = @{ Authorization = "Bearer $token" }
$exp = [DateTimeOffset]::UtcNow.AddDays(30).ToUnixTimeMilliseconds()

$org = Invoke-RestMethod -Method Post -Uri "$relay/v1/admin/orgs" -Headers $admin -ContentType 'application/json' -Body (@{ name = 'Plus · prueba'; plan = 'plus'; planExpiresAt = $exp } | ConvertTo-Json)
$orgId = $org.organization.orgId
$invite = Invoke-RestMethod -Method Post -Uri "$relay/v1/admin/orgs/$orgId/invites" -Headers $admin -ContentType 'application/json' -Body (@{ role = 'owner' } | ConvertTo-Json)
$invite.code
```

### Paso 2: Unirse desde el teléfono

1. En la app, ve a **Sincronía → Organización**.
2. Pega el código, escribe un nombre y toca **Unirme**.
3. Con el navegador conectado, toca **Sumar mis dispositivos**.

### Paso 3: Comprobar que Plus desbloquea la recuperación

Vuelve a activar el **kit de recuperación**. Ahora debe funcionar, porque cuenta el plan de tu teléfono.

### Paso 4: Comprobar el límite de una persona

Este comando debe responder con un error 403, `ORG_PERMISSION_DENIED`:

```powershell
Invoke-RestMethod -Method Post -Uri "$relay/v1/admin/orgs/$orgId/invites" -Headers $admin -ContentType 'application/json' -Body (@{ role = 'member' } | ConvertTo-Json)
```

### Paso 5: Comprobar la caducidad

1. Pon la fecha de fin en el pasado:
   ```powershell
   $past = [DateTimeOffset]::UtcNow.AddMinutes(-1).ToUnixTimeMilliseconds()
   Invoke-RestMethod -Method Put -Uri "$relay/v1/admin/orgs/$orgId" -Headers $admin -ContentType 'application/json' -Body (@{ planExpiresAt = $past } | ConvertTo-Json)
   ```
2. Desactiva y vuelve a activar la recuperación: debe fallar por el plan.
3. Renueva con `planExpiresAt = $exp` y vuelve a probar: funciona.

### Paso 6: Comprobar la auditoría

```powershell
Invoke-RestMethod "$relay/v1/admin/orgs/$orgId/audit/verify" -Headers $admin
```

Debe responder `ok: True`.

---

## Fase 7 · Borrar los datos del relay

1. Anota los dispositivos registrados:
   ```powershell
   (Invoke-RestMethod "$relay/v1/admin/devices?includeRevoked=true" -Headers $admin).devices | Format-Table deviceId, platform
   ```
2. En la app, ve a **Sincronía → Tus datos en el relay → Borrar mis datos del relay**.
3. Confirma y verifica con biometría. Debe aparecer «Listo: el relay ya no guarda datos de este teléfono».
4. Comprueba en el relay:
   - repite el comando del punto 1: el teléfono **ya no aparece**;
   - `Invoke-RestMethod "$relay/v1/admin/orgs/$orgId/members" -Headers $admin` devuelve una lista vacía;
   - la verificación de la auditoría de la Fase 6 sigue dando `ok: True`.
5. La extensión queda «sin vincular». Tu bóveda sigue en el teléfono.
6. **Prueba sin conexión:** apaga el Wi-Fi del teléfono y repite el borrado. Debe fallar sin cambiar nada, y el respaldo en línea sigue existiendo.

---

## Fase 8 · Firefox

1. Ejecuta `pnpm --filter @tapkeypass/extension build:firefox`.
2. En Firefox, abre `about:debugging` → **Este Firefox** → **Cargar complemento temporal…**.
3. Elige `apps/extension/dist-firefox/manifest.json`.
4. Pon el relay `ws://192.168.1.50:8787/ws` y repite las pruebas 1, 2 y 6 de la Fase 5. Así confirmas que el relay acepta el origen `moz-extension://`.

---

## Fase 9 · Sitio web (compilación de producción)

```powershell
pnpm --filter @tapkeypass/web build
pnpm --filter @tapkeypass/web start      # http://localhost:3000
```

Revisa:

- `/es` y `/en`, con el pie que enlaza a **Código fuente** y a **Borrar tus datos**;
- `/es/legal/deletion`;
- `/.well-known/security.txt`;
- `/es/pricing`;
- en las herramientas de desarrollo de Chrome, **Lighthouse** sobre la portada (objetivo: 95 o más).

**Prueba opcional de precios:** en `apps/web/config/pricing.json`, pon un enlace de pago de un dominio que no sea del proveedor y vuelve a compilar. La compilación debe fallar e indicar el campo.

---

## Fase 10 · Versiones de tienda (sin publicar)

### Paso 1: La extensión

```powershell
$env:TKP_RELAY_URL = "ws://192.168.1.50:8787/ws"; pnpm --filter @tapkeypass/extension build   # debe FALLAR (insecure)
$env:TKP_RELAY_URL = "wss://relay.tapkeypass.dev/ws"
pnpm --filter @tapkeypass/extension build; pnpm --filter @tapkeypass/extension build:firefox
node -e "console.log(require('./apps/extension/dist/manifest.json').host_permissions)"   # undefined
pnpm release:extension --release
Remove-Item Env:TKP_RELAY_URL
pnpm --filter @tapkeypass/extension build    # vuelve a la compilación de desarrollo
```

### Paso 2: La app

```powershell
cd apps/mobile
$env:EXPO_PUBLIC_APP_ENV = "production"; $env:EXPO_PUBLIC_RELAY_URL = "ws://127.0.0.1:8787/ws"
pnpm exec expo config --type public     # debe FALLAR
$env:EXPO_PUBLIC_RELAY_URL = "wss://relay.tapkeypass.dev/ws"
pnpm exec expo config --type public     # muestra relayUrl y version 1.0.0
Remove-Item Env:EXPO_PUBLIC_APP_ENV, Env:EXPO_PUBLIC_RELAY_URL
cd ../..
```

---

## Fase 11 · Lo que no se puede probar del todo en local

- **La extensión de tienda funcionando de punta a punta.** Necesita un relay **público con TLS**: el de staging en tu servidor (`docker compose --profile tls up -d --build`, con `RELAY_DOMAIN`), o un túnel temporal hacia tu equipo.
- **Los avisos push y la app instalada como en la tienda.** Se prueban con un APK: `eas build --profile preview --platform android`. Ese perfil apunta al relay de staging.
- **El flujo de publicación firmado.** Se prueba en GitHub, con el repositorio público, empujando una etiqueta candidata `v1.0.0-rc.1`. No uses `v1.0.0` para esto.
- **La consola de administración.** Necesita un proveedor de identidad OIDC (Google, Entra ID u otro). Los pasos están en el [manual de usuario](USER_MANUAL.md), sección 9-quindecies.

---

## Fase 12 · Limpieza

```powershell
docker compose down                         # detiene; los datos de PostgreSQL se conservan
Remove-NetFirewallRule -DisplayName "TapKeyPass relay (pruebas)"   # como administrador
```

- En `.env`, vuelve `RELAY_BIND_IP` a `127.0.0.1`.
- Para empezar desde cero, `docker compose down -v` **borra la base de datos de pruebas**. Úsalo solo si de verdad quieres eso.

---

## Lista final antes de desplegar

- [ ] Fase 1 completa, sin errores.
- [ ] Relay en Docker con buzón persistente.
- [ ] Emparejar, rellenar, reconectar, guardar, 2FA, antiphishing y llaves de acceso.
- [ ] Plus individual: desbloquea, limita a una persona y caduca.
- [ ] Borrar los datos: el relay olvida el teléfono y la auditoría sigue íntegra.
- [ ] Firefox con el relay.
- [ ] Sitio: páginas, `security.txt`, borrado de datos y Lighthouse.
- [ ] Las versiones de tienda rechazan relays locales y la extensión no pide permisos de sitio.

---

**Documentado por Ing. Heri Espinosa.**
