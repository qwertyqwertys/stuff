use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

const CODE_PREFIX: &str = "CAPY1-";

#[derive(Serialize, Deserialize)]
pub struct FriendCodePayload {
    pub v: u8,
    pub handle: String,
    pub tag: String,
    #[serde(default)]
    pub user_id: Option<String>,
}

#[derive(Serialize)]
struct CodecResponse {
    ok: bool,
    error: Option<String>,
    code: Option<String>,
    payload: Option<FriendCodePayload>,
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc: u32 = 0xFFFF_FFFF;
    for &b in bytes {
        crc ^= b as u32;
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xEDB8_8320 & mask);
        }
    }
    !crc
}

fn base64url_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    let mut i = 0;
    while i < input.len() {
        let b0 = input[i];
        let b1 = if i + 1 < input.len() { input[i + 1] } else { 0 };
        let b2 = if i + 2 < input.len() { input[i + 2] } else { 0 };

        out.push(TABLE[(b0 >> 2) as usize] as char);
        out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        if i + 1 < input.len() {
            out.push(TABLE[(((b1 & 0x0F) << 2) | (b2 >> 6)) as usize] as char);
        }
        if i + 2 < input.len() {
            out.push(TABLE[(b2 & 0x3F) as usize] as char);
        }
        i += 3;
    }
    out
}

fn val_from_b64url(c: u8) -> Option<u8> {
    match c {
        b'A'..=b'Z' => Some(c - b'A'),
        b'a'..=b'z' => Some(c - b'a' + 26),
        b'0'..=b'9' => Some(c - b'0' + 52),
        b'-' => Some(62),
        b'_' => Some(63),
        _ => None,
    }
}

fn base64url_decode(input: &str) -> Result<Vec<u8>, &'static str> {
    let bytes = input.as_bytes();
    if bytes.is_empty() || bytes.len() % 4 == 1 {
        return Err("invalid_base64_length");
    }
    let mut out = Vec::with_capacity(bytes.len() * 3 / 4);
    let mut i = 0;
    while i < bytes.len() {
        let c0 = val_from_b64url(bytes[i]).ok_or("invalid_base64_char")?;
        let c1 = val_from_b64url(bytes[i + 1]).ok_or("invalid_base64_char")?;
        out.push((c0 << 2) | (c1 >> 4));

        if i + 2 < bytes.len() {
            let c2 = val_from_b64url(bytes[i + 2]).ok_or("invalid_base64_char")?;
            out.push(((c1 & 0x0F) << 4) | (c2 >> 2));

            if i + 3 < bytes.len() {
                let c3 = val_from_b64url(bytes[i + 3]).ok_or("invalid_base64_char")?;
                out.push(((c2 & 0x03) << 6) | c3);
            }
        }
        i += 4;
    }
    Ok(out)
}

fn clean_handle(raw: &str) -> String {
    raw.trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .take(20)
        .collect()
}

fn clean_tag(raw: &str) -> String {
    raw.trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .take(6)
        .collect::<String>()
        .to_uppercase()
}

#[wasm_bindgen]
pub fn encode_friend_code(handle: &str, tag: &str, user_id: &str) -> String {
    let clean_h = clean_handle(handle);
    let clean_t = clean_tag(tag);
    if clean_h.is_empty() || clean_t.len() < 3 {
        let res = CodecResponse {
            ok: false,
            error: Some("invalid_handle_or_tag".to_string()),
            code: None,
            payload: None,
        };
        return serde_json::to_string(&res).unwrap_or_default();
    }

    let payload = FriendCodePayload {
        v: 1,
        handle: clean_h,
        tag: clean_t,
        user_id: if user_id.trim().is_empty() {
            None
        } else {
            Some(user_id.trim().to_string())
        },
    };

    let raw_json = match serde_json::to_vec(&payload) {
        Ok(b) => b,
        Err(_) => {
            let res = CodecResponse {
                ok: false,
                error: Some("serialize_failed".to_string()),
                code: None,
                payload: None,
            };
            return serde_json::to_string(&res).unwrap_or_default();
        }
    };

    let sum = crc32(&raw_json).to_be_bytes();
    let encoded_payload = base64url_encode(&raw_json);
    let encoded_sum = base64url_encode(&sum);
    let code = format!("{CODE_PREFIX}{encoded_payload}.{encoded_sum}");

    let res = CodecResponse {
        ok: true,
        error: None,
        code: Some(code),
        payload: Some(payload),
    };
    serde_json::to_string(&res).unwrap_or_default()
}

#[wasm_bindgen]
pub fn decode_friend_code(raw_code: &str) -> String {
    let trimmed = raw_code.trim();
    let Some(rest) = trimmed.strip_prefix(CODE_PREFIX) else {
        return err_json("bad_prefix");
    };
    let Some((b64_payload, b64_sum)) = rest.split_once('.') else {
        return err_json("missing_checksum");
    };

    let Ok(raw_json) = base64url_decode(b64_payload) else {
        return err_json("corrupt_payload");
    };
    let Ok(sum_bytes) = base64url_decode(b64_sum) else {
        return err_json("corrupt_checksum");
    };
    if sum_bytes.len() != 4 {
        return err_json("bad_checksum_length");
    }

    let expected = crc32(&raw_json).to_be_bytes();
    if sum_bytes.as_slice() != expected.as_slice() {
        return err_json("checksum_mismatch");
    }

    let Ok(payload) = serde_json::from_slice::<FriendCodePayload>(&raw_json) else {
        return err_json("bad_payload_schema");
    };
    if payload.v != 1 || payload.handle.is_empty() || payload.tag.len() < 3 {
        return err_json("unsupported_version_or_fields");
    }

    let res = CodecResponse {
        ok: true,
        error: None,
        code: Some(trimmed.to_string()),
        payload: Some(payload),
    };
    serde_json::to_string(&res).unwrap_or_default()
}

fn err_json(reason: &str) -> String {
    let res = CodecResponse {
        ok: false,
        error: Some(reason.to_string()),
        code: None,
        payload: None,
    };
    serde_json::to_string(&res).unwrap_or_else(|_| "{\"ok\":false}".to_string())
}
