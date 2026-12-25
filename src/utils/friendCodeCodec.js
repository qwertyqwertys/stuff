import initWasm, {
  encode_friend_code,
  decode_friend_code,
} from '../../portal_core/pkg/portal_core.js';

let initPromise = null;

export async function ensurePortalCore() {
  if (!initPromise) {
    initPromise = initWasm();
  }
  await initPromise;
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
  await ensurePortalCore();
  const raw = encode_friend_code(
    String(handle ?? ''),
    String(tag ?? ''),
    String(userId ?? '')
  );
  return safeParseResponse(raw);
}

export async function decodeFriendCode(rawCode) {
  await ensurePortalCore();
  const raw = decode_friend_code(String(rawCode ?? ''));
  return safeParseResponse(raw);
}
