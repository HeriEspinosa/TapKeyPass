# Guion Técnico y Narrativo para Grabación de Video con IA (Qwen3-TTS-12Hz-1.7B-Base)

**Proyecto:** TapKeyPass — Gestor y Sincronizador de Credenciales Post-Cuántico  
**Autor:** Ing. Heri Espinosa  
**Formato:** Escenas secuenciales con pausas limpias, vocabulario fonético claro para síntesis de voz en español con **Qwen3-TTS-12Hz-1.7B-Base** e indicaciones visuales exactas para captura de pantalla.

---

## Indicaciones de Producción TTS

- **Tono sugerido:** Profesional, seguro, claro y pausado.
- **Pausas:** Cada salto de párrafo corresponde a una pausa natural de `0.6` a `1.0` segundos.
- **Pronunciación recomendada:**
  - *TapKeyPass*: «Tap Ki Pas».
  - *Manifest V3*: «Mánifest uve tres».
  - *ML-KEM-1024*: «Eme Ele Kem mil veinticuatro».
  - *ML-KEM-768*: «Eme Ele Kem setecientos sesenta y ocho».
  - *XChaCha20-Poly1305*: «Equis Cha Cha veinte, Poli trece cero cinco».
  - *Argon2id*: «Argon dos i de».
  - *Zero-Knowledge*: «Cero conocimiento».
  - *AGPL*: «A Ge Pe Ele».
  - *SHA-256*: «Sha doscientos cincuenta y seis».
  - *Sigstore*: «Sig estor».
  - *wss*: «doble ve, ese, ese».
  - *DTCG*: «De Te Ce Ge».
  - *ML-DSA-87*: «Eme Ele De Ese A ochenta y siete».
  - *Ed25519*: «E De veinticinco cinco diecinueve».
  - *WCAG*: «Doble u Cag».
  - *zxcvbn*: «zeta equis ce uve be ene».
  - *SHA-1*: «Sha uno».
  - *HMAC*: «Ache Mac».
  - *API*: «A Pe I».
  - *BIP-39*: «Bip treinta y nueve».
  - *PostgreSQL*: «Póstgres Cu Ele».
  - *push*: «push».

---

## Escena 1 — Introducción y Propuesta de Valor (0:00 – 0:40)

**Acción en pantalla:** Mostrar el diagrama general de arquitectura en `docs/ARCHITECTURE.md` y el logotipo de TapKeyPass (`design-app/logo/logotipo.svg`): el teléfono con dientes de llave y el punto lima.

**Guion para Qwen3-TTS:**
> Hola. Bienvenidos a la presentación técnica de TapKeyPass, un sistema completo de gestión y sincronización instantánea de credenciales, diseñado bajo arquitectura limpia y cifrado híbrido post-cuántico de extremo a extremo.
>
> Hoy en día, guardar contraseñas directamente dentro del navegador expone tus cuentas a extensiones maliciosas, robos de sesión y ataques futuros de descifrado cuántico.
>
> TapKeyPass resuelve este problema separando completamente el almacenamiento y la ejecución. Tus credenciales viven cifradas únicamente en tu teléfono móvil, y se transfieren al navegador en tiempo real solo cuando tú lo autorizas con tu biometría.

---

## Escena 2 — Arquitectura del Monorepo (0:40 – 1:30)

**Acción en pantalla:** Recorrer el árbol del repositorio mostrando `packages/shared-types`, `packages/shared-crypto`, `apps/relay-server`, `apps/extension` y `apps/mobile`.

**Guion para Qwen3-TTS:**
> El proyecto está estructurado como un monorepo modular gestionado con pnpm workspaces y Turborepo, con tipado estricto de TypeScript y cero usos del tipo any.
>
> En el núcleo compartido encontramos dos paquetes. Primero, shared-types, que centraliza todas las entidades de dominio, el catálogo de servicios populares, la validación con Zod y el motor anti-phishing de comparación de dominios.
>
> Segundo, shared-crypto, que implementa toda la criptografía auditada mediante la familia de librerías Noble, operando de forma idéntica en Node, en el Service Worker del navegador y en el motor Hermes de React Native.
>
> Sobre esta base se construyen tres aplicaciones independientes: el servidor relay de cero conocimiento en Fastify cinco, la extensión de navegador Manifest uve tres y la aplicación móvil en React Native con Expo.

---

## Escena 3 — Seguridad Criptográfica Post-Cuántica (1:30 – 2:30)

**Acción en pantalla:** Mostrar `packages/shared-crypto/src/core/hybrid-kem.ts`, `kdf.ts` y `session-engine.ts`, seguido del diagrama de secuencia del handshake PQ-E2EE.

**Guion para Qwen3-TTS:**
> Veamos cómo protege TapKeyPass tus contraseñas frente a amenazas actuales y futuras.
>
> Al iniciar el emparejamiento, la extensión genera un par efímero post-cuántico Eme Ele Kem mil veinticuatro, el nivel más alto del estándar, junto con un par clásico Equis veinticinco quinientos diecinueve.
>
> La suite elegida queda fijada dentro del código QR. Si un servidor malicioso intentara degradar la conexión a un algoritmo más débil, el teléfono lo detecta y cancela la sesión. Además, la suite queda ligada matemáticamente a la derivación de las claves.
>
> Para que el código QR siga siendo compacto y rápido de escanear, incrustamos en el QR el resumen criptográfico SHA dos cincuenta y seis de la clave pública post-cuántica, con una vigencia máxima de noventa segundos.
>
> Cuando el teléfono escanea el código y recibe la clave pública completa a través del servidor relay, verifica en tiempo constante que su hash coincida exactamente con el del QR. Si alguien intentara manipular un solo byte en tránsito, la sesión se aborta de inmediato.
>
> Con ambos secretos combinados mediante HKDF SHA dos cincuenta y seis, derivamos subclaves independientes para cada dirección de tráfico. Cada mensaje se cifra con Equis Cha Cha veinte Poli trece cero cinco, vinculando el identificador de sesión, el identificador único de mensaje y la marca de tiempo como datos asociados autenticados. Además, un guardia anti-replay bloquea cualquier paquete duplicado o con más de treinta segundos de antigüedad.
>
> Y un detalle importante: tu bóveda completa nunca viaja al navegador. La extensión solo recibe la cuenta exacta que tocas y autorizas con tu biometría.

---

## Escena 4 — Demostración en Vivo: Emparejamiento y Autocompletado en Un Toque (2:30 – 3:45)

**Acción en pantalla:** Abrir una pestaña de inicio de sesión real (por ejemplo GitHub o AWS), abrir el Popup de la extensión, generar el QR, escanear con la app móvil, pulsar «Detectar y resaltar campos» y tocar la cuenta en el teléfono.

**Guion para Qwen3-TTS:**
> Ahora observemos el flujo real de usuario paso a paso.
>
> Primero, abrimos la extensión TapKeyPass en el navegador y generamos el código QR de emparejamiento seguro. Desde la pestaña de escáner de nuestra aplicación móvil, apuntamos al código y en una fracción de segundo ambos dispositivos completan el apretón de manos post-cuántico.
>
> A continuación, navegamos a la pantalla de inicio de sesión de nuestro servicio web y pulsamos el botón Detectar y resaltar campos.
>
> El content script analiza tanto el documento principal como posibles Shadow DOM, rodea visualmente el campo de usuario y el campo de contraseña con etiquetas temporales de confirmación, y avisa al teléfono de forma cifrada qué dominio está listo.
>
> En la aplicación móvil aparece el aviso superior indicando la página activa y la cuenta correspondiente sube al primer puesto de la lista. Tocamos la cuenta, confirmamos nuestra huella o Face ID, y la credencial viaja cifrada al navegador en menos de trescientos milisegundos.
>
> La extensión valida que el dominio coincida, elimina cualquier texto previo dentro de los campos, inyecta las credenciales mediante el descriptor nativo del prototipo HTMLInputElement disparando todos los eventos de React, Vue y Angular, y limpia los secretos de memoria al instante.

---

## Escena 5 — Protección Anti-Phishing, Respaldos y Cierre (3:45 – 4:30)

**Acción en pantalla:** Mostrar la alerta roja `PhishingWarningCard` ante un dominio suplantado, la pantalla de exportación `.tkpv` con Argon2id y la ejecución final de `pnpm test` pasando al cien por ciento.

**Guion para Qwen3-TTS:**
> Como defensa adicional, si un usuario llegara por error a un sitio clonado cuyo dominio no coincide con el guardado en la bóveda, TapKeyPass detiene la inyección y muestra una advertencia anti-phishing explícita en el navegador y en el móvil.
>
> Finalmente, toda la bóveda móvil se resguarda con la clave maestra alojada en el Keychain o Keystore del dispositivo, y puede exportarse en cualquier momento como un respaldo cifrado punto te ka pe uve protegido con Argon dos i de.
>
> Todas las capas cuentan con pruebas automatizadas verificando la criptografía post-cuántica, ataques de repetición, manipulación de claves, enrutamiento real por WebSockets e inyección segura en el DOM.
>
> Gracias por acompañarnos en esta demostración técnica de TapKeyPass, desarrollada por el Ingeniero Heri Espinosa.

---

## Escena 6 — Identidad de Marca «Llave» y Sistema de Diseño (4:30 – 5:10)

**Acción en pantalla:** Mostrar `design-app/BRAND.md`, el isotipo ampliado, la ventana de la extensión cambiando entre modo claro y oscuro, y la salida de `pnpm --filter @tapkeypass/design-tokens build` con «noventa y seis de noventa y seis pares cumplen».

**Guion para Qwen3-TTS:**
> La identidad de TapKeyPass nace de una idea sencilla: tu teléfono es la llave.
>
> El isotipo es el contorno de un teléfono cuyo costado tiene los dientes de una llave. El punto lima es la pantalla que se enciende cuando apruebas un inicio de sesión.
>
> Todos los colores, tipografías y espacios viven en un solo paquete de tokens en formato De Te Ce Ge. De ahí salen las variables de la extensión y el tema de la aplicación móvil, en modo claro y en modo oscuro.
>
> Antes de generar nada, el build mide el contraste de noventa y seis combinaciones de texto y fondo. Si una sola no cumple el nivel doble A de Doble u Cag, el build se detiene. Así, la accesibilidad no depende de la memoria de nadie.

---

## Escena 7 — Dispositivos de Confianza: Sin QR Después de la Primera Vez (5:10 – 6:00)

**Acción en pantalla:** Mostrar la ventana de la extensión con «Verifica el código de seguridad» junto al teléfono con «¿Confías en este navegador?», tocar «Los códigos coinciden», cerrar y reabrir el navegador, y ver «Reconectado sin QR». Terminar en Sincronía → Navegadores de confianza → Revocar.

**Guion para Qwen3-TTS:**
> Escanear un código QR cada vez que abres el navegador es incómodo. Por eso, TapKeyPass le da a cada dispositivo una identidad propia con dos firmas a la vez: Eme Ele De Ese A ochenta y siete, post-cuántica, y E De veinticinco cinco diecinueve, clásica. Una firma solo vale si las dos son correctas.
>
> La primera vez, después del QR, el navegador y el teléfono muestran el mismo código de treinta dígitos. Tú lo comparas y confirmas en el teléfono. Si alguien se hubiera interpuesto, los códigos serían distintos.
>
> Desde ese momento, cada vez que abres el navegador, ambos se encuentran solos. El navegador firma su oferta, el teléfono firma su respuesta, y se negocian claves nuevas para esa sesión. El servidor relay solo ve datos cifrados y no puede hacerse pasar por ninguno de los dos.
>
> Y si pierdes un equipo, lo revocas con un toque. Además, la app bloquea capturas de pantalla, pide tu huella para mostrar una contraseña y borra el portapapeles a los treinta segundos.

---

## Escena 8 — Bóveda v2: Espacios, Notas, Secretos de API y Salud (6:00 – 7:00)

**Acción en pantalla:** En la pestaña Bóveda, deslizar la fila de espacios y tocar «Nuevo espacio». Crear «Cliente Acme» con color azul e icono de maletín. Tocar +, elegir «Secreto de API», guardar un token de producción. Abrir el secreto, tocar «Mostrar» y confirmar con la huella. Ir a la pestaña Salud, mostrar la puntuación y las acciones sugeridas, y tocar «Comprobar ahora» en la tarjeta de filtraciones.

**Guion para Qwen3-TTS:**
> Ahora la bóveda se organiza en espacios. Puedes tener uno personal y uno por cada cliente. Cada espacio tiene su propia clave de cifrado, creada en tu teléfono y protegida por la clave raíz que guarda el chip de seguridad.
>
> Además de cuentas web, puedes guardar notas seguras y secretos de A Pe I, con su entorno, su endpoint y su fecha de caducidad. Para ver o copiar cualquier secreto, el teléfono te pide la huella, y el portapapeles se borra a los treinta segundos.
>
> Cada elemento se cifra por separado y queda atado a su espacio. Y un sello de integridad, un Ache Mac sobre la lista completa, detecta si alguien borra o mezcla piezas del archivo, antes de descifrar nada.
>
> Si venías de la versión anterior, la actualización es automática. TapKeyPass guarda una copia, convierte la bóveda, la vuelve a leer para comprobar que todo coincide, y solo entonces borra la copia. Si algo falla, regresa a la versión anterior sin perder nada.
>
> La pestaña Salud revisa tus cuentas sin conexión y te da una puntuación de cero a cien. Te dice qué contraseñas son débiles, cuáles se repiten, cuáles llevan más de un año sin cambiar y dónde te falta la verificación en dos pasos.
>
> Y si quieres, comprueba filtraciones. Del teléfono solo salen cinco caracteres de la huella de cada contraseña. La comparación final ocurre aquí. Tus contraseñas nunca salen del teléfono.

---

## Escena 9 — Buzón Cifrado y Kit de Recuperación (7:00 – 8:00)

**Acción en pantalla:** En la pestaña Sincronía, cerrar el navegador y revocar el navegador de confianza desde el teléfono. Volver a abrir el navegador y mostrar que pide QR de nuevo. Luego, en la tarjeta «Kit de recuperación», tocar «Crear código de 24 palabras», mostrar las palabras, tocar «Ya las anoté», completar las tres palabras y tocar «Activar recuperación». Por último, en un segundo teléfono, tocar «¿Teléfono nuevo? Recupera tu bóveda», escribir las palabras y tocar «Recuperar mi bóveda».

**Guion para Qwen3-TTS:**
> Hasta ahora, el teléfono y el navegador tenían que estar conectados a la vez. Con el buzón cifrado, ya no.
>
> Si desvinculas un navegador que está cerrado, el teléfono deja un sobre sellado en el relay. Ese sobre va cifrado con Eme Ele Kem mil veinticuatro y equis veinticinco cinco diecinueve, y firmado con la identidad del teléfono. El relay lo guarda, pero no puede abrirlo. Cuando el navegador vuelve, lo recoge, comprueba la firma y se desvincula solo.
>
> Para entrar al buzón no hay contraseñas. El relay envía un reto, el dispositivo lo firma, y recibe un permiso que dura quince minutos.
>
> Ahora, el kit de recuperación. TapKeyPass crea un código de veinticuatro palabras, en español o en inglés. Lo escribes en papel y la app te pide tres palabras al azar para comprobar que lo anotaste bien.
>
> Al activarlo, se guarda en el relay una copia cifrada de tu bóveda. La llave de esa copia sale de tus veinticuatro palabras con Argon dos i de. El relay no conoce tus palabras y no puede abrir la copia.
>
> Si cambias de teléfono, escribes las veinticuatro palabras y recuperas todo: espacios, cuentas, notas y secretos. Antes de instalar nada, TapKeyPass comprueba que la bóveda esté completa e intacta.
>
> Y si activas los avisos, el teléfono te dice que hay algo nuevo, sin mostrar nunca qué es.

---

## Escena 10 — Varios Teléfonos y Espacios Compartidos (8:00 – 9:00)

**Acción en pantalla:** En el teléfono principal, abrir Sincronía y tocar «Vincular otro teléfono». En la tableta, abrir el Escáner, apuntar al QR y tocar «Unirme». Mostrar las dos pantallas con el mismo código de seguridad y aprobar con la huella. Ver aparecer los espacios en la tableta. Después, en el espacio «Cliente Acme», tocar «Gestionar espacio», escanear el código de otra persona, elegir «Lector» e invitar. En el otro teléfono, tocar «Aceptar» y ver llegar el espacio.

**Guion para Qwen3-TTS:**
> Tu bóveda ya no vive en un solo teléfono. Para usarla en una tableta, muestras un código en el teléfono y lo escaneas con la tableta.
>
> Ese código lleva la huella de tu teléfono y una clave de un solo uso que nunca pasa por el servidor. Así, nadie en el camino puede hacerse pasar por ninguno de los dos.
>
> Las dos pantallas muestran el mismo código de seguridad. Lo compruebas, apruebas con tu huella, y la tableta recibe todo cifrado. Desde ese momento, cada cambio viaja a tus otros teléfonos.
>
> También puedes compartir un espacio, como el de un cliente, con otra persona. Eliges si será editora o solo lectora. Hasta que acepta, no recibe ni una sola contraseña.
>
> Cada teléfono comprueba quién puede escribir. Si alguien con permiso de lectura intenta cambiar algo, los demás lo descartan.
>
> Y si sacas a alguien del espacio, la clave se renueva y solo la reciben los que se quedan.

---

## Escena 11 — Guardar, Código 2FA y Registro desde el Teléfono (9:00 – 10:00)

**Acción en pantalla:** En el navegador, abrir el sandbox `/login`, escribir un correo y una contraseña nuevos y pulsar «Iniciar sesión». Mostrar el aviso de TapKeyPass arriba a la derecha y pulsar «Guardar en el teléfono». En el teléfono, mostrar la hoja «Guardar inicio de sesión», elegir el espacio, tocar «Guardar» y confirmar con la huella. Después abrir `/otp`, pulsar Alt + Shift + K y, en el teléfono, abrir la cuenta y tocar «Enviar código al navegador»: el código aparece en el campo. Por último, abrir `/register`, tocar «Crear cuenta» en el teléfono, escribir el correo y ver cómo se rellenan la contraseña y su confirmación.

**Guion para Qwen3-TTS:**
> Ahora TapKeyPass también aprende de lo que escribes. Si inicias sesión a mano en una página, aparece un aviso propio que te ofrece guardar ese acceso en tu teléfono.
>
> La contraseña viaja cifrada de extremo a extremo y el navegador la olvida enseguida. En el teléfono ves el sitio y el usuario, eliges el espacio y confirmas con tu huella. Si ya tenías esa cuenta, solo se actualiza la contraseña.
>
> Para la verificación en dos pasos, pulsas un atajo de teclado en el navegador y tocas «Enviar código» en el teléfono. El código aparece en la página. El secreto que lo genera nunca sale del teléfono, y si la página no es la correcta, el código no se escribe.
>
> Y al crear una cuenta nueva, el teléfono inventa una contraseña fuerte, la guarda y la escribe por ti. Tú solo pulsas «Crear cuenta».
>
> Todo esto funciona también en Firefox, con el mismo código y la validación oficial de Mozilla.

---

## Escena 12 — Llaves de Acceso con el Teléfono (10:00 – 11:00)

**Acción en pantalla:** En el Popup de la extensión, activar «Llaves de acceso con el teléfono». Abrir el sandbox en `http://localhost:4177/passkey` y pulsar «Crear llave de acceso». En el teléfono, mostrar la hoja «Llave de acceso», elegir el espacio, tocar «Crear llave» y poner la huella. En la página aparece «Registro verificado» y «Autenticador: TapKeyPass». Pulsar «Entrar con llave de acceso», confirmar en el teléfono y ver «Inicio de sesión verificado». Por último, tocar «Usar otro método» para mostrar el diálogo del navegador.

**Guion para Qwen3-TTS:**
> Cada vez más sitios dejan atrás las contraseñas y usan llaves de acceso. Con TapKeyPass, tu teléfono es esa llave.
>
> Activas la opción una sola vez en la extensión. Cuando un sitio te ofrece crear una llave, el teléfono te muestra para qué sitio y qué cuenta es. Pones la huella y listo.
>
> Para entrar, el sitio envía un reto. El teléfono comprueba que la página es de verdad ese sitio, firma el reto y el sitio verifica la firma. La clave privada nunca sale de tu bóveda.
>
> Si una página falsa pide una llave de otro dominio, el teléfono se niega a firmar.
>
> Y si prefieres otro método, un toque te devuelve al diálogo de siempre del navegador.

---

## Escena 13 — El Sitio Público: Lo Que Decimos, y Cómo Comprobarlo (11:00 – 12:00)

**Acción en pantalla:** Abrir `http://localhost:3000`. El navegador está en español y el sitio abre `/es`. Mostrar la portada con la ilustración del teléfono aprobando una solicitud y bajar por «Tres pasos, y el último es tuyo» y «Lo que TapKeyPass no hace». Entrar en **Seguridad**: recorrer la tabla «Dónde vive cada dato», la lista «Lo que el relay ve y lo que no» y una afirmación verificable con sus rutas de evidencia. Pulsar **English** y ver la misma página en inglés. Por último, cortar la red, pulsar **Términos** en el pie y ver «Estás sin conexión».

**Guion para Qwen3-TTS:**
> Este es el sitio de TapKeyPass. Está en español y en inglés, y elige el idioma de tu navegador.
>
> La portada cuenta la idea en una frase: tu teléfono es la llave. El navegador pregunta, el teléfono comprueba y tú decides.
>
> En la página de Seguridad está todo el modelo: qué guarda cada pieza, qué ve nuestro servidor y qué no ve nunca.
>
> Cada afirmación lleva las rutas del código y de las pruebas que la demuestran. Si una de esas rutas desaparece, nuestras propias pruebas fallan. No pedimos confianza: te damos con qué comprobarlo.
>
> El sitio no usa cookies, ni siquiera para recordar el idioma, y una prueba automática lo verifica en cada página.
>
> Puedes instalarlo como aplicación, y si te quedas sin red, te avisa con claridad en lugar de mostrar un error.

---

## Escena 14 — Planes y Políticas de tu Organización (12:00 – 13:00)

**Acción en pantalla:** Mostrar el `.env` de un relay propio con `RELAY_POLICY_DEVICE_APPROVAL=true`, una franja `08:00-19:00` y `RELAY_POLICY_MAX_AUTO_LOCK_SECONDS=30`. Arrancar el relay. Registrar un teléfono nuevo y mostrar el aviso «Tu organización debe aprobar este dispositivo». En la terminal, listar los pendientes con `curl` y aprobar el teléfono. Volver al teléfono, abrir **Sincronía** y bajar hasta **Políticas de tu organización**. Por último, enviar la app a segundo plano 30 segundos y volver: la bóveda está bloqueada.

**Guion para Qwen3-TTS:**
> Cuando una empresa instala su propio relay, puede poner sus propias reglas.
>
> Por ejemplo: que cada teléfono nuevo espere la aprobación de un administrador, que solo se use desde la red de la oficina o en horario laboral, y que la bóveda se bloquee antes.
>
> Este teléfono acaba de llegar y todavía no puede usar el relay. El administrador lo aprueba con una sola llamada, y desde ese momento funciona.
>
> Las reglas nunca dejan a nadie sin control. Fuera de horario siempre se puede revocar un teléfono perdido o recuperar la bóveda.
>
> Y el teléfono solo acepta reglas que lo hagan más seguro. Si un servidor pidiera un bloqueo más largo, el teléfono lo ignoraría.
>
> En la pestaña Sincronía, cualquiera puede ver qué exige su organización. Sin letra pequeña.

---

## Escena 15 — Tu Equipo, sin Entregarle tus Contraseñas (13:00 – 14:00)

**Acción en pantalla:** En la terminal, crear la organización «Agencia Norte» y una invitación de dueño. En el teléfono, abrir **Sincronía › Organización**, pegar el código, escribir «Ana» y tocar **Unirme**. Con el navegador conectado, tocar **Sumar mis dispositivos** y mostrar en la extensión el aviso «Este navegador ya forma parte de Agencia Norte». Abrir **Administrar**, crear un código de miembro y mostrar la lista de miembros. Por último, en la terminal, llamar a `/audit/verify` y mostrar `"ok": true`.

**Guion para Qwen3-TTS:**
> Ahora trabajemos en equipo.
>
> Ana recibe un código de invitación. Lo pega en su teléfono, escribe su nombre y ya forma parte de la organización. El código sirve una sola vez.
>
> Su navegador se suma con un toque. El teléfono firma que ese navegador es suyo, y el navegador firma que acepta. Hacen falta las dos firmas, así nadie puede apropiarse del dispositivo de otra persona.
>
> Quien administra invita, cambia roles y quita accesos. Al quitar a alguien, sus dispositivos dejan de funcionar en el servidor al instante.
>
> Y todo queda registrado en una cadena: cada evento guarda la huella del anterior. Si alguien altera o borra uno, la verificación lo señala.
>
> Lo más importante: la organización sabe quién es quién, pero sigue sin ver ni una sola contraseña.

## Escena 16 — La Consola de tu Empresa y una Auditoría que No se Puede Reescribir (14:00 – 15:00)

**Acción en pantalla:** Abrir la consola y tocar **Entrar con la cuenta de mi organización**; iniciar sesión en el proveedor de la empresa y caer en **Miembros**. Ir a **Invitaciones**, crear una de miembro y mostrar el código en el diálogo. Ir a **Auditoría**: mostrar «Cadena íntegra», la fila «Entrada a la consola» y **Descargar punto de control**. Subir ese archivo y mostrar «Coincide». Por último, en el teléfono de Ana, mostrar en **Organización** «Auditoría comprobada por este teléfono hasta el evento n.º…».

**Guion para Qwen3-TTS:**
> Ahora, la consola de tu empresa.
>
> Entras con la misma cuenta de siempre, la de tu empresa. La consola nunca ve tu contraseña, ni las de nadie: solo administra quién pertenece a la organización.
>
> Quien opera el servidor decide quién entra y con qué rol. Administración, para invitar y gestionar a las personas. Auditoría, solo para mirar. Y si quita a alguien de la lista, su acceso se corta al momento.
>
> Crear una invitación lleva un clic. El código aparece una sola vez.
>
> Y la auditoría ya no depende de lo que el servidor diga de sí mismo. La consola la recalcula por su cuenta. Descargas un punto de control, lo guardas lejos del servidor y, cuando quieras, compruebas que la historia sigue intacta.
>
> El teléfono de cada administrador también vigila: recuerda lo último que vio y avisa si alguien intenta reescribirlo.

## Escena 17 — Código Abierto, Precios Claros y Versiones que Puedes Comprobar (15:00 – 16:00)

**Acción en pantalla:** En el sitio, bajar al pie y mostrar el enlace **Código fuente** y la licencia AGPL. Abrir `/.well-known/security.txt`. En el editor, abrir `apps/web/config/pricing.json`, cambiar Plus a `priced` con un enlace de pago de ejemplo, compilar el sitio y mostrar la tarjeta con el botón de pago. En la terminal, ejecutar `pnpm release:extension`, luego `pnpm release:extension --check` y mostrar «Empaquetado reproducible: los SHA-256 coinciden». Por último, abrir `release/sbom/` y uno de sus archivos.

**Guion para Qwen3-TTS:**
> Para terminar, hablemos de confianza.
>
> TapKeyPass es código abierto, bajo la licencia AGPL. Cada aplicación muestra dónde está su código. Y si alguien ofrece una versión modificada, aunque sea como un servicio en internet, tiene que publicar sus cambios.
>
> ¿Encontraste un fallo de seguridad? Hay un correo para reportarlo, con respuesta en dos o tres días, y un archivo estándar en el sitio que lo dice.
>
> Los precios no están escondidos en el código. Viven en un archivo sencillo: eliges la moneda, el proveedor de pagos y el precio de cada plan. Si un enlace de pago no pertenece a tu proveedor, el sitio ni siquiera se compila.
>
> Y cada versión de la extensión se puede comprobar. La compilamos dos veces, desde cero, y la huella tiene que ser idéntica. Tú puedes repetirlo en tu computadora y compararla con la publicada.
>
> Además, cada versión trae su lista de materiales: todas las piezas de las que depende, con su licencia.
>
> No te pedimos que confíes. Te damos lo necesario para comprobarlo.

---

## Escena 18 — Listo para las Tiendas: Relay Público, Borrar tus Datos, Plus para Ti y Versiones Firmadas (16:00 – 17:15)

**Acción en pantalla:** En la terminal, ejecutar `pnpm build` con `TKP_RELAY_URL` apuntando a un relay `ws://` y mostrar cómo se detiene; repetir con `wss://relay.tapkeypass.dev/ws` y abrir `apps/extension/dist/manifest.json` para mostrar que ya no pide permisos de sitio. En el teléfono, abrir **Sincronía → Tus datos en el relay**, tocar **Borrar mis datos del relay**, confirmar y verificar con la huella; mostrar el aviso «Listo». En el sitio, abrir **Borrar tus datos** desde el pie. En la terminal, crear una organización Plus con `planExpiresAt` y su código de dueño. Por último, en GitHub, abrir la versión `v1.0.0` y ejecutar `gh attestation verify` sobre el ZIP de Chrome.

**Guion para Qwen3-TTS:**
> Ya casi estamos en las tiendas. Faltaban cuatro detalles, y los resolvimos todos.
>
> El primero: la extensión que publicamos habla con un relay público y seguro. Si alguien intenta compilarla contra una dirección local, o sin cifrado, la compilación se detiene. Y la extensión de la tienda no pide permiso para leer ningún sitio al instalarse. Solo los que tú actives, uno por uno.
>
> El segundo: tus datos son tuyos. En la app, en Sincronía, hay un botón para borrar todo lo que el relay guarda de tu teléfono. Confirmas con tu huella y en un momento el relay te olvida. Tu bóveda no se toca: sigue cifrada en tu teléfono. Y si perdiste el teléfono, una página del sitio te explica qué hacer.
>
> El tercero: ahora puedes comprar Plus para ti solo, aunque uses un relay compartido. Tu compra es como una organización de una sola persona, con fecha de renovación. Si no renuevas, vuelves al plan básico del relay sin perder nada.
>
> Y el cuarto: cada versión sale firmada. Al publicar la versión uno punto cero punto cero, el propio sistema de integración continua compila, comprueba que la huella se repite y firma cada paquete. No hay una llave secreta que alguien pueda robar. Tú lo verificas con un solo comando.
>
> Hasta el lanzamiento, todo es la versión uno punto cero punto cero.
