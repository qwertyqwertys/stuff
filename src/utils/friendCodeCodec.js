let portalCorePromise = null;
let lastLoadError = null;

const WASM_MODULES = import.meta.glob('../../crates/portal_core/pkg/portal_core.js');
const PORTAL_CORE_KEY = '../../crates/portal_core/pkg/portal_core.js';

async function loadPortalCore() {
  if (!portalCorePromise) {
    portalCorePromise = (async () => {
      const loader = WASM_MODULES[PORTAL_CORE_KEY];
      if (!loader) {
        lastLoadError = 'portal_core_pkg_missing';
        return null;
      }

      try {
        const mod = await loader();
        if (typeof mod.default === 'function') {
          await mod.default();
        }
        lastLoadError = null;
        return mod;
      } catch (err) {
        lastLoadError = err?.message
          ? `portal_core_init_failed: ${err.message}`
          : 'portal_core_init_failed';
        console.warn('[friendCodeCodec] Failed to initialize portal_core Wasm:', err);
        return null;
      }
    })()
      .then((mod) => {
        if (!mod) {
          portalCorePromise = null;
        }
        return mod;
      })
      .catch((err) => {
        portalCorePromise = null;
        lastLoadError = err?.message
          ? `portal_core_init_failed: ${err.message}`
          : 'portal_core_init_failed';
        return null;
      });
  }

  return portalCorePromise;
}

export async function ensurePortalCore() {
  const mod = await loadPortalCore();
  return Boolean(mod);
}

export function getPortalCoreStatus() {
  return {
    loaded: Boolean(portalCorePromise),
    lastError: lastLoadError,
    hasGlobEntry: Boolean(WASM_MODULES[PORTAL_CORE_KEY]),
  };
}

function safeParseResponse(rawJson) {
  if (typeof rawJson !== 'string' || !rawJson) {
    return { ok: false, error: 'empty_wasm_response', code: null, payload: null };
  }
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'invalid_wasm_json', code: null, payload: null };
    }
    return {
      ok: Boolean(parsed.ok),
      error: parsed.error ?? null,
      code: parsed.code ?? null,
      payload: parsed.payload ?? null,
    };
  } catch {
    return { ok: false, error: 'invalid_wasm_json', code: null, payload: null };
  }
}

export async function encodeFriendCode({ handle, tag, userId = '' }) {
  const mod = await loadPortalCore();
  if (!mod) {
    return {
      ok: false,
      error: lastLoadError || 'portal_core_wasm_not_built',
      code: null,
      payload: null,
    };
  }
  if (typeof mod.encode_friend_code !== 'function') {
    return {
      ok: false,
      error: 'missing_encode_export',
      code: null,
      payload: null,
    };
  }

  try {
    const raw = mod.encode_friend_code(
      String(handle ?? ''),
      String(tag ?? ''),
      String(userId ?? '')
    );
    return safeParseResponse(raw);
  } catch (err) {
    return {
      ok: false,
      error: err?.message ? `encode_threw: ${err.message}` : 'encode_threw',
      code: null,
      payload: null,
    };
  }
}

export async function decodeFriendCode(rawCode) {
  const mod = await loadPortalCore();
  if (!mod) {
    return {
      ok: false,
      error: lastLoadError || 'portal_core_wasm_not_built',
      code: null,
      payload: null,
    };
  }
  if (typeof mod.decode_friend_code !== 'function') {
    return {
      ok: false,
      error: 'missing_decode_export',
      code: null,
      payload: null,
    };
  }

  try {
    const raw = mod.decode_friend_code(String(rawCode ?? ''));
    return safeParseResponse(raw);
  } catch (err) {
    return {
      ok: false,
      error: err?.message ? `decode_threw: ${err.message}` : 'decode_threw',
      code: null,
      payload: null,
    };
  }
}
