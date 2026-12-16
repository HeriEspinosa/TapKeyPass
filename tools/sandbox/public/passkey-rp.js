/**
 * Servidor WebAuthn mínimo del Sandbox (Fase 5b), ejecutado en el propio navegador.
 * Autor: Ing. Heri Espinosa
 *
 * Registro: comprueba tipo, reto y origen de `clientDataJSON`, el hash del rpId y los flags de
 * los datos del autenticador, y guarda la clave pública (`getPublicKey()`).
 * Inicio de sesión: mismas comprobaciones y verificación ECDSA P-256 de la firma con WebCrypto
 * sobre `authenticatorData || SHA-256(clientDataJSON)`. Muestra qué autenticador respondió
 * leyendo el AAGUID (TapKeyPass u otro).
 */
(function initPasskeyRelyingParty() {
  const TAPKEYPASS_AAGUID = '876cf6f6e4894159b0d77554415baa72';
  const statusEl = document.getElementById('pk-status');
  const authenticatorEl = document.getElementById('pk-authenticator');
  const stored = { credentialId: null, publicKey: null };

  const setStatus = (text) => {
    statusEl.textContent = text;
  };
  const toB64Url = (buffer) =>
    btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const sha256 = async (data) => new Uint8Array(await crypto.subtle.digest('SHA-256', data));

  function derToRaw(der) {
    const read = (offset) => {
      const length = der[offset + 1];
      let value = der.slice(offset + 2, offset + 2 + length);
      if (value[0] === 0 && value.length > 32) value = value.slice(1);
      const padded = new Uint8Array(32);
      padded.set(value, 32 - value.length);
      return { value: padded, next: offset + 2 + length };
    };
    const r = read(2);
    const s = read(r.next);
    const raw = new Uint8Array(64);
    raw.set(r.value);
    raw.set(s.value, 32);
    return raw;
  }

  async function checkCommon(response, type, challenge) {
    const clientData = JSON.parse(new TextDecoder().decode(response.clientDataJSON));
    if (clientData.type !== type) throw new Error(`tipo inesperado ${clientData.type}`);
    if (clientData.challenge !== toB64Url(challenge)) throw new Error('el reto no coincide');
    if (clientData.origin !== location.origin) throw new Error(`origen inesperado ${clientData.origin}`);
    const authData = new Uint8Array(
      type === 'webauthn.create' ? response.getAuthenticatorData() : response.authenticatorData,
    );
    const rpIdHash = await sha256(new TextEncoder().encode(location.hostname));
    if (toHex(authData.slice(0, 32)) !== toHex(rpIdHash)) throw new Error('hash del rpId incorrecto');
    if ((authData[32] & 0x01) === 0) throw new Error('falta presencia del usuario');
    return authData;
  }

  document.getElementById('pk-register').addEventListener('click', async () => {
    setStatus('Esperando al autenticador…');
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const credential = await navigator.credentials.create({
        publicKey: {
          rp: { id: location.hostname, name: 'Sandbox TapKeyPass' },
          user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'ana@sandbox.test', displayName: 'Ana Sandbox' },
          challenge,
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          attestation: 'none',
          timeout: 60000,
        },
      });
      const authData = await checkCommon(credential.response, 'webauthn.create', challenge);
      const aaguid = toHex(authData.slice(37, 53));
      stored.credentialId = credential.rawId;
      stored.publicKey = credential.response.getPublicKey();
      authenticatorEl.textContent =
        aaguid === TAPKEYPASS_AAGUID ? 'Autenticador: TapKeyPass (teléfono)' : 'Autenticador: otro autenticador';
      setStatus('Registro verificado.');
    } catch (error) {
      setStatus(`Error: ${error.name || 'Error'} — ${error.message}`);
    }
  });

  document.getElementById('pk-login').addEventListener('click', async () => {
    if (!stored.credentialId) {
      setStatus('Primero crea una llave.');
      return;
    }
    setStatus('Esperando al autenticador…');
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const credential = await navigator.credentials.get({
        publicKey: {
          challenge,
          rpId: location.hostname,
          allowCredentials: [{ type: 'public-key', id: stored.credentialId }],
          userVerification: 'required',
          timeout: 60000,
        },
      });
      const authData = await checkCommon(credential.response, 'webauthn.get', challenge);
      const clientDataHash = await sha256(credential.response.clientDataJSON);
      const signed = new Uint8Array(authData.length + clientDataHash.length);
      signed.set(authData);
      signed.set(clientDataHash, authData.length);
      const key = await crypto.subtle.importKey('spki', stored.publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
        'verify',
      ]);
      const valid = await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        derToRaw(new Uint8Array(credential.response.signature)),
        signed,
      );
      setStatus(valid ? 'Inicio de sesión verificado.' : 'Firma inválida.');
    } catch (error) {
      setStatus(`Error: ${error.name || 'Error'} — ${error.message}`);
    }
  });
})();
