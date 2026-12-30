/**
 * Configuración de Metro (empaquetador de Expo) para TapKeyPass Mobile.
 * Autor: Ing. Heri Espinosa
 *
 * El código del monorepo importa sus archivos con extensión `.js` (`./tema.js`), como exige ESM,
 * aunque la fuente sea `.ts` o `.tsx`. TypeScript y Vitest lo entienden; Metro busca el archivo
 * literal y se detiene. Aquí se le indica que pruebe primero sin la extensión, solo en los imports
 * relativos del código de esta app: las dependencias se resuelven como siempre.
 */
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const NODE_MODULES = `${path.sep}node_modules${path.sep}`;
const RELATIVE_JS_IMPORT = /^\.{1,2}\/.*\.js$/;

const config = getDefaultConfig(__dirname);
const defaultResolveRequest = config.resolver.resolveRequest;

function isAppSource(filePath) {
  return filePath.startsWith(__dirname + path.sep) && !filePath.includes(NODE_MODULES);
}

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = defaultResolveRequest ?? context.resolveRequest;
  if (RELATIVE_JS_IMPORT.test(moduleName) && isAppSource(context.originModulePath)) {
    try {
      return resolve(context, moduleName.slice(0, -'.js'.length), platform);
    } catch {
      // No hay fuente TypeScript con ese nombre: se resuelve tal cual, como un `.js` real. Si
      // tampoco existe, Metro muestra su error habitual con el nombre original.
    }
  }
  return resolve(context, moduleName, platform);
};

module.exports = config;
