let portalCorePromise = null;

const WASM_MODULES = import.meta.glob('../../crates/portal_core/pkg/portal_core.js');

async function loadPortalCore() {
  if (!portalCorePromise) {
    portalCorePromise = (async () => {
      const loader = WASM_MODULES['../../crates/portal_core/pkg/portal_core.js'];
      if (!loader) {
        return null;
      }

      try {
        const mod = await loader();
        if (typeof mod.default === 'function') {
          await mod.default();
        }
        return mod;
      } catch (err) {
        console.warn('[friendCodeCodec] Failed to initialize portal_core Wasm:', err);
        return null;
      }
    })();
  }

  return portalCorePromise;
}

export async function ensurePortalCore() {
  const mod = await loadPortalCore();
  return Boolean(mod);
}

function safeParseResponse(rawJson) {
  if (typeof rawJson !== 'string' || !rawJson) {
    return { ok: false, error: 'empty_wasm_response', code: null, payload: null };
  }
  try {
    return JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'invalid_wasm_json', code: null, payload: null };
  }
}

export async function encodeFriendCode({ handle, tag, userId = '' }) {
  const mod = await loadPortalCore();
  if (!mod || typeof mod.encode_friend_code !== 'function') {
    return {
      ok: false,
      error: 'portal_core_wasm_not_built',
      code: null,
      payload: null,
    };
  }

  const raw = mod.encode_friend_code(
    String(handle ?? ''),
    String(tag ?? ''),
    String(userId ?? '')
  );
  return safeParseResponse(raw);
}

export async function decodeFriendCode(rawCode) {
  const mod = await loadPortalCore();
  if (!mod || typeof mod.decode_friend_code !== 'function') {
    return {
      ok: false,
      error: 'portal_core_wasm_not_built',
      code: null,
      payload: null,
    };
  }

  const raw = mod.decode_friend_code(String(rawCode ?? ''));
  return safeParseResponse(raw);
}
