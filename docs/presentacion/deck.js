/**
 * Datos estructurados de la Demo Guiada TapKeyPass (`window.DECK` — formato UMD compatible `file://`).
 * Autor: Ing. Heri Espinosa
 *
 * Todas las cifras de `facts`, `faq`, `reading` y `steps` han sido verificadas en el código fuente.
 * Tono profesional en español de «usted», sin muletillas y con «¿Tienen preguntas?» únicamente
 * al cierre de cada flujo completo.
 */
(function initDeck(root) {
  root.DECK = {
    title: 'TapKeyPass — Presentación Ejecutiva y Técnica',
    author: 'Ing. Heri Espinosa',
    version: '1.0.0',
    paceFactor: 1.15,
    sections: [
      {
        id: '00',
        module: 'Apertura',
        title: 'TapKeyPass en una mirada',
        subtitle: 'Arquitectura Zero-Knowledge y cifrado híbrido post-cuántico para credenciales.',
        flow: null,
        estimatedMinutes: 3,
        reading: {
          title: 'Credenciales fuera del navegador, disponibles en un toque',
          points: [
            {
              text: 'Bóveda móvil cifrada en hardware: las contraseñas nunca residen en el escritorio.',
              say: 'TapKeyPass traslada el almacenamiento de credenciales al teléfono móvil, custodiando la clave maestra en Keychain de iOS o Keystore de Android y exigiendo biometría antes de cada desbloqueo o envío.',
            },
            {
              text: 'Emparejamiento QR con cifrado híbrido post-cuántico ML-KEM-1024 y X25519.',
              say: 'La vinculación con la extensión del navegador combina criptografía resistente a computación cuántica con curvas elípticas clásicas, evitando ataques de captura hoy para descifrado futuro.',
            },
            {
              text: 'Autocompletado instantáneo compatible con aplicaciones modernas y Shadow DOM.',
              say: 'La extensión resalta los campos detectados en pantalla, limpia cualquier texto previo, inyecta los valores por el setter nativo del navegador y borra los secretos de memoria al instante.',
            },
            {
              text: 'Autenticación 2FA TOTP integrada y respaldos cifrados portables con Argon2id.',
              say: 'Además de correos y contraseñas, la bóveda genera códigos temporales de dos factores bajo el estándar RFC 6238 y permite respaldos portables en formato .tkpv cifrados con Argon2id.',
            },
          ],
          message:
            'TapKeyPass separa el resguardo de secretos y el acceso web sin sacrificar velocidad ni experiencia de uso.',
          facts: [
            '5 paquetes modulares en monorepo pnpm + Turborepo con TypeScript estricto (0 usos de any).',
            'Latencia objetivo inferior a 300 ms desde el toque móvil hasta la inyección en el formulario.',
            'Cobertura verificada de OWASP Top 10, OWASP MASVS y políticas Manifest V3.',
          ],
          faq: [],
        },
        steps: [],
      },
      {
        id: '01',
        module: 'App Móvil',
        title: 'Bóveda móvil, catálogo de servicios y 2FA TOTP',
        subtitle: 'Desbloqueo biométrico, custodia de clave en Keychain/Keystore y códigos 2FA.',
        flow: 'Seguridad en el dispositivo y emparejamiento post-cuántico',
        estimatedMinutes: 4,
        reading: {
          title: 'El teléfono funciona como llave física de hardware',
          points: [
            {
              text: 'Clave maestra de 256 bits en Keychain/Keystore; en disco solo existe texto cifrado.',
              say: 'Al desbloquear la aplicación, la biometría autoriza la lectura de la clave maestra desde el almacén seguro del sistema operativo. La bóveda en disco permanece siempre sellada con XChaCha20-Poly1305.',
            },
            {
              text: 'Catálogo local de 20 servicios populares con logos SVG sin consultas a internet.',
              say: 'Al crear cuentas de Google, AWS, GitHub, Facebook u Outlook, la aplicación asigna el ícono vectorial y color de marca sin consultar servidores de favicons externos que expongan qué servicios utiliza.',
            },
            {
              text: 'Generador CSPRNG sin sesgo y códigos 2FA TOTP (SHA1, SHA256 y SHA512).',
              say: 'El generador de contraseñas emplea entropía nativa del sistema operativo mediante expo-crypto y cada cuenta puede incorporar su secreto TOTP escaneando códigos otpauth estándar.',
            },
            {
              text: 'Bloqueo automático tras 120 segundos en segundo plano con limpieza de memoria.',
              say: 'Cuando la aplicación pasa a segundo plano por más de dos minutos, la clave maestra y los datos descifrados se sobrescriben con ceros en memoria RAM.',
            },
          ],
          message:
            'Aunque alguien obtenga acceso físico al almacenamiento del teléfono, no podrá leer una sola credencial.',
          facts: [
            'Almacenamiento protegido con WHEN_UNLOCKED_THIS_DEVICE_ONLY en SecureStore.',
            'Auto-bloqueo configurado en SECURITY_LIMITS.VAULT_AUTO_LOCK_MS = 120 000 ms.',
            'TOTP validado contra vectores oficiales RFC 6238 Apéndice B (SHA1/SHA256/SHA512).',
          ],
          faq: [
            {
              q: '¿Se utiliza AsyncStorage para guardar algún token o credencial?',
              a: 'No. Las claves residen exclusivamente en expo-secure-store y la bóveda en disco solo contiene sobres autenticados XChaCha20-Poly1305.',
            },
          ],
        },
        steps: [
          {
            title: 'Desbloqueo biométrico',
            note: 'Biometría del sistema operativo',
            visualTitle: 'Pantalla de bloqueo TapKeyPass Mobile',
            visualBadge: 'Keychain / Keystore + Face ID / Huella',
            visualLines: [
              'Estado inicial: bóveda cerrada y RAM limpia.',
              'Al pulsar «Desbloquear con biometría», el sistema valida identidad.',
              'Solo tras éxito se recupera la clave de 256 bits y se descifra la bóveda.',
            ],
            lines: [
              'Al abrir la aplicación móvil, la bóveda permanece sellada y no hay claves en memoria.',
              'Tras confirmar la biometría del dispositivo, el adaptador seguro recupera la clave maestra y despliega las cuentas en una lista virtualizada FlashList.',
            ],
          },
          {
            title: 'Alta con catálogo SVG y 2FA TOTP',
            note: 'Logo vectorial + secreto RFC 6238',
            visualTitle: 'Alta de cuenta: AWS / GitHub / Outlook',
            visualBadge: 'CSPRNG 22 caracteres · TOTP 6 dígitos',
            visualLines: [
              'Selección rápida desde el carrusel de 20 servicios populares.',
              'Generación de contraseña fuerte de alta entropía sin sesgo de módulo.',
              'Soporte de secreto Base32 o escaneo directo de URI otpauth://totp/.',
            ],
            lines: [
              'Al registrar un servicio nuevo, el catálogo asigna dominio, color e ícono SVG sin tráfico externo.',
              'Si la cuenta requiere segundo factor, la vista de detalle muestra el código temporal de seis dígitos con barra regresiva sincronizada cada treinta segundos.',
            ],
          },
        ],
      },
      {
        id: '02',
        module: 'Criptografía PQ-E2EE',
        title: 'Emparejamiento QR híbrido ML-KEM-1024 + X25519',
        subtitle: 'Código QR compacto con compromiso SHA-256 anti-MITM y servidor Zero-Knowledge.',
        flow: 'Seguridad en el dispositivo y emparejamiento post-cuántico',
        estimatedMinutes: 5,
        reading: {
          title: 'Un código QR ligero que fija criptográficamente la clave post-cuántica',
          points: [
            {
              text: 'QR compacto (~225 caracteres) con expiración estricta de 90 segundos.',
              say: 'En lugar de saturar el código QR con los 1 568 bytes de la clave pública ML-KEM-1024, incrustamos su resumen SHA-256 para que la cámara enfoque en milisegundos.',
            },
            {
              text: 'Verificación anti-MITM en tiempo constante antes de encapsular el secreto.',
              say: 'Al recibir la clave pública completa a través del relay, el móvil verifica que su SHA-256 coincida exactamente con el compromiso del QR; cualquier alteración de un solo bit cancela la sesión.',
            },
            {
              text: 'Derivación HKDF-SHA256 con subclaves separadas por dirección de tráfico.',
              say: 'Combinamos el secreto ML-KEM-1024 y el secreto X25519 para derivar cinco subclaves independientes: envío extensión a móvil, móvil a extensión, confirmaciones mutuas HMAC y sincronización.',
            },
            {
              text: 'Servidor Relay Zero-Knowledge limitado a exactamente dos participantes.',
              say: 'El servidor Fastify enruta tramas cifradas sin descifrar nada y rechaza cualquier tercer dispositivo que intente unirse con un rol ya ocupado.',
            },
          ],
          message:
            'Incluso si el servidor relay fuera comprometido por completo, no podría leer ni interceptar las credenciales.',
          facts: [
            'Vigencia del QR: 90 s por defecto (máximo absoluto aceptado: 120 s).',
            'Sala del relay estrictamente acotada a 1 extensión y 1 móvil (error ROLE_ALREADY_OCCUPIED).',
            'Algoritmo AEAD primario: XChaCha20-Poly1305 con nonce aleatorio CSPRNG de 192 bits.',
          ],
          faq: [
            {
              q: '¿Por qué usar ML-KEM-1024 combinado con X25519 y no solo uno de los dos?',
              a: 'El diseño híbrido asegura defensa en profundidad: la sesión permanece confidencial mientras al menos uno de los dos esquemas resista ataques clásicos o cuánticos.',
            },
            {
              q: '¿Qué ocurre si alguien fotografía un código QR viejo?',
              a: 'El código caduca a los 90 segundos y el relay bloquea cualquier segundo móvil que intente ocupar la sesión ya emparejada.',
            },
          ],
        },
        steps: [
          {
            title: 'Generación offline del QR en el Popup MV3',
            note: 'Sin peticiones externas',
            visualTitle: 'Extensión Manifest V3 · Código QR Efímero',
            visualBadge: 'tkp://pair?v=1&sid=...&p=<SHA256-MLKEM>',
            visualLines: [
              'La librería qrcode dibuja el código localmente en el navegador.',
              'El Service Worker publica la oferta ML-KEM-1024 en el relay.',
              'El contador regresivo muestra el tiempo restante de 90 segundos.',
            ],
            lines: [
              'Desde el Popup de la extensión se genera el par efímero post-cuántico y se dibuja el código QR sin contactar ningún servicio externo.',
              'El contador en pantalla recuerda la expiración automática del código.',
            ],
          },
          {
            title: 'Escaneo y confirmación mutua HMAC',
            note: 'Pinning PQ + confirmación bilateral',
            visualTitle: 'Handshake Híbrido Completado',
            visualBadge: 'Estado: Emparejado (ML-KEM-1024 + X25519)',
            visualLines: [
              '1. Móvil verifica SHA-256(mlKemPublicKey) === pqHash del QR.',
              '2. Móvil encapsula secreto PQ + ECDH y envía keyConfirmMac.',
              '3. Extensión decapsula, valida HMAC y destruye las claves privadas efímeras.',
            ],
            lines: [
              'Al escanear el código con la cámara de la aplicación móvil, ambos extremos completan el apretón de manos post-cuántico en menos de un segundo.',
              'A partir de ese momento todas las comunicaciones viajan autenticadas con XChaCha20-Poly1305 y datos asociados AAD.',
            ],
          },
        ],
      },
      {
        id: '03',
        module: 'Extensión MV3',
        title: 'Detección visual DOM/Shadow DOM y llenado en un toque',
        subtitle: 'Resaltado no intrusivo, limpieza de texto previo e inyección compatible con SPAs.',
        flow: 'Operación diaria en el navegador y defensa anti-phishing',
        estimatedMinutes: 5,
        reading: {
          title: 'Control visual claro antes de escribir una sola letra',
          points: [
            {
              text: 'Permisos mínimos en Manifest V3: activeTab, storage y scripting sin <all_urls>.',
              say: 'El content script se inyecta bajo demanda únicamente en la pestaña donde el usuario solicita asistencia, reduciendo la superficie de privilegios del navegador.',
            },
            {
              text: 'Detección recursiva en formularios clásicos, registros y Shadow DOM abierto.',
              say: 'El detector recorre el documento y los Shadow Roots abiertos para localizar campos de correo, contraseña y confirmación de contraseña en formularios de registro.',
            },
            {
              text: 'Etiquetas flotantes aisladas confirman visualmente qué campos recibirán datos.',
              say: 'Un overlay en Shadow DOM rodea temporalmente los campos detectados durante treinta segundos y envía al teléfono el dominio preparado para subir la cuenta correcta al primer lugar.',
            },
            {
              text: 'Limpieza previa e inyección por descriptor nativo compatible con React, Vue y Angular.',
              say: 'Antes de escribir, TapKeyPass borra cualquier texto previo, usa el setter nativo de HTMLInputElement, actualiza el rastreador interno de React y emite los eventos focus, input, change y blur.',
            },
          ],
          message:
            'El llenado se siente instantáneo y funciona de forma confiable incluso en aplicaciones web modernas.',
          facts: [
            'Permisos declarados en manifest.json: únicamente activeTab, storage y scripting.',
            'CSP estricta de páginas de extensión: script-src \'self\'; object-src \'none\'.',
            'Limpieza automática del resaltado visual tras inyectar o al cumplirse 30 segundos.',
          ],
          faq: [],
        },
        steps: [
          {
            title: 'Resaltado de campos y aviso al móvil',
            note: 'Overlay aislado en Shadow DOM',
            visualTitle: 'Sandbox /login · Campos detectados',
            visualBadge: 'TapKeyPass · Usuario / Correo | Contraseña',
            visualLines: [
              'El usuario pulsa «Detectar y resaltar campos» en el Popup.',
              'Los campos muestran borde de color y etiqueta flotante sin alterar el diseño.',
              'El teléfono recibe el aviso cifrado ready_for_credential con el dominio activo.',
            ],
            lines: [
              'Al pulsar el botón principal de la extensión, se resaltan exactamente los inputs destino y el móvil posiciona la cuenta correspondiente al inicio de la lista.',
            ],
          },
          {
            title: 'Inyección instantánea y limpieza de memoria',
            note: 'Limpieza previa + eventos SPA',
            visualTitle: 'Autocompletado completado (< 300 ms)',
            visualBadge: 'focus -> input -> change -> blur verificados',
            visualLines: [
              '1. Borra texto previo («usuario-viejo@ejemplo.test»).',
              '2. Inyecta credencial vía HTMLInputElement.prototype.value.',
              '3. Limpia referencias sensibles de RAM y envía confirmación injection_ack.',
            ],
            lines: [
              'Con un toque y validación biométrica en el teléfono, el texto previo desaparece, la credencial queda inyectada y todos los frameworks detectan el cambio de estado de inmediato.',
            ],
          },
        ],
      },
      {
        id: '04',
        module: 'Defensa en Profundidad',
        title: 'Anti-phishing, anti-replay y resiliencia MV3',
        subtitle: 'Bloqueo de sitios clonados, ventana temporal de 30 s y recuperación del Service Worker.',
        flow: 'Operación diaria en el navegador y defensa anti-phishing',
        estimatedMinutes: 4,
        reading: {
          title: 'Múltiples barreras independientes frente a phishing y repetición de tramas',
          points: [
            {
              text: 'Comparación normalizada de dominio registrable (eTLD+1) en tres capas.',
              say: 'Móvil, Service Worker y Content Script comparan el dominio guardado contra la URL real. Sitios clonados como facebook.com.evil.net son bloqueados de inmediato.',
            },
            {
              text: 'Alerta explícita en el Popup con bloqueo seguro como opción predeterminada.',
              say: 'Ante una discrepancia, no se escribe un solo carácter en la página y se despliega una advertencia roja mostrando ambos dominios para cancelar y purgar la memoria.',
            },
            {
              text: 'Protección anti-replay: ventana de 30 segundos y caché acotada de 2 048 msgId.',
              say: 'Cualquier trama duplicada o con más de treinta segundos de antigüedad es rechazada antes de llegar al documento web, incluso después de hibernar el Service Worker.',
            },
            {
              text: 'Reconexión automática con backoff exponencial y claves solo en memoria volátil.',
              say: 'Las subclaves de sesión viven únicamente en chrome.storage.session, se pierden al cerrar el navegador y jamás se guardan contraseñas en chrome.storage.local.',
            },
          ],
          message:
            'La seguridad no depende de un único punto de control: cada capa valida de forma independiente.',
          facts: [
            'Ventana anti-replay: 30 000 ms (con tolerancia máxima de desfase futuro de 5 000 ms).',
            'Reconexión del Service Worker: backoff exponencial de 500 ms hasta 15 000 ms con jitter.',
            'Alerta anti-phishing con expiración automática de memoria a los 60 segundos.',
          ],
          faq: [
            {
              q: '¿Qué sucede si Chrome suspende el Service Worker por inactividad?',
              a: 'Al reactivarse, el Service Worker hidrata el estado cifrado desde chrome.storage.session (RAM), preserva la caché anti-replay y reconecta el WebSocket automáticamente.',
            },
            {
              q: '¿Se almacena alguna contraseña en el disco de la computadora?',
              a: 'Nunca. chrome.storage.local solo guarda la URL del relay y preferencias no sensibles.',
            },
          ],
        },
        steps: [
          {
            title: 'Bloqueo automático en sitio clonado',
            note: 'Dominio distinto bloqueado',
            visualTitle: 'Sandbox /phishing · Advertencia Anti-Phishing',
            visualBadge: 'Bloqueado: facebook.com ≠ 127.0.0.1',
            visualLines: [
              'Se intenta enviar una credencial de facebook.com hacia un origen distinto.',
              'Los campos del sitio clonado permanecen completamente vacíos.',
              'El Popup abre la alerta roja y permite cancelar con limpieza inmediata.',
            ],
            lines: [
              'En este escenario de simulación de phishing, la doble validación detiene la inyección antes de tocar el DOM y notifica al teléfono con el estado domain_mismatch_blocked.',
            ],
          },
        ],
      },
      {
        id: '05',
        module: 'Operación y DevOps',
        title: 'Respaldos .tkpv, despliegue TLS 1.3 y CI/CD',
        subtitle: 'Argon2id portátil, contenedor endurecido non-root, Caddy TLS 1.3 y EAS Build.',
        flow: 'Operación, respaldos y despliegue en producción',
        estimatedMinutes: 4,
        reading: {
          title: 'Listo para operar en producción con entregas reproducibles',
          points: [
            {
              text: 'Respaldos .tkpv cifrados con Argon2id (32 MiB, 3 iteraciones) + XChaCha20-Poly1305.',
              say: 'El usuario puede exportar e importar su bóveda completa con una contraseña maestra y fusionar cuentas sin perder ediciones más recientes.',
            },
            {
              text: 'Contenedor Docker multi-stage en Node 24 Alpine ejecutado como usuario non-root.',
              say: 'La imagen del servidor relay elimina dependencias de desarrollo, corre en sistema de archivos de solo lectura, retira capacidades Linux y expone un healthcheck nativo.',
            },
            {
              text: 'Reverse proxy Caddy con terminación TLS 1.3 automática y cabeceras HSTS.',
              say: 'Con un solo comando docker compose --profile tls up se habilita WebSocket seguro wss:// con certificados automáticos y cabeceras de endurecimiento.',
            },
            {
              text: 'Pipeline CI/CD en GitHub Actions + perfiles EAS Build para Android e iOS.',
              say: 'Cada cambio ejecuta typecheck, ESLint, Vitest, pruebas E2E reales en Chromium con la extensión cargada, auditoría de dependencias y construcción de la imagen Docker.',
            },
          ],
          message:
            'La misma disciplina criptográfica se refleja en el despliegue, la automatización y los respaldos.',
          facts: [
            'Argon2id por defecto: memoryKiB = 32 768, iterations = 3, parallelism = 1, salt de 256 bits.',
            'Perfiles EAS Build configurados: development, preview (APK) y production (AAB / iOS).',
            'Puerta de auditoría CI: pnpm audit --audit-level=high en cada pull request.',
          ],
          faq: [
            {
              q: '¿Cómo escala el servidor relay si crece el número de usuarios concurrentes?',
              a: 'Basta sustituir el mapa en memoria de RelaySessionHub por Redis Pub/Sub o NATS manteniendo intacto el principio Zero-Knowledge, pues el bus solo transporta tramas cifradas.',
            },
            {
              q: '¿Qué ocurre si el usuario pierde su teléfono?',
              a: 'Puede restaurar todas sus credenciales y secretos 2FA importando su archivo cifrado .tkpv con la contraseña maestra en un dispositivo nuevo.',
            },
          ],
        },
        steps: [
          {
            title: 'Respaldo cifrado y verificación continua',
            note: 'Argon2id + Pipeline verde',
            visualTitle: 'Verificación de producción y CI/CD',
            visualBadge: 'typecheck · lint · vitest · playwright MV3 · docker',
            visualLines: [
              'Exportación .tkpv verificada con autenticación de parámetros KDF en AAD.',
              'Contenedor relay-server endurecido con read_only y cap_drop: ALL.',
              'Suite E2E Playwright validando extensión MV3 real en Chromium.',
            ],
            lines: [
              'Tanto la portabilidad de respaldos como el pipeline continuo aseguran que ninguna regresión de seguridad o compatibilidad llegue a producción.',
            ],
          },
        ],
      },
      {
        id: '06',
        module: 'Cierre',
        title: 'Resumen y próximos pasos',
        subtitle: 'Síntesis de capacidades entregadas y hoja de ruta operativa.',
        flow: 'Cierre y próximos pasos',
        estimatedMinutes: 2,
        reading: {
          title: 'TapKeyPass está listo para pruebas piloto y despliegue controlado',
          points: [
            {
              text: 'Monorepo verificado con cifrado híbrido post-cuántico, 2FA TOTP y anti-phishing.',
              say: 'Contamos con el motor compartido, el servidor relay Zero-Knowledge, la extensión Manifest V3 compilada y la aplicación móvil Expo con pruebas automatizadas.',
            },
            {
              text: 'Paso 1: desplegar el relay con dominio propio y TLS 1.3 mediante Docker Compose.',
              say: 'El primer paso operativo consiste en publicar el contenedor relay detrás de Caddy con un dominio corporativo wss:// y monitoreo sobre el endpoint /health.',
            },
            {
              text: 'Paso 2: distribuir la extensión MV3 y el piloto móvil mediante EAS Preview.',
              say: 'El equipo piloto puede instalar la extensión compilada y descargar la compilación móvil interna generada con EAS Build.',
            },
            {
              text: 'Paso 3: calibrar métricas de uso real y preparar publicación en tiendas oficiales.',
              say: 'Tras el piloto, se preparan los listados para Chrome Web Store, Google Play y App Store con certificate pinning y almacenamiento MMKV nativo.',
            },
          ],
          message:
            'Muchas gracias por su atención. Quedamos atentos a sus preguntas finales.',
          facts: [
            'Extensión compilada lista para cargar en apps/extension/dist.',
            'Sandbox interactivo local disponible mediante pnpm sandbox.',
            'Guion sincronizado listo para generación de voz con Qwen3-TTS-12Hz-1.7B-Base.',
          ],
          faq: [
            {
              q: '¿Cuánto tiempo toma levantar el entorno completo para pruebas internas?',
              a: 'Menos de cinco minutos: pnpm build, pnpm dev:relay, cargar apps/extension/dist en Chrome y ejecutar pnpm dev:mobile.',
            },
          ],
        },
        steps: [],
      },
    ],
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
