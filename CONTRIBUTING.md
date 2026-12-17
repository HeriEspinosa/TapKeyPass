# Cómo contribuir a TapKeyPass

**Autor:** Ing. Heri Espinosa
**Última actualización:** 17 de diciembre de 2026

Gracias por querer mejorar TapKeyPass. Esta guía explica cómo preparar tu entorno, qué reglas sigue el código y qué tiene que pasar antes de que una contribución se acepte.

> **¿Encontraste un fallo de seguridad?** No abras un issue ni una pull request. Sigue [SECURITY.md](SECURITY.md) y escribe a ing.espinosareyes@gmail.com.

---

## 1. Licencia y acuerdo de contribución

- TapKeyPass se publica bajo la **AGPL-3.0-or-later** ([LICENSE](LICENSE)). Tu contribución se publica bajo la misma licencia.
- Antes de que aceptemos tu primera pull request, tienes que aceptar el **Acuerdo de Licencia de Contribución** ([CLA.md](CLA.md)). Ahí se explica, con lenguaje claro, por qué lo pedimos: sin él, la aplicación móvil no podría publicarse en algunas tiendas. Conservas tus derechos de autor y el proyecto se compromete a seguir siendo AGPL.

## 2. Preparar el entorno

Requisitos: Node.js 24 o superior y **pnpm 12.11.2** (la versión fijada en `package.json`). No uses npm ni yarn: el lockfile es de pnpm.

```bash
pnpm install --frozen-lockfile
pnpm build
```

Los paquetes compartidos (`packages/*`) se compilan antes que las aplicaciones. Si cambias uno, vuelve a ejecutar `pnpm build` para que las aplicaciones vean el cambio. El [README](README.md) explica cómo arrancar cada aplicación.

## 3. Reglas del código

1. **Idiomas.** El código (variables, funciones, clases, archivos) va en **inglés**. Los comentarios y la documentación van en **español**, escritos con frases completas, porque también sirven de guion para videos narrados.
2. **Arquitectura limpia.** La lógica de negocio vive en `src/core` y no depende de frameworks. Los adaptadores (base de datos, red, navegador, sistema operativo) viven en `src/infrastructure`. La interfaz sigue Atomic Design en `src/components`.
3. **TypeScript estricto.** Prohibido `any`, `as any`, `@ts-ignore` y `@ts-expect-error` para silenciar errores. Los datos externos entran como `unknown` y se validan con **Zod** en cada frontera.
4. **Criptografía.** No escribas primitivas propias. Usa las de `@tapkeypass/shared-crypto`, que se apoyan en las librerías `@noble/*` y `@scure/*`. Cualquier cambio al protocolo necesita una entrada nueva en las decisiones de arquitectura (ADR) de [docs/TECHNICAL.md](docs/TECHNICAL.md).
5. **Idiomas de la interfaz.** Todo texto visible existe en español y en inglés. Las pruebas comprueban que los dos archivos de mensajes tengan las mismas claves.
6. **Accesibilidad WCAG AA.** Contraste suficiente, foco visible, etiquetas en controles e iconos, y respeto a `prefers-reduced-motion`. Los colores salen de `@tapkeypass/design-tokens`, nunca escritos a mano.
7. **Sin estilos en línea.** Usa clases de Tailwind o los componentes de MUI con el tema del proyecto.
8. **Afirmaciones verificables.** Si agregas o cambias algo que el sitio público afirma sobre la seguridad, actualiza `apps/web/src/core/claims.ts` y [docs/CLAIMS.md](docs/CLAIMS.md), y apunta a una prueba automática que lo demuestre.

## 4. Dependencias

- Cada dependencia nueva se justifica en la pull request: qué resuelve, por qué no basta lo que ya hay y quién la mantiene.
- Las versiones van **fijadas**, sin `^`, `~` ni `latest`.
- La licencia tiene que ser compatible con la AGPL. `pnpm release:sbom` lo comprueba y falla si no lo es.
- `pnpm audit:security` no puede reportar vulnerabilidades altas ni críticas.

## 5. Antes de abrir la pull request

Ejecuta todo esto y confirma que pasa:

```bash
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm test:tools
pnpm test:e2e          # requiere Chromium de Playwright
pnpm audit:security
pnpm release:sbom
```

**Nunca** modifiques ni desactives una prueba para que pase. Si una prueba falla porque el requisito cambió, explícalo en la pull request.

## 6. Mensajes de commit

Usamos el formato de *Conventional Commits*, en inglés:

```
feat(relay): reject expired mailbox tokens
fix(extension): keep the popup focus trap on reopen
docs(security): clarify the disclosure timeline
```

Tipos habituales: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`.

## 7. La pull request

- Una pull request, un tema. Los cambios grandes se discuten primero en un issue.
- Describe qué cambia, por qué y cómo lo probaste.
- Actualiza la documentación afectada: [README](README.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/TECHNICAL.md](docs/TECHNICAL.md) y [docs/USER_MANUAL.md](docs/USER_MANUAL.md).
- Completa la plantilla, incluida la casilla del acuerdo de contribución.

**Ing. Heri Espinosa**
