import React, { useState } from 'react';
import { encodeFriendCode, decodeFriendCode } from '../utils/friendCodeCodec';

export function FriendCodeBox({
  defaultHandle = 'capybara_user',
  defaultTag = 'CAPY',
  userId = '',
  onDecodedFriend,
}) {
  const [handle, setHandle] = useState(defaultHandle);
  const [tag, setTag] = useState(defaultTag);
  const [inputCode, setInputCode] = useState('');
  const [generatedCode, setGeneratedCode] = useState('');
  const [decodedPayload, setDecodedPayload] = useState(null);
  const [status, setStatus] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleGenerate(e) {
    e.preventDefault();
    setBusy(true);
    setCopied(false);

    try {
      const res = await encodeFriendCode({ handle, tag, userId });
      if (!res?.ok || !res.code) {
        setGeneratedCode('');
        setStatus(`Encode failed: ${res?.error || 'unknown_error'}`);
        return;
      }

      setGeneratedCode(res.code);
      const p = res.payload || {};
      setStatus(`Generated for ${p.handle || handle}#${p.tag || tag}`);
    } catch (err) {
      setGeneratedCode('');
      setStatus(`Encode error: ${err?.message || 'wasm_failed'}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleDecode(e) {
    e.preventDefault();
    setBusy(true);

    try {
      const res = await decodeFriendCode(inputCode);
      if (!res?.ok || !res.payload) {
        setDecodedPayload(null);
        setStatus(`Decode failed: ${res?.error || 'invalid_code'}`);
        return;
      }

      setDecodedPayload(res.payload);
      setStatus(`Decoded ${res.payload.handle}#${res.payload.tag}`);
      if (typeof onDecodedFriend === 'function') {
        onDecodedFriend(res.payload);
      }
    } catch (err) {
      setDecodedPayload(null);
      setStatus(`Decode error: ${err?.message || 'wasm_failed'}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    if (!generatedCode) return;
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setStatus('Could not copy automatically—select the code manually.');
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-900/80 p-3 text-left text-xs text-white">
      <form onSubmit={handleGenerate} className="space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            placeholder="Handle (a-z, 0-9, _, -)"
            maxLength={24}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-white outline-none focus:border-cyan-400"
          />
          <input
            type="text"
            value={tag}
            onChange={(e) => setTag(e.target.value.toUpperCase())}
            placeholder="TAG (3-6)"
            maxLength={8}
            className="w-24 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono uppercase text-white outline-none focus:border-cyan-400"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-cyan-500/20 px-3 py-1.5 font-semibold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50"
          >
            {busy ? 'Working...' : 'Generate CAPY1 Code'}
          </button>

          {generatedCode && (
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-zinc-200 hover:bg-white/10"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>

        {generatedCode && (
          <div className="break-all rounded-lg border border-cyan-500/20 bg-black/50 p-2 font-mono text-[11px] text-cyan-300 select-all">
            {generatedCode}
          </div>
        )}
      </form>

      <form onSubmit={handleDecode} className="flex gap-2 border-t border-white/10 pt-2.5">
        <input
          type="text"
          value={inputCode}
          onChange={(e) => setInputCode(e.target.value)}
          placeholder="Paste CAPY1-... code"
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono text-white outline-none focus:border-cyan-400"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 font-semibold text-white hover:bg-white/15 disabled:opacity-50"
        >
          Decode
        </button>
      </form>

      {decodedPayload && (
        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-2 text-[11px] text-emerald-200">
          <div>
            <strong>{decodedPayload.handle}</strong>#{decodedPayload.tag} (v{decodedPayload.v})
          </div>
          {decodedPayload.user_id && (
            <div className="font-mono text-[10px] text-emerald-300/80">
              ID: {decodedPayload.user_id}
            </div>
          )}
        </div>
      )}

      {status && <p className="text-[11px] text-zinc-400">{status}</p>}
    </div>
  );
}

export default FriendCodeBox;
