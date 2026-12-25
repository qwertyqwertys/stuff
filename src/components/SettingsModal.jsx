import React, { useState, useEffect, useDeferredValue, useRef, useCallback, Component } from 'react';
import { 
  X, ShieldAlert, AlertTriangle, Cpu, Palette, Ghost, Zap, Video, 
  Trash2, Upload, MousePointer,
  Image as ImageIcon, RotateCcw, Type, Users, UserPlus, Eye, Copy, Check, 
  Sun, Moon, Play, Search, Loader2, Crop, Sparkles, Database, Activity, LayoutGrid
} from 'lucide-react';

import gamesData from '../games.json';
import { LOCAL_FONTS, GOOGLE_FONTS } from '../utils/fontSwitcher';
import {
  readChristmasTheme,
  setChristmasTheme,
  CHRISTMAS_THEME_EVENT,
} from '../utils/christmasTheme';
import { FriendCodeBox } from './FriendCodeBox';

const PERF_HUD_STORAGE_KEY = 'capy-show-perf-hud';
const CARD_DENSITY_STORAGE_KEY = 'capy-card-density';
const SOUNDBOARD_BOOST_STORAGE_KEY = 'capy-soundboard-boost';
const CHRISTMAS_SNOW_STORAGE_KEY = 'capy-christmas-snow';
const CUSTOM_CURSOR_STORAGE_KEY = 'capy-custom-cursor';
const CUSTOM_CURSOR_HOTSPOT_KEY = 'capy-custom-cursor-hotspot';
const CUSTOM_CURSOR_STYLE_ID = 'capy-custom-cursor-style';
const CURSOR_UPDATED_EVENT = 'capy-cursor-updated';
const SETTINGS_UPDATED_EVENT = 'capy-settings-updated';
const DEFAULT_ACCENT_COLOR = '#38b2f6';
const ACCENT_COLOR_STORAGE_KEY = 'capy-custom-theme-color';
const DEFAULT_BG_COLOR = '#0D1117';
const BG_COLOR_STORAGE_KEY = 'capy-bg-color';

export const readCustomCursor = () => {
  try {
    const saved = localStorage.getItem(CUSTOM_CURSOR_STORAGE_KEY);
    return typeof saved === 'string' ? saved : '';
  } catch (e) {
    return '';
  }
};

export const readCustomCursorHotspot = () => {
  try {
    const saved = localStorage.getItem(CUSTOM_CURSOR_HOTSPOT_KEY);
    return saved === 'center' ? 'center' : 'topleft';
  } catch (e) {
    return 'topleft';
  }
};

export const applyCustomCursor = (dataUrl = readCustomCursor(), hotspot = readCustomCursorHotspot()) => {
  if (typeof document === 'undefined') return;
  let styleEl = document.getElementById(CUSTOM_CURSOR_STYLE_ID);

  if (!dataUrl) {
    if (styleEl) styleEl.remove();
    return;
  }

  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = CUSTOM_CURSOR_STYLE_ID;
    document.head.appendChild(styleEl);
  }

  const coords = hotspot === 'center' ? '32 32' : '2 2';
  const safeUrl = String(dataUrl).replace(/"/g, '%22');
  styleEl.textContent = `
    [data-game-hover-cursor="true"],
    [data-game-hover-cursor="true"] *,
    .bg-zinc-900\\/40,
    .bg-zinc-900\\/50,
    .bg-zinc-900\\/40 *,
    .bg-zinc-900\\/50 * {
      cursor: url("${safeUrl}") ${coords}, pointer !important;
    }
  `;
};

const normalizeCursorImage = (file) =>
  new Promise((resolve, reject) => {
    if (file.type === 'image/gif' && file.size <= 1024 * 1024) {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Failed to read GIF cursor.'));
      reader.readAsDataURL(file);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.clearRect(0, 0, size, size);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        const scale = Math.min(size / img.naturalWidth, size / img.naturalHeight, 1);
        const drawW = Math.max(1, Math.round(img.naturalWidth * scale));
        const drawH = Math.max(1, Math.round(img.naturalHeight * scale));
        const offsetX = Math.floor((size - drawW) / 2);
        const offsetY = Math.floor((size - drawH) / 2);

        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
        URL.revokeObjectURL(objectUrl);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode cursor image.'));
    };
    img.src = objectUrl;
  });

export const readCardDensity = () => {
  try {
    const saved = localStorage.getItem(CARD_DENSITY_STORAGE_KEY);
    return saved === 'compact' ? 'compact' : 'wide';
  } catch (e) {
    return 'wide';
  }
};

export const readSoundboardBoost = () => {
  try {
    const saved = localStorage.getItem(SOUNDBOARD_BOOST_STORAGE_KEY);
    return saved === '100' ? '100' : '1000';
  } catch (e) {
    return '1000';
  }
};

const readChristmasSnow = () => {
  try {
    const saved = localStorage.getItem(CHRISTMAS_SNOW_STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  } catch (e) {
    return true;
  }
};

const shopItems = [
  { 
    id: 1, 
    type: 'frame', 
    name: 'Cyber Neon Ring', 
    url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="56" fill="none" stroke="%2338b2f6" stroke-width="6" stroke-dasharray="10 4"/></svg>' 
  },
  { 
    id: 2, 
    type: 'frame', 
    name: 'Golden Crown Ring', 
    url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="56" fill="none" stroke="%23fbbf24" stroke-width="5"/><polygon points="60,4 68,22 88,16 76,34 96,44 76,50 82,70 60,60 38,70 44,50 24,44 44,34 32,16 52,22" fill="%23fbbf24" transform="scale(0.3) translate(140, -40)"/></svg>' 
  },
  { 
    id: 3, 
    type: 'frame', 
    name: 'Pixel Retro Box', 
    url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect x="4" y="4" width="112" height="112" fill="none" stroke="%2310b981" stroke-width="8" stroke-dasharray="16 8"/></svg>' 
  },
  { 
    id: 4, 
    type: 'effect', 
    name: 'Matrix', 
    url: 'https://media0.giphy.com/media/v1.Y2lkPTc5MGI3NjExcDZxMHZ5dzdxbjh3eDUzYnluZ2pwNDdobjNrb2w1Z3cxbDV0OWkzYyZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/WoD6JZnwap6s8/giphy.gif' 
  },
  { 
    id: 5, 
    type: 'effect', 
    name: 'Topographic', 
    url: 'https://media4.giphy.com/media/v1.Y2lkPTc5MGI3NjExY3MycmlrM3F6M293bTh5ZGU3MGM3eDlvNW11dHU1Nm5kYWhkN2xjZSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/daMMlb1K9ERQ4L0xU4/giphy.gif' 
  }
];

let activeHudCount = 0;

export function FpsPingHud({ enabled = false }) {
  const [fps, setFps] = useState(60);
  const [frameMs, setFrameMs] = useState(16.7);
  const [ping, setPing] = useState(null);
  const [isPrimary, setIsPrimary] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setIsPrimary(false);
      return;
    }

    activeHudCount += 1;
    const primary = activeHudCount === 1;
    setIsPrimary(primary);

    return () => {
      activeHudCount = Math.max(0, activeHudCount - 1);
      if (primary) {
        setIsPrimary(false);
      }
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !isPrimary) return;

    let rafId;
    let prevNow = null;
    let deltas = [];
    let lastUiUpdate = performance.now();

    const tick = (now) => {
      if (document.hidden) {
        prevNow = null;
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (prevNow !== null) {
        const dt = now - prevNow;
        if (dt > 0 && dt < 2000) {
          deltas.push(dt);
          if (deltas.length > 60) deltas.shift();
        }
      }
      prevNow = now;

      if (now - lastUiUpdate >= 250 && deltas.length > 0) {
        const avgDt = deltas.reduce((sum, d) => sum + d, 0) / deltas.length;
        setFrameMs(Number(avgDt.toFixed(1)));
        setFps(Math.round(1000 / avgDt));
        lastUiUpdate = now;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [enabled, isPrimary]);

  useEffect(() => {
    if (!enabled || !isPrimary) return;

    let cancelled = false;
    const samples = [];
    const targetBase = `${window.location.origin}/favicon.ico`;

    const probe = async () => {
      const url = `${targetBase}?_=${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const start = performance.now();
      try {
        await fetch(url, {
          method: 'HEAD',
          cache: 'no-store',
        });
        if (cancelled) return;

        const entry = performance.getEntriesByName(url).pop();
        const rtt =
          entry && entry.responseStart > 0 && entry.requestStart > 0
            ? entry.responseStart - entry.requestStart
            : performance.now() - start;

        performance.clearResourceTimings();
        samples.push(Math.max(1, Math.round(rtt)));
        if (samples.length > 4) samples.shift();

        const avgPing = Math.round(
          samples.reduce((sum, val) => sum + val, 0) / samples.length
        );
        setPing(avgPing);
      } catch {
        if (!cancelled) setPing(-1);
      }
    };

    probe().then(() => {
      if (!cancelled) probe();
    });

    const interval = setInterval(probe, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [enabled, isPrimary]);

  if (!enabled || !isPrimary) return null;

  return (
    <div
      style={{
        color: '#38BDF8',
        fontFamily: 'var(--site-font, inherit)',
        wordSpacing: '0.15em',
        fontKerning: 'none',
      }}
      className="fixed top-2 right-2 z-[130] pointer-events-none select-none whitespace-nowrap antialiased tabular-nums flex items-center gap-2 text-xs font-normal leading-none tracking-normal"
      aria-label="FPS and Ping overlay"
    >
      <span className="shrink-0">FPS</span>
      <span className="shrink-0">{fps}</span>
      <span className="shrink-0 opacity-45">|</span>
      <span className="shrink-0">PING</span>
      <span className="shrink-0">
        {ping === null ? '--' : ping < 0 ? 'ERR' : `${ping}ms`}
      </span>
    </div>
  );
}

export function ProfileAvatar({ pfpUrl, frameUrl, effectUrl, size = "w-8 h-8", className = "" }) {
  const [effectError, setEffectError] = useState(false);
  const [frameError, setFrameError] = useState(false);
  const [pfpError, setPfpError] = useState(false);

  useEffect(() => {
    setPfpError(false);
  }, [pfpUrl]);

  const isValidUrl = (url) => 
    url && 
    typeof url === 'string' && 
    url.trim() !== '' && 
    url !== 'null' && 
    url !== 'undefined' && 
    !url.includes('i.imgur.com/7gK1QvK.png');

  const hasValidPfp = isValidUrl(pfpUrl) && !pfpError;
  const hasValidFrame = Boolean(isValidUrl(frameUrl) && !frameError);
  const hasValidEffect = Boolean(isValidUrl(effectUrl) && !effectError);

  const isSquareFrame = frameUrl && (frameUrl.toLowerCase().includes('square') || frameUrl.toLowerCase().includes('box') || frameUrl.toLowerCase().includes('green'));

  return (
    <div className={`relative inline-flex items-center justify-center flex-shrink-0 ${size} ${className} overflow-visible`}>
      <div className="w-full h-full rounded-full overflow-hidden flex items-center justify-center relative z-10 bg-[#111923]">
        {hasValidPfp ? (
          <img 
            src={pfpUrl} 
            alt="Profile" 
            onError={() => setPfpError(true)}
            className="w-full h-full rounded-full object-cover"
          />
        ) : (
          <div className="w-full h-full rounded-full bg-[#111923] border border-[#1e3a5f] flex items-center justify-center flex-shrink-0 overflow-hidden">
            <svg className="w-1/2 h-1/2 text-[#22d3ee]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="9" r="3" />
              <path d="M6.5 17.5c1.2-2 3.3-3 5.5-3s4.3 1 5.5 3" />
            </svg>
          </div>
        )}

        {hasValidEffect && (
          <img 
            src={effectUrl} 
            alt="Profile Effect" 
            onError={() => setEffectError(true)}
            className="absolute inset-0 w-full h-full pointer-events-none object-cover rounded-full opacity-90 mix-blend-screen z-20"
          />
        )}
      </div>

      {hasValidFrame && (
        <img 
          src={frameUrl} 
          alt="Profile Frame" 
          onError={() => setFrameError(true)}
          className={`absolute pointer-events-none z-30 select-none ${
            isSquareFrame 
              ? 'inset-[-12%] w-[124%] h-[124%] max-w-none object-contain' 
              : 'inset-[-6%] w-[112%] h-[112%] max-w-none object-contain'
          }`}
        />
      )}
    </div>
  );
}

class SettingsErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("SettingsModal caught a rendering error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      if (!this.props.show) return null;
      return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="bg-zinc-900 border border-red-500/40 p-6 rounded-3xl max-w-sm w-full space-y-4 text-center shadow-2xl text-white">
            <ShieldAlert className="w-10 h-10 text-red-500 mx-auto" />
            <h3 className="text-base font-bold">Settings Encountered an Error</h3>
            <p className="text-xs text-zinc-400 font-mono break-words bg-black/40 p-3 rounded-xl border border-white/5">
              {this.state.error?.message || "An unexpected rendering exception occurred."}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, error: null });
                if (typeof this.props.onClose === 'function') this.props.onClose();
              }}
              className="px-5 py-2.5 bg-red-500 text-black font-bold text-xs uppercase rounded-xl hover:bg-red-400 transition-colors"
            >
              Close & Recover
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const normalizeHexColor = (val, fallback) => {
  if (!val || typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (/^#[0-9A-F]{6}$/i.test(trimmed)) return trimmed;
  if (/^#[0-9A-F]{3}$/i.test(trimmed)) {
    return '#' + trimmed[1] + trimmed[1] + trimmed[2] + trimmed[2] + trimmed[3] + trimmed[3];
  }
  return fallback;
};

const readInitialAccentColor = () => {
  try {
    const saved = localStorage.getItem(ACCENT_COLOR_STORAGE_KEY);
    if (saved && /^#[0-9A-F]{6}$/i.test(saved.trim())) {
      return saved.trim();
    }
  } catch (e) {}
  if (typeof document !== 'undefined') {
    try {
      const cssVal = getComputedStyle(document.documentElement).getPropertyValue('--theme');
      return normalizeHexColor(cssVal, DEFAULT_ACCENT_COLOR);
    } catch (e) {}
  }
  return DEFAULT_ACCENT_COLOR;
};

const readInitialBgColor = () => {
  try {
    const saved = localStorage.getItem(BG_COLOR_STORAGE_KEY);
    if (saved && /^#[0-9A-F]{6}$/i.test(saved.trim())) {
      return saved.trim();
    }
  } catch (e) {}
  if (typeof document !== 'undefined') {
    try {
      const cssVal = getComputedStyle(document.documentElement).getPropertyValue('--site-bg');
      return normalizeHexColor(cssVal, DEFAULT_BG_COLOR);
    } catch (e) {}
  }
  return DEFAULT_BG_COLOR;
};

function AvatarCropperModal({ show, imageSrc, onClose, onSave, isLightMode }) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const imgRef = useRef(null);

  useEffect(() => {
    if (show) {
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setIsImageLoaded(false);
      
      if (imgRef.current && imgRef.current.complete) {
        setIsImageLoaded(true);
      }
    }
  }, [show, imageSrc]);

  if (!show || !imageSrc) return null;

  const handleMouseDown = (e) => {
    if (!isImageLoaded) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - offset.x, y: e.clientY - offset.y });
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    setOffset({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y
    });
  };

  const handleMouseUp = () => setIsDragging(false);

  const handleTouchStart = (e) => {
    if (!isImageLoaded || e.touches.length !== 1) return;
    setIsDragging(true);
    setDragStart({ x: e.touches[0].clientX - offset.x, y: e.touches[0].clientY - offset.y });
  };

  const handleTouchMove = (e) => {
    if (!isDragging || e.touches.length !== 1) return;
    setOffset({
      x: e.touches[0].clientX - dragStart.x,
      y: e.touches[0].clientY - dragStart.y
    });
  };

  const handleTouchEnd = () => setIsDragging(false);

  const handleSaveCrop = () => {
    const img = imgRef.current;
    if (!img || !isImageLoaded || !img.naturalWidth || !img.naturalHeight) {
      alert("Image is still loading. Please wait a moment and try again.");
      return;
    }

    try {
      const canvas = document.createElement('canvas');
      const outputSize = 300;
      const previewSize = 208;

      canvas.width = outputSize;
      canvas.height = outputSize;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        alert("Could not initialize 2D canvas context.");
        return;
      }

      ctx.beginPath();
      ctx.arc(outputSize / 2, outputSize / 2, outputSize / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, outputSize, outputSize);

      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      const aspect = nw / nh;

      const baseRenderHeight = previewSize;
      const baseRenderWidth = previewSize * aspect;
      const scaleToOutput = outputSize / previewSize;

      ctx.save();
      ctx.translate(
        outputSize / 2 + offset.x * scaleToOutput,
        outputSize / 2 + offset.y * scaleToOutput
      );
      ctx.scale(zoom * scaleToOutput, scaleToOutput);
      ctx.drawImage(img, -baseRenderWidth / 2, -baseRenderHeight / 2, baseRenderWidth, baseRenderHeight);
      ctx.restore();

      let croppedUrl = '';
      try {
        croppedUrl = canvas.toDataURL('image/png');
      } catch (e) {
        croppedUrl = canvas.toDataURL('image/jpeg', 0.85);
      }

      if (!croppedUrl || croppedUrl === 'data:,') {
        throw new Error('Canvas exported an empty image string.');
      }

      if (typeof onSave === 'function') onSave(croppedUrl);
      window.dispatchEvent(new Event('capy-profile-updated'));
    } catch (err) {
      console.error("Avatar Crop Error Details:", err);
      if (err.name === 'SecurityError') {
        alert("Cannot crop this image due to cross-origin security restrictions. Please upload a local image file instead.");
      } else {
        alert(`Failed to save image: ${err.message || 'Unknown error'}`);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-none animate-fadeIn">
      <div className={`p-6 rounded-3xl max-w-sm w-full space-y-4 shadow-2xl border ${isLightMode ? 'bg-white text-zinc-900 border-zinc-200' : 'bg-zinc-900 text-white border-white/10'}`}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold flex items-center gap-2">
            <Crop className="w-4 h-4 text-[var(--theme)]" /> Adjust Avatar
          </h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div 
          className="relative w-52 h-52 mx-auto rounded-full overflow-hidden border-4 border-[var(--theme)] cursor-grab active:cursor-grabbing bg-zinc-950 flex items-center justify-center shadow-inner touch-none"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          {!isImageLoaded && (
            <div className="absolute inset-0 flex items-center justify-center bg-zinc-900/80 z-10">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--theme)]" />
            </div>
          )}

          <img 
            ref={imgRef}
            src={imageSrc} 
            alt="Crop preview" 
            crossOrigin={imageSrc?.startsWith('data:') || imageSrc?.startsWith('blob:') ? undefined : "anonymous"}
            draggable={false}
            onLoad={() => setIsImageLoaded(true)}
            onError={() => {
              alert("Failed to load image preview.");
              if (typeof onClose === 'function') onClose();
            }}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
              maxWidth: 'none',
              maxHeight: '100%',
              objectFit: 'contain',
              transition: isDragging ? 'none' : 'transform 0.05s ease-out',
              opacity: isImageLoaded ? 1 : 0
            }}
          />
        </div>

        <div className="space-y-1 pt-2">
          <div className="flex justify-between text-[10px] uppercase font-bold text-zinc-400">
            <span>Zoom Scale</span>
            <span>{Math.round(zoom * 100)}%</span>
          </div>
          <input 
            type="range" 
            min="0.5" 
            max="3" 
            step="0.05" 
            value={zoom} 
            disabled={!isImageLoaded}
            onChange={(e) => setZoom(parseFloat(e.target.value))}
            className="w-full h-1.5 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-[var(--theme)] disabled:opacity-50"
          />
        </div>

        <p className="text-[9px] text-center text-zinc-400 font-medium">
          Drag image to reposition • Use slider to zoom
        </p>

        <div className="flex justify-end gap-2 pt-2">
          <button 
            type="button" 
            onClick={onClose} 
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold uppercase transition-colors"
          >
            Cancel
          </button>
          <button 
            type="button" 
            onClick={handleSaveCrop} 
            disabled={!isImageLoaded}
            className="px-5 py-2 rounded-xl bg-[var(--theme)] text-black text-xs font-bold uppercase hover:opacity-90 transition-opacity shadow-md disabled:opacity-50 flex items-center gap-1.5"
          >
            {!isImageLoaded && <Loader2 className="w-3 h-3 animate-spin" />}
            Save Avatar
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingsModalContent({
  show, onClose, friendCode = '', displayName = '', setDisplayName,
  friends = [], onAddFriend, onViewFriend, onRemoveFriend,
  handlePfpUpload, handleResetPfp,
  performanceMode = false, setPerformanceMode,
  handleBackgroundUpload,
  handleResetBackground,
  bgEnabled = false, bgOpacity = 100, setBgOpacity,
  panicKey = '', setPanicKey,
  themes = {}, applyTheme,
  handleClearSettings, confirmClearSettings = false,
  handleReset, confirmReset = false,
  onViewOwnProfile,
  isLightMode = false, setIsLightMode,
  christmasTheme: christmasThemeProp,
  onToggleChristmasTheme,
  christmasSnowEnabled: christmasSnowEnabledProp,
  onToggleChristmasSnow,
  activeCloak = '', setActiveCloak,
  selectedFrame = '', setSelectedFrame,
  selectedEffect = '', setSelectedEffect,
  selectedFont = 'local-default', setSelectedFont,
  cardDensity: cardDensityProp,
  setCardDensity: setCardDensityProp
}) {
  const [friendInput, setFriendInput] = useState('');
  const [friendInputError, setFriendInputError] = useState('');
  const [decodedFriend, setDecodedFriend] = useState(null);
  const [copied, setCopied] = useState(false);
  const [hasBackground, setHasBackground] = useState(Boolean(bgEnabled));
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const [customCursor, setCustomCursor] = useState(readCustomCursor);
  const [cursorHotspot, setCursorHotspot] = useState(readCustomCursorHotspot);
  const [cursorError, setCursorError] = useState('');

  const [internalChristmasTheme, setInternalChristmasTheme] = useState(readChristmasTheme);
  const activeChristmasTheme = typeof christmasThemeProp === 'boolean'
    ? christmasThemeProp
    : internalChristmasTheme;

  const [internalChristmasSnow, setInternalChristmasSnow] = useState(readChristmasSnow);
  const activeChristmasSnow = typeof christmasSnowEnabledProp === 'boolean'
    ? christmasSnowEnabledProp
    : internalChristmasSnow;

  useEffect(() => {
    const syncCursor = () => {
      const nextUrl = readCustomCursor();
      const nextHotspot = readCustomCursorHotspot();
      setCustomCursor(nextUrl);
      setCursorHotspot(nextHotspot);
      applyCustomCursor(nextUrl, nextHotspot);
    };
    window.addEventListener(CURSOR_UPDATED_EVENT, syncCursor);
    window.addEventListener('storage', syncCursor);
    return () => {
      window.removeEventListener(CURSOR_UPDATED_EVENT, syncCursor);
      window.removeEventListener('storage', syncCursor);
    };
  }, []);

  const handleCursorUpload = useCallback(async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCursorError('');

    if (!file.type.startsWith('image/')) {
      setCursorError('Please upload an image file (PNG, WebP, JPG, SVG, or GIF).');
      e.target.value = '';
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setCursorError('Cursor image must be 4MB or smaller.');
      e.target.value = '';
      return;
    }

    try {
      const processedUrl = await normalizeCursorImage(file);
      try {
        localStorage.setItem(CUSTOM_CURSOR_STORAGE_KEY, processedUrl);
      } catch (storageErr) {
        setCursorError('Image is too large for localStorage. Try a smaller image.');
        e.target.value = '';
        return;
      }
      setCustomCursor(processedUrl);
      applyCustomCursor(processedUrl, cursorHotspot);
      window.dispatchEvent(new Event(CURSOR_UPDATED_EVENT));
      window.dispatchEvent(new Event(SETTINGS_UPDATED_EVENT));
    } catch (err) {
      setCursorError(err?.message || 'Could not process cursor image.');
    }
    e.target.value = '';
  }, [cursorHotspot]);

  const handleResetCursor = useCallback(() => {
    setCursorError('');
    setCustomCursor('');
    try {
      localStorage.removeItem(CUSTOM_CURSOR_STORAGE_KEY);
    } catch (e) {}
    applyCustomCursor('', cursorHotspot);
    window.dispatchEvent(new Event(CURSOR_UPDATED_EVENT));
    window.dispatchEvent(new Event(SETTINGS_UPDATED_EVENT));
  }, [cursorHotspot]);

  const handleCursorHotspotChange = useCallback((nextHotspot) => {
    const normalized = nextHotspot === 'center' ? 'center' : 'topleft';
    setCursorHotspot(normalized);
    try {
      localStorage.setItem(CUSTOM_CURSOR_HOTSPOT_KEY, normalized);
    } catch (e) {}
    if (customCursor) {
      applyCustomCursor(customCursor, normalized);
    }
    window.dispatchEvent(new Event(CURSOR_UPDATED_EVENT));
    window.dispatchEvent(new Event(SETTINGS_UPDATED_EVENT));
  }, [customCursor]);

  useEffect(() => {
    const syncChristmasTheme = (e) => {
      if (typeof e.detail?.enabled === 'boolean') {
        setInternalChristmasTheme(e.detail.enabled);
      } else {
        setInternalChristmasTheme(readChristmasTheme());
      }
    };
    window.addEventListener(CHRISTMAS_THEME_EVENT, syncChristmasTheme);
    window.addEventListener('storage', syncChristmasTheme);
    return () => {
      window.removeEventListener(CHRISTMAS_THEME_EVENT, syncChristmasTheme);
      window.removeEventListener('storage', syncChristmasTheme);
    };
  }, []);

  const handleToggleChristmas = useCallback(() => {
    if (typeof onToggleChristmasTheme === 'function') {
      onToggleChristmasTheme();
      return;
    }
    const next = !activeChristmasTheme;
    setInternalChristmasTheme(next);
    const savedColor = localStorage.getItem('capy-theme') || DEFAULT_ACCENT_COLOR;
    setChristmasTheme(next, savedColor);
  }, [onToggleChristmasTheme, activeChristmasTheme]);

  const handleToggleSnow = useCallback(() => {
    if (typeof onToggleChristmasSnow === 'function') {
      onToggleChristmasSnow();
      return;
    }
    const next = !activeChristmasSnow;
    setInternalChristmasSnow(next);
    try {
      localStorage.setItem(CHRISTMAS_SNOW_STORAGE_KEY, String(next));
    } catch (e) {}
    window.dispatchEvent(new Event(SETTINGS_UPDATED_EVENT));
  }, [onToggleChristmasSnow, activeChristmasSnow]);

  const [internalCardDensity, setInternalCardDensity] = useState(readCardDensity);
  const activeCardDensity = cardDensityProp === 'compact' || cardDensityProp === 'wide'
    ? cardDensityProp
    : internalCardDensity;

  const [soundboardBoost, setSoundboardBoost] = useState(readSoundboardBoost);

  const handleSelectCardDensity = useCallback((nextDensity) => {
    const normalized = nextDensity === 'compact' ? 'compact' : 'wide';
    setInternalCardDensity(normalized);
    if (typeof setCardDensityProp === 'function') {
      setCardDensityProp(normalized);
    }
    try {
      localStorage.setItem(CARD_DENSITY_STORAGE_KEY, normalized);
    } catch (e) {}
    window.dispatchEvent(new Event(SETTINGS_UPDATED_EVENT));
  }, [setCardDensityProp]);

  const handleSelectSoundboardBoost = useCallback((nextBoost) => {
    const normalized = nextBoost === '100' ? '100' : '1000';
    setSoundboardBoost(normalized);
    try {
      localStorage.setItem(SOUNDBOARD_BOOST_STORAGE_KEY, normalized);
    } catch (e) {}
    window.dispatchEvent(new Event(SETTINGS_UPDATED_EVENT));
  }, []);

  const [showPerfHud, setShowPerfHud] = useState(() => {
    try {
      return localStorage.getItem(PERF_HUD_STORAGE_KEY) === 'true';
    } catch (e) {
      return false;
    }
  });

  const [gta3DisclaimerHidden, setGta3DisclaimerHidden] = useState(false);
  const [gta2DisclaimerHidden, setGta2DisclaimerHidden] = useState(false);
  const [gtaDisclaimerHidden, setGtaDisclaimerHidden] = useState(false);
  const [fnaeDisclaimerHidden, setFnaeDisclaimerHidden] = useState(false);
  const [connieDisclaimerHidden, setConnieDisclaimerHidden] = useState(false);
  const [skipIntroHidden, setSkipIntroHidden] = useState(false);

  const [gamesList, setGamesList] = useState([]);
  const [selectedGameForData, setSelectedGameForData] = useState('ALL');

  const initialAccent = readInitialAccentColor();
  const initialBg = readInitialBgColor();

  const [accentPickerValue, setAccentPickerValue] = useState(initialAccent);
  const [previousColor, setPreviousColor] = useState(null);
  const [customThemeColor, setCustomThemeColor] = useState(() => {
    return initialAccent.toLowerCase() !== DEFAULT_ACCENT_COLOR.toLowerCase() ? initialAccent : null;
  });

  const [previousBgColor, setPreviousBgColor] = useState(null);
  const [bgColorValue, setBgColorValue] = useState(initialBg);
  const [isCustomBgColor, setIsCustomBgColor] = useState(() => {
    return initialBg.toLowerCase() !== DEFAULT_BG_COLOR.toLowerCase();
  });

  const accentSwatchRef = useRef(null);
  const bgSwatchRef = useRef(null);
  const pendingAccentRef = useRef(initialAccent);
  const pendingBgRef = useRef(initialBg);
  const accentRafRef = useRef(null);
  const bgRafRef = useRef(null);
  const isLightModeRef = useRef(isLightMode);
  isLightModeRef.current = isLightMode;

  useEffect(() => {
    return () => {
      if (accentRafRef.current) cancelAnimationFrame(accentRafRef.current);
      if (bgRafRef.current) cancelAnimationFrame(bgRafRef.current);
    };
  }, []);

  const scheduleAccentDomWrite = useCallback((hex) => {
    pendingAccentRef.current = hex;
    if (accentSwatchRef.current) {
      accentSwatchRef.current.style.backgroundColor = hex;
    }
    if (accentRafRef.current) return;
    accentRafRef.current = requestAnimationFrame(() => {
      accentRafRef.current = null;
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--theme', pendingAccentRef.current);
      }
    });
  }, []);

  const scheduleBgDomWrite = useCallback((hex) => {
    pendingBgRef.current = hex;
    if (bgSwatchRef.current) {
      bgSwatchRef.current.style.backgroundColor = hex;
    }
    if (bgRafRef.current) return;
    bgRafRef.current = requestAnimationFrame(() => {
      bgRafRef.current = null;
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--site-bg', pendingBgRef.current);
        if (!isLightModeRef.current && document.body.style.backgroundColor !== pendingBgRef.current) {
          document.body.style.backgroundColor = pendingBgRef.current;
        }
      }
    });
  }, []);

  const commitAccentColor = useCallback((hex, isCustomPick = true) => {
    const validHex = normalizeHexColor(hex, DEFAULT_ACCENT_COLOR);
    pendingAccentRef.current = validHex;
    setAccentPickerValue(validHex);
    if (accentSwatchRef.current) {
      accentSwatchRef.current.style.backgroundColor = validHex;
    }
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--theme', validHex);
    }
    if (typeof applyTheme === 'function') {
      applyTheme({ name: isCustomPick ? 'Custom' : 'Default', color: validHex });
    }
    if (isCustomPick && validHex.toLowerCase() !== DEFAULT_ACCENT_COLOR.toLowerCase()) {
      setCustomThemeColor(validHex);
      try {
        localStorage.setItem(ACCENT_COLOR_STORAGE_KEY, validHex);
      } catch (e) {}
    } else {
      setCustomThemeColor(null);
      try {
        localStorage.removeItem(ACCENT_COLOR_STORAGE_KEY);
      } catch (e) {}
    }
  }, [applyTheme]);

  const commitSiteBackgroundColor = useCallback((hex, persist = true) => {
    const validHex = normalizeHexColor(hex, DEFAULT_BG_COLOR);
    pendingBgRef.current = validHex;
    setBgColorValue(validHex);
    if (bgSwatchRef.current) {
      bgSwatchRef.current.style.backgroundColor = validHex;
    }
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--site-bg', validHex);
      if (!isLightModeRef.current) {
        document.body.style.backgroundColor = validHex;
      }
    }
    if (persist) {
      try {
        if (validHex.toLowerCase() === DEFAULT_BG_COLOR.toLowerCase()) {
          localStorage.removeItem(BG_COLOR_STORAGE_KEY);
          setIsCustomBgColor(false);
        } else {
          localStorage.setItem(BG_COLOR_STORAGE_KEY, validHex);
          setIsCustomBgColor(true);
        }
      } catch (e) {}
      window.dispatchEvent(new Event('capy-bg-updated'));
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isLightMode) {
      document.body.style.backgroundColor = '';
    } else {
      document.documentElement.style.setProperty('--site-bg', pendingBgRef.current);
      document.body.style.backgroundColor = pendingBgRef.current;
    }
  }, [isLightMode]);

  useEffect(() => {
    const syncSettings = () => {
      try {
        setShowPerfHud(localStorage.getItem(PERF_HUD_STORAGE_KEY) === 'true');
        setInternalCardDensity(readCardDensity());
        setSoundboardBoost(readSoundboardBoost());
        setInternalChristmasSnow(readChristmasSnow());
        setCustomCursor(readCustomCursor());
        setCursorHotspot(readCustomCursorHotspot());
      } catch (e) {}
    };
    const syncBgColor = () => {
      try {
        const saved = localStorage.getItem(BG_COLOR_STORAGE_KEY);
        const valid = normalizeHexColor(saved, DEFAULT_BG_COLOR);
        pendingBgRef.current = valid;
        setBgColorValue(valid);
        setIsCustomBgColor(Boolean(saved && /^#[0-9A-F]{6}$/i.test(saved) && saved.toLowerCase() !== DEFAULT_BG_COLOR.toLowerCase()));
        document.documentElement.style.setProperty('--site-bg', valid);
        if (!isLightModeRef.current) {
          document.body.style.backgroundColor = valid;
        }
      } catch (e) {}
    };
    const syncCustomAccent = () => {
      try {
        const saved = localStorage.getItem(ACCENT_COLOR_STORAGE_KEY);
        const valid = normalizeHexColor(saved, DEFAULT_ACCENT_COLOR);
        pendingAccentRef.current = valid;
        setAccentPickerValue(valid);
        setCustomThemeColor(saved && /^#[0-9A-F]{6}$/i.test(saved) && saved.toLowerCase() !== DEFAULT_ACCENT_COLOR.toLowerCase() ? saved : null);
      } catch (e) {}
    };
    const handleStorage = () => {
      syncSettings();
      syncBgColor();
      syncCustomAccent();
    };
    window.addEventListener(SETTINGS_UPDATED_EVENT, syncSettings);
    window.addEventListener('capy-bg-updated', syncBgColor);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, syncSettings);
      window.removeEventListener('capy-bg-updated', syncBgColor);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const handleTogglePerfHud = () => {
    const next = !showPerfHud;
    setShowPerfHud(next);
    try {
      localStorage.setItem(PERF_HUD_STORAGE_KEY, String(next));
    } catch (e) {}
    window.dispatchEvent(new Event(SETTINGS_UPDATED_EVENT));
  };

  useEffect(() => {
    if (show) {
      try {
        setShowPerfHud(localStorage.getItem(PERF_HUD_STORAGE_KEY) === 'true');
        setInternalCardDensity(readCardDensity());
        setSoundboardBoost(readSoundboardBoost());
        setInternalChristmasSnow(readChristmasSnow());
        setCustomCursor(readCustomCursor());
        setCursorHotspot(readCustomCursorHotspot());
      } catch (e) {}
      setGta3DisclaimerHidden(localStorage.getItem('gta3_disclaimer_accepted') === 'true');
      setGta2DisclaimerHidden(localStorage.getItem('gta2_disclaimer_accepted') === 'true');
      setGtaDisclaimerHidden(localStorage.getItem('gta_disclaimer_accepted') === 'true');
      setFnaeDisclaimerHidden(localStorage.getItem('fnae_disclaimer_accepted') === 'true');
      setConnieDisclaimerHidden(localStorage.getItem('hide_connie_disclaimer') === 'true');
      setSkipIntroHidden(localStorage.getItem('skipIntro') === 'true');
      
      const gameArray = Array.isArray(gamesData) ? gamesData : (gamesData.games || []);
      const validGames = gameArray.filter((game) => {
        const titleLower = (game.title || game.name || "").toLowerCase();
        return (
          !titleLower.includes('request') && 
          !titleLower.includes('report') && 
          !titleLower.includes('form') &&
          !titleLower.includes('blooket') && 
          !titleLower.includes('cheat')
        );
      });
      setGamesList(validGames);
    }
  }, [show]);

  const handleToggleGta3Disclaimer = () => {
    if (gta3DisclaimerHidden) {
      localStorage.removeItem('gta3_disclaimer_accepted');
      setGta3DisclaimerHidden(false);
    } else {
      localStorage.setItem('gta3_disclaimer_accepted', 'true');
      setGta3DisclaimerHidden(true);
    }
    window.dispatchEvent(new Event('capy-disclaimers-updated'));
  };

  const handleToggleGta2Disclaimer = () => {
    if (gta2DisclaimerHidden) {
      localStorage.removeItem('gta2_disclaimer_accepted');
      setGta2DisclaimerHidden(false);
    } else {
      localStorage.setItem('gta2_disclaimer_accepted', 'true');
      setGta2DisclaimerHidden(true);
    }
    window.dispatchEvent(new Event('capy-disclaimers-updated'));
  };
  
  const handleToggleGtaDisclaimer = () => {
    if (gtaDisclaimerHidden) {
      localStorage.removeItem('gta_disclaimer_accepted');
      setGtaDisclaimerHidden(false);
    } else {
      localStorage.setItem('gta_disclaimer_accepted', 'true');
      setGtaDisclaimerHidden(true);
    }
    window.dispatchEvent(new Event('capy-disclaimers-updated'));
  };

  const handleToggleFnaeDisclaimer = () => {
    if (fnaeDisclaimerHidden) {
      localStorage.removeItem('fnae_disclaimer_accepted');
      setFnaeDisclaimerHidden(false);
    } else {
      localStorage.setItem('fnae_disclaimer_accepted', 'true');
      setFnaeDisclaimerHidden(true);
    }
    window.dispatchEvent(new Event('capy-disclaimers-updated'));
  };

  const handleToggleConnieDisclaimer = () => {
    if (connieDisclaimerHidden) {
      localStorage.removeItem('hide_connie_disclaimer');
      setConnieDisclaimerHidden(false);
    } else {
      localStorage.setItem('hide_connie_disclaimer', 'true');
      setConnieDisclaimerHidden(true);
    }
    window.dispatchEvent(new Event('capy-disclaimers-updated'));
  };

  const handleToggleSkipIntro = () => {
    if (skipIntroHidden) {
      localStorage.removeItem('skipIntro');
      setSkipIntroHidden(false);
    } else {
      localStorage.setItem('skipIntro', 'true');
      setSkipIntroHidden(true);
    }
  };

  const dumpIDB = (dbName) => {
    return new Promise((resolve) => {
      const req = indexedDB.open(dbName);
      req.onsuccess = (e) => {
        const db = e.target.result;
        const dbData = {};
        const storeNames = Array.from(db.objectStoreNames);
        if (storeNames.length === 0) return resolve(dbData);
        let done = 0;
        const tx = db.transaction(storeNames, "readonly");
        storeNames.forEach((s) => {
          const store = tx.objectStore(s);
          const getReq = store.getAll();
          getReq.onsuccess = () => {
            dbData[s] = getReq.result;
            done++;
            if (done === storeNames.length) resolve(dbData);
          };
          getReq.onerror = () => {
            done++;
            if (done === storeNames.length) resolve(dbData);
          };
        });
      };
      req.onerror = () => resolve({});
    });
  };

  const restoreIDB = (dbName, storesData) => {
    return new Promise((resolve) => {
      const storeNames = Object.keys(storesData);
      if (storeNames.length === 0) return resolve();
      const req = indexedDB.open(dbName);
      req.onsuccess = (e) => {
        const db = e.target.result;
        try {
          const tx = db.transaction(storeNames, "readwrite");
          storeNames.forEach((s) => {
            const store = tx.objectStore(s);
            store.clear();
            storesData[s].forEach((item) => store.put(item));
          });
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (err) {
          resolve();
        }
      };
      req.onerror = () => resolve();
    });
  };

  const handleExportGameData = async () => {
    const saveData = {
      game: selectedGameForData,
      timestamp: new Date().toISOString(),
      localStorage: {},
      indexedDB: {}
    };

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (selectedGameForData === "ALL" || key.toLowerCase().includes(selectedGameForData.toLowerCase())) {
        saveData.localStorage[key] = localStorage.getItem(key);
      }
    }

    if (window.indexedDB && indexedDB.databases) {
      try {
        const dbs = await indexedDB.databases();
        for (const dbInfo of dbs) {
          if (!dbInfo.name) continue;
          if (selectedGameForData === "ALL" || dbInfo.name.toLowerCase().includes(selectedGameForData.toLowerCase())) {
            saveData.indexedDB[dbInfo.name] = await dumpIDB(dbInfo.name);
          }
        }
      } catch (e) {
        console.warn("IndexedDB export error:", e);
      }
    }

    const fileName = `${selectedGameForData.toLowerCase().replace(/[^a-z0-9]/g, "-")}-save-${new Date().toISOString().slice(0, 10)}.json`;
    const blob = new Blob([JSON.stringify(saveData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportGameData = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target.result);

        if (data.localStorage) {
          Object.keys(data.localStorage).forEach((key) => {
            localStorage.setItem(key, data.localStorage[key]);
          });
        }

        if (data.indexedDB) {
          for (const dbName of Object.keys(data.indexedDB)) {
            await restoreIDB(dbName, data.indexedDB[dbName]);
          }
        }

        alert("Save data imported successfully!");
      } catch (err) {
        alert("Error importing save file: " + err.message);
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const handleClearGameData = async () => {
    const gameName = selectedGameForData === "ALL" ? "ALL games" : selectedGameForData;

    if (!window.confirm(`Are you sure you want to clear saved data for ${gameName}?`)) return;

    if (selectedGameForData === "ALL") {
      localStorage.clear();
      if (window.indexedDB && indexedDB.databases) {
        const dbs = await indexedDB.databases();
        dbs.forEach((db) => indexedDB.deleteDatabase(db.name));
      }
    } else {
      Object.keys(localStorage).forEach((key) => {
        if (key.toLowerCase().includes(selectedGameForData.toLowerCase())) {
          localStorage.removeItem(key);
        }
      });
      if (window.indexedDB && indexedDB.databases) {
        const dbs = await indexedDB.databases();
        dbs.forEach((db) => {
          if (db.name.toLowerCase().includes(selectedGameForData.toLowerCase())) {
            indexedDB.deleteDatabase(db.name);
          }
        });
      }
    }

    alert(`Data cleared for ${gameName}.`);
  };

  const nameInputRef = useRef(null);
  const [localDisplayName, setLocalDisplayName] = useState(displayName);

  useEffect(() => {
    setLocalDisplayName(displayName);
  }, [displayName]);

  const handleNameInputChange = async (e) => {
    const text = e.target.value.slice(0, 25);
    setLocalDisplayName(text);
    if (typeof setDisplayName === 'function') {
      setDisplayName(text);
    }

    localStorage.setItem('capy-username', text);
    localStorage.setItem('capy-display-name', text);
    localStorage.setItem('username', text);
    window.dispatchEvent(new Event('capy-username-updated'));

    const currentId = localStorage.getItem('capy-uid') || '';
    const currentPfp = localStorage.getItem('capy-pfp') || localStorage.getItem('capy-avatar') || '';
    const currentFrame = localStorage.getItem('capy-selected-frame') || '';
    const currentEffect = localStorage.getItem('capy-selected-effect') || '';

    try {
      await fetch('https://capybara-science-backend.ljkl.workers.dev/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: currentId,
          username: text,
          avatar_url: currentPfp || null,
          frame_url: currentFrame || null,
          effect_url: currentEffect || null
        })
      });
      window.dispatchEvent(new Event('capy-profile-updated'));
    } catch (err) {
      console.error('[SettingsModal] Name sync failed:', err);
    }
  };

  const modalRef = useRef(null);
  const pfpInputRef = useRef(null);
  const cursorInputRef = useRef(null);
  const dataImportInputRef = useRef(null);

  const [cropperOpen, setCropperOpen] = useState(false);
  const [imageToCrop, setImageToCrop] = useState(null);

  useEffect(() => {
    setHasBackground(Boolean(bgEnabled));
  }, [bgEnabled]);

  useEffect(() => {
    if (!show || cropperOpen) return;
    const modalElement = modalRef.current;
    if (!modalElement) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && typeof onClose === 'function') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [show, onClose, cropperOpen]);

  const handleAddDecodedFriend = useCallback((candidate = decodedFriend) => {
    const code = String(candidate?.code || '').trim().slice(0, 100);
    const name = String(candidate?.name || '').trim();

    if (!code || !code.startsWith('CAPY1-') || !name) {
      setFriendInputError('Click Decode on a CAPY1- code first so we can read their name.');
      return;
    }

    const ownCode = String(friendCode || '').trim();
    if (ownCode && code.toLowerCase() === ownCode.toLowerCase()) {
      setFriendInputError("You can't add your own friend code.");
      return;
    }

    const alreadyExists = Array.isArray(friends) && friends.some((f) => {
      if (!f) return false;
      return String(f.code || '').trim().toLowerCase() === code.toLowerCase();
    });

    if (alreadyExists) {
      setFriendInputError(`${name} is already in your friends list.`);
      return;
    }

    setFriendInputError('');
    if (typeof onAddFriend === 'function') {
      onAddFriend({ code, name });
    }
    setFriendInput('');
    setDecodedFriend(null);
  }, [decodedFriend, friendCode, friends, onAddFriend]);

  if (!show) {
    return <FpsPingHud enabled={showPerfHud} />;
  }

  const handleCopyCode = () => {
    if (friendCode) {
      navigator.clipboard.writeText(friendCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleAddFriendClick = () => {
    const trimmed = friendInput.trim().slice(0, 100);
    if (!trimmed) {
      setFriendInputError('Paste a friend’s CAPY1- code, click Decode below, then add them.');
      document.getElementById('friend-code-input')?.focus();
      return;
    }

    if (decodedFriend && decodedFriend.code.toLowerCase() === trimmed.toLowerCase()) {
      handleAddDecodedFriend(decodedFriend);
      return;
    }

    if (trimmed.startsWith('CAPY1-')) {
      setFriendInputError('Click Decode in the CAPY1 section below to check this code first.');
      return;
    }

    if (typeof onAddFriend === 'function') {
      setFriendInputError('');
      onAddFriend(trimmed);
      setFriendInput('');
      setDecodedFriend(null);
    }
  };

  const handlePanicKeyDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key !== 'Escape' && e.key !== 'Tab') {
      if (typeof setPanicKey === 'function') setPanicKey(e.key);
    }
  };

  const handlePfpChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please upload a valid image file for your profile picture.');
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert('Profile picture file is too large. Max size is 10MB.');
      e.target.value = '';
      return;
    }

    if (file.type === 'image/gif') {
      if (typeof handlePfpUpload === 'function') {
        const syntheticTarget = { files: [file], value: file };
        const syntheticEvent = {
          target: syntheticTarget,
          files: [file],
          file: file,
          toString: () => file,
          valueOf: () => file
        };
        try {
          handlePfpUpload(syntheticEvent);
        } catch (err1) {
          try { handlePfpUpload(file); } catch (err2) {}
        }
      }
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result) {
        setImageToCrop(reader.result);
        setCropperOpen(true);
      }
    };
    reader.onerror = () => {
      alert('Failed to read image file. Please try another picture.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCropSave = (croppedDataUrl) => {
    if (typeof handlePfpUpload === 'function') {
      let file = null;
      try {
        const arr = croppedDataUrl.split(',');
        if (arr.length >= 2) {
          const mimeMatch = arr[0].match(/:(.*?);/);
          const mime = mimeMatch ? mimeMatch[1] : 'image/png';
          const bstr = atob(arr[1]);
          let n = bstr.length;
          const u8arr = new Uint8Array(n);
          while (n--) {
            u8arr[n] = bstr.charCodeAt(n);
          }
          file = new File([u8arr], 'avatar.png', { type: mime });
        }
      } catch (err) {
        console.warn("Failed to convert croppedDataUrl to File:", err);
      }

      const syntheticTarget = {
        files: file ? [file] : [croppedDataUrl],
        value: croppedDataUrl
      };

      const syntheticEvent = {
        target: syntheticTarget,
        files: syntheticTarget.files,
        file: file || croppedDataUrl,
        dataUrl: croppedDataUrl,
        toString: () => croppedDataUrl,
        valueOf: () => croppedDataUrl
      };

      try {
        handlePfpUpload(syntheticEvent);
      } catch (err1) {
        try {
          handlePfpUpload(croppedDataUrl);
        } catch (err2) {
          if (file) handlePfpUpload(file);
        }
      }
    }
    setCropperOpen(false);
    setImageToCrop(null);
  };

  const handleBackgroundChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      alert('Please upload a valid image or video file for the background.');
      e.target.value = '';
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      alert('Background file is too large. Max size is 20MB.');
      e.target.value = '';
      return;
    }

    setHasBackground(true);
    if (typeof handleBackgroundUpload === 'function') {
      handleBackgroundUpload(e);
    }
  };

  const modalBg = isLightMode ? "bg-white border-zinc-200 text-zinc-900" : "bg-zinc-900 border-white/10 text-white";
  const sectionBg = isLightMode ? "bg-zinc-100 border-zinc-200" : "bg-white/5 border-white/5";
  const inputBg = isLightMode ? "bg-white border-zinc-300 text-black placeholder:text-zinc-400" : "bg-zinc-800 border-white/10 text-white";
  const headerText = isLightMode ? "text-zinc-900" : "text-[var(--theme)]";

  const matchesSearch = (keywords) => {
    if (!deferredSearchQuery.trim()) return true;
    const q = deferredSearchQuery.toLowerCase().trim();
    return keywords.some(kw => kw.toLowerCase().includes(q) || q.includes(kw.toLowerCase()));
  };

  return (
    <>
      <FpsPingHud enabled={showPerfHud} />

      <input 
        ref={pfpInputRef}
        type="file" 
        accept="image/png, image/jpeg, image/gif, image/webp" 
        onChange={handlePfpChange} 
        className="hidden" 
      />

      <input
        ref={cursorInputRef}
        type="file"
        accept="image/png, image/jpeg, image/gif, image/webp, image/svg+xml"
        onChange={handleCursorUpload}
        className="hidden"
      />

      <input 
        ref={dataImportInputRef}
        type="file" 
        accept=".json" 
        onChange={handleImportGameData} 
        className="hidden" 
      />

      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
        <div 
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
          className={`${modalBg} border rounded-3xl max-w-lg w-full relative shadow-2xl max-h-[90vh] flex flex-col overflow-hidden`}
        >
          {/* HEADER */}
          <div className={`flex items-center justify-between border-b ${isLightMode ? 'border-zinc-200' : 'border-white/5'} px-6 pt-6 pb-4 ${modalBg} z-20 flex-shrink-0`}>
            <h2 id="settings-title" className={`text-xl font-bold flex items-center gap-2 ${headerText}`}>
              <ShieldAlert className={`w-5 h-5 ${isLightMode ? 'text-[var(--theme)]' : ''}`} /> System Settings
            </h2>
            <button 
              type="button"
              onClick={onClose} 
              className={`${isLightMode ? 'text-zinc-700 hover:text-black hover:bg-zinc-100' : 'text-zinc-300 hover:text-white hover:bg-white/5'} p-1 rounded-lg transition-colors focus:ring-2 focus:ring-[var(--theme)] outline-none`}
              aria-label="Close settings"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          {/* SCROLLABLE CONTENT BODY */}
          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6 custom-scrollbar">
            
            <div className="relative">
              <Search className={`absolute left-3 top-3 w-4 h-4 ${isLightMode ? 'text-zinc-400' : 'text-zinc-500'}`} />
              <input
                type="text"
                placeholder="Type to search settings (e.g., fps, ping, cards, data, theme, background)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`w-full pl-9 pr-4 py-2.5 ${inputBg} border rounded-xl text-xs outline-none font-medium transition-all focus:border-[var(--theme)] focus:ring-1 focus:ring-[var(--theme)]`}
              />
              {searchQuery && (
                <button 
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-3 text-[10px] font-bold uppercase opacity-60 hover:opacity-100 focus:outline-none"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="space-y-6">
              
              {/* CUSTOM GAME-HOVER CURSOR */}
              {matchesSearch(['cursor', 'mouse', 'pointer', 'capybara', 'upload', 'image', 'hotspot', 'game', 'hover']) && (
                <section className={`space-y-3 p-4 rounded-2xl border transition-all ${sectionBg}`}>
                  <div className="flex items-center justify-between">
                    <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
                      <MousePointer className="w-3.5 h-3.5 text-[var(--theme)]" /> Custom Cursor
                    </label>
                    <span className="text-[9px] font-mono uppercase text-[var(--theme)]">
                      {customCursor ? 'Custom' : 'Default Game Hover'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => cursorInputRef.current?.click()}
                      className={`p-3 ${inputBg} border rounded-xl text-[9px] font-black uppercase text-center cursor-pointer hover:border-[var(--theme)] transition-colors flex flex-col items-center justify-center gap-1`}
                    >
                      <Upload className="w-3.5 h-3.5 text-[var(--theme)]" />
                      Upload Cursor IMG
                    </button>
                    <button
                      type="button"
                      onClick={handleResetCursor}
                      disabled={!customCursor}
                      className={`p-3 border rounded-xl text-[9px] font-black uppercase flex flex-col items-center justify-center gap-1 transition-colors disabled:opacity-40 ${isLightMode ? 'bg-red-50 border-red-100 text-red-600 hover:bg-red-100' : 'bg-red-500/20 border-red-500/30 text-red-400 hover:bg-red-500/30'}`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Cursor
                    </button>
                  </div>

                  {customCursor && (
                    <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${isLightMode ? 'bg-white border-zinc-200' : 'bg-black/25 border-white/10'}`}>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={customCursor}
                          alt="Custom cursor preview"
                          className="w-9 h-9 rounded-lg object-contain bg-zinc-950/60 border border-white/10 p-1 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold truncate">Active Game Hover Cursor</div>
                          <div className="text-[8px] uppercase text-zinc-400">64px max auto-fit</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCursorHotspotChange('topleft')}
                          className={`px-2 py-1 rounded-lg text-[8px] font-black uppercase transition-colors ${
                            cursorHotspot === 'topleft'
                              ? 'bg-[var(--theme)] text-black'
                              : isLightMode ? 'bg-zinc-100 text-zinc-700' : 'bg-white/10 text-zinc-300'
                          }`}
                        >
                          Tip
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCursorHotspotChange('center')}
                          className={`px-2 py-1 rounded-lg text-[8px] font-black uppercase transition-colors ${
                            cursorHotspot === 'center'
                              ? 'bg-[var(--theme)] text-black'
                              : isLightMode ? 'bg-zinc-100 text-zinc-700' : 'bg-white/10 text-zinc-300'
                          }`}
                        >
                          Center
                        </button>
                      </div>
                    </div>
                  )}

                  {cursorError && (
                    <p className="text-[9px] text-red-400 font-bold">{cursorError}</p>
                  )}
                </section>
              )}

              {/* GAME CARD LAYOUT (COMPACT VS WIDE) */}
              {matchesSearch(['cards', 'card', 'layout', 'compact', 'wide', 'grid', 'density', 'games']) && (
                <section className={`space-y-3 p-4 rounded-2xl border transition-all ${isLightMode ? 'bg-zinc-50 border-zinc-200' : 'bg-white/5 border-white/5'}`}>
                  <div className="flex items-center justify-between">
                    <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
                      <LayoutGrid className="w-3.5 h-3.5 text-[var(--theme)]" /> Game Card Layout
                    </label>
                    <span className="text-[9px] font-mono uppercase text-[var(--theme)]">
                      {activeCardDensity === 'compact' ? 'Compact' : 'Wide'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'compact', label: 'Compact Cards', desc: 'More games per row' },
                      { id: 'wide', label: 'Wide Cards', desc: 'Larger thumbnails' }
                    ].map((option) => {
                      const isSelected = activeCardDensity === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => handleSelectCardDensity(option.id)}
                          className={`p-3 border rounded-xl text-left transition-all outline-none focus:ring-2 focus:ring-[var(--theme)] ${
                            isSelected
                              ? 'bg-[var(--theme)] text-black border-[var(--theme)] shadow-md'
                              : isLightMode
                                ? 'bg-white border-zinc-200 text-zinc-800 hover:border-zinc-400'
                                : 'bg-white/5 border-white/10 text-zinc-200 hover:text-white hover:border-white/20'
                          }`}
                        >
                          <div className="text-[10px] font-black uppercase">{option.label}</div>
                          <div className={`text-[8px] font-medium mt-0.5 ${isSelected ? 'text-black/80' : isLightMode ? 'text-zinc-500' : 'text-zinc-400'}`}>
                            {option.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* SOUNDBOARD BOOST MULTIPLIER (1000X VS 100X) */}
              {matchesSearch(['soundboard', 'boost', '100x', '1000x', 'multiplier', 'rapid', 'sound', 'sounds', 'spam']) && (
                <section className={`space-y-3 p-4 rounded-2xl border transition-all ${isLightMode ? 'bg-zinc-50 border-zinc-200' : 'bg-white/5 border-white/5'}`}>
                  <div className="flex items-center justify-between">
                    <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
                      <Zap className="w-3.5 h-3.5 text-[var(--theme)]" /> Soundboard Boost
                    </label>
                    <span className="text-[9px] font-mono uppercase text-[var(--theme)]">
                      {soundboardBoost}X
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: '1000', label: '1000X Boost', desc: 'Default ultra burst' },
                      { id: '100', label: '100X Boost', desc: 'Standard rapid burst' }
                    ].map((option) => {
                      const isSelected = soundboardBoost === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => handleSelectSoundboardBoost(option.id)}
                          className={`p-3 border rounded-xl text-left transition-all outline-none focus:ring-2 focus:ring-[var(--theme)] ${
                            isSelected
                              ? 'bg-[var(--theme)] text-black border-[var(--theme)] shadow-md'
                              : isLightMode
                                ? 'bg-white border-zinc-200 text-zinc-800 hover:border-zinc-400'
                                : 'bg-white/5 border-white/10 text-zinc-200 hover:text-white hover:border-white/20'
                          }`}
                        >
                          <div className="text-[10px] font-black uppercase">{option.label}</div>
                          <div className={`text-[8px] font-medium mt-0.5 ${isSelected ? 'text-black/80' : isLightMode ? 'text-zinc-500' : 'text-zinc-400'}`}>
                            {option.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* DATA SAVING CARD */}
              {matchesSearch(['data', 'saving', 'export', 'import', 'clear', 'backup', 'games']) && (
                <section className={`space-y-4 ${isLightMode ? 'bg-zinc-50 border-zinc-200' : 'bg-[var(--theme)]/5 border-[var(--theme)]/10'} p-4 rounded-2xl border transition-all`}>
                  <div>
                    <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-[var(--theme)]'}`}>
                      <Database className="w-3 h-3" /> Data Saving
                    </label>
                    <p className={`text-[9px] mt-1 ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                      Export, import, or clear browser data saved by this site
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className={`text-[9px] uppercase font-bold ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                      Select Game:
                    </label>
                    <select
                      value={selectedGameForData}
                      onChange={(e) => setSelectedGameForData(e.target.value)}
                      className={`w-full ${inputBg} border rounded-xl p-2.5 text-xs outline-none font-medium cursor-pointer transition-all focus:border-[var(--theme)] focus:ring-1 focus:ring-[var(--theme)]`}
                    >
                      <option value="ALL">All Games (Full Backup)</option>
                      {gamesList.map((game, idx) => {
                        const val = game.id || game.title || game.name;
                        const label = game.title || game.name;
                        return (
                          <option key={idx} value={val}>
                            {label}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleExportGameData}
                      className={`p-2.5 border rounded-xl text-[9px] font-black uppercase transition-all outline-none focus:ring-1 focus:ring-[var(--theme)] ${isLightMode ? 'bg-white border-zinc-300 text-zinc-900 hover:border-[var(--theme)]' : 'bg-white/5 border-white/10 text-white hover:border-[var(--theme)]'}`}
                    >
                      Export
                    </button>
                    <button
                      type="button"
                      onClick={() => dataImportInputRef.current?.click()}
                      className={`p-2.5 border rounded-xl text-[9px] font-black uppercase transition-all outline-none focus:ring-1 focus:ring-[var(--theme)] ${isLightMode ? 'bg-white border-zinc-300 text-zinc-900 hover:border-[var(--theme)]' : 'bg-white/5 border-white/10 text-white hover:border-[var(--theme)]'}`}
                    >
                      Import
                    </button>
                    <button
                      type="button"
                      onClick={handleClearGameData}
                      className={`p-2.5 border rounded-xl text-[9px] font-black uppercase transition-all outline-none focus:ring-1 focus:ring-red-400 ${isLightMode ? 'bg-red-50 border-red-200 text-red-600 hover:bg-red-100' : 'bg-red-500/20 border-red-500/30 text-red-400 hover:bg-red-500/30'}`}
                    >
                      Clear
                    </button>
                  </div>
                </section>
              )}

              {/* PROFILE IDENTITY & SHOP */}
              {matchesSearch(['identity', 'profile', 'name', 'avatar', 'shop', 'border', 'effect', 'cropper', 'crop', 'friend', 'code']) && (
                <section className={`space-y-4 ${isLightMode ? 'bg-zinc-50 border-zinc-200' : 'bg-[var(--theme)]/5 border-[var(--theme)]/10'} p-4 rounded-2xl border transition-all`}>
                  <div className="flex items-center justify-between">
                    <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-[var(--theme)]'}`}>
                      <Type className="w-3 h-3" /> Profile Identity & Shop
                    </label>
                    <button 
                      type="button"
                      onClick={onViewOwnProfile}
                      className="flex items-center gap-1.5 px-3 py-1 bg-[var(--theme)] text-black rounded-full text-[9px] font-black uppercase hover:opacity-80 transition-opacity focus:ring-2 focus:ring-offset-1 focus:ring-[var(--theme)] outline-none"
                    >
                      <Eye className="w-3 h-3" /> View My Profile
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <button 
                        type="button"
                        onClick={() => pfpInputRef.current?.click()}
                        className={`p-3 ${inputBg} border rounded-xl text-[9px] font-black uppercase text-center cursor-pointer hover:border-[var(--theme)] transition-colors flex flex-col items-center justify-center`}
                      >
                        <Crop className="w-3 h-3 mx-auto mb-1 text-[var(--theme)]" />
                        Upload & Crop PFP
                      </button>
                      <button 
                        type="button"
                        onClick={handleResetPfp}
                        className={`p-3 border rounded-xl text-[9px] font-black uppercase flex flex-col items-center justify-center gap-1 transition-colors focus:ring-2 focus:ring-red-400 outline-none ${isLightMode ? 'bg-red-50 border-red-100 text-red-600 hover:bg-red-100' : 'bg-red-500/20 border-red-500/30 text-red-400 hover:bg-red-500/30'}`}
                      >
                        <RotateCcw className="w-3 h-3" /> Reset Avatar
                      </button>
                    </div>
                    
                    <input 
                      ref={nameInputRef}
                      type="text" 
                      placeholder="Custom Display Name..."
                      value={localDisplayName} 
                      onChange={handleNameInputChange}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                      }}
                      className={`w-full ${inputBg} border rounded-xl p-3 text-xs outline-none font-bold transition-all focus:border-[var(--theme)] focus:ring-1 focus:ring-[var(--theme)]`}
                    />

                    {/* FREE AVATAR & PROFILE SHOP SECTION */}
                    <div className={`${isLightMode ? 'bg-white border-zinc-200' : 'bg-black/30 border-white/5'} p-3 rounded-xl border space-y-3`}>
                      <div className="flex items-center justify-between">
                        <span className={`text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 ${headerText}`}>
                          <Sparkles className="w-3 h-3 text-[var(--theme)]" /> Free Profile Shop
                        </span>
                        <div className="flex items-center gap-1.5">
                          {selectedFrame && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (typeof setSelectedFrame === 'function') {
                                  setSelectedFrame('');
                                  try { localStorage.removeItem('capy-selected-frame'); } catch (e) {}
                                  
                                  const currentName = displayName || localStorage.getItem('capy-username') || localStorage.getItem('capy-display-name');
                                  const currentId = localStorage.getItem('capy-uid') || '';
                                  const currentPfp = localStorage.getItem('capy-pfp') || localStorage.getItem('capy-avatar') || '';
                                  if (currentName) {
                                    const activeEffect = localStorage.getItem('capy-selected-effect') || null;
                                    try {
                                      await fetch('https://capybara-science-backend.ljkl.workers.dev/api/profile', {
                                        method: 'PUT',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({
                                          user_id: currentId,
                                          username: currentName,
                                          avatar_url: currentPfp || null,
                                          frame_url: null,
                                          effect_url: activeEffect
                                        })
                                      });
                                    } catch (err) {
                                      console.error('[SettingsModal] Unequip frame failed:', err);
                                    }
                                  }
                                  window.dispatchEvent(new Event('capy-pfp-updated'));
                                }
                              }}
                              className="text-[8px] font-black bg-red-500/20 text-red-400 hover:bg-red-500 hover:text-white px-2 py-0.5 rounded-full uppercase transition-colors"
                            >
                              Unequip Frame
                            </button>
                          )}
                          {selectedEffect && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (typeof setSelectedEffect === 'function') {
                                  setSelectedEffect('');
                                  try { localStorage.removeItem('capy-selected-effect'); } catch (e) {}
                                  
                                  const currentName = displayName || localStorage.getItem('capy-username') || localStorage.getItem('capy-display-name');
                                  const currentId = localStorage.getItem('capy-uid') || '';
                                  const currentPfp = localStorage.getItem('capy-pfp') || localStorage.getItem('capy-avatar') || '';
                                  if (currentName) {
                                    const activeFrame = localStorage.getItem('capy-selected-frame') || null;
                                    try {
                                      await fetch('https://capybara-science-backend.ljkl.workers.dev/api/profile', {
                                        method: 'PUT',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({
                                          user_id: currentId,
                                          username: currentName,
                                          avatar_url: currentPfp || null,
                                          frame_url: activeFrame,
                                          effect_url: null
                                        })
                                      });
                                    } catch (err) {
                                      console.error('[SettingsModal] Unequip effect failed:', err);
                                    }
                                  }
                                  window.dispatchEvent(new Event('capy-pfp-updated'));
                                }
                              }}
                              className="text-[8px] font-black bg-red-500/20 text-red-400 hover:bg-red-500 hover:text-white px-2 py-0.5 rounded-full uppercase transition-colors"
                            >
                              Unequip Effect
                            </button>
                          )}
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                        {shopItems.map(item => {
                          const isEquipped = (item.type === 'frame' && selectedFrame === item.url) || (item.type === 'effect' && selectedEffect === item.url);
                          return (
                            <div key={item.id} className={`${isLightMode ? 'bg-zinc-100 border-zinc-200' : 'bg-zinc-800/80 border-white/5'} p-2.5 rounded-xl border flex flex-col justify-between`}>
                              <div>
                                <span className={`text-[10px] font-bold block truncate ${isLightMode ? 'text-zinc-900' : 'text-zinc-100'}`}>{item.name}</span>
                                <span className="text-[8px] uppercase tracking-tighter text-zinc-400">{item.type}</span>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (item.type === 'frame' && typeof setSelectedFrame === 'function') {
                                    setSelectedFrame(item.url);
                                    try { localStorage.setItem('capy-selected-frame', item.url); } catch (e) {}
                                  }
                                  if (item.type === 'effect' && typeof setSelectedEffect === 'function') {
                                    setSelectedEffect(item.url);
                                    try { localStorage.setItem('capy-selected-effect', item.url); } catch (e) {}
                                  }
                                  
                                  const currentName = displayName || localStorage.getItem('capy-username') || localStorage.getItem('capy-display-name') || localStorage.getItem('username');
                                  const currentId = localStorage.getItem('capy-uid') || '';
                                  const currentPfp = localStorage.getItem('capy-pfp') || localStorage.getItem('capy-avatar') || '';

                                  if (currentName) {
                                    try {
                                      const res = await fetch('https://capybara-science-backend.ljkl.workers.dev/api/profile', {
                                        method: 'PUT',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({
                                          user_id: currentId,
                                          username: currentName,
                                          avatar_url: currentPfp || null,
                                          frame_url: item.type === 'frame' ? item.url : (localStorage.getItem('capy-selected-frame') || null),
                                          effect_url: item.type === 'effect' ? item.url : (localStorage.getItem('capy-selected-effect') || null)
                                        })
                                      });
                                      const data = await res.json();
                                      console.log('[SettingsModal] Profile sync to backend response:', data);
                                    } catch (err) {
                                      console.error('[SettingsModal] Profile sync failed:', err);
                                    }
                                  }

                                  window.dispatchEvent(new Event('capy-profile-updated'));
                                }}
                                className={`mt-2 w-full py-1.5 rounded-lg text-[9px] font-black uppercase transition-all ${
                                  isEquipped 
                                    ? 'bg-green-500 text-black shadow-sm' 
                                    : 'bg-[var(--theme)] text-black hover:opacity-80'
                                }`}
                              >
                                {isEquipped ? 'Equipped' : 'Equip'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className={`${isLightMode ? 'bg-zinc-100 border-zinc-200' : 'bg-black/20 border-white/5'} p-3 rounded-xl border space-y-3`}>
                      <div className="flex items-center justify-between">
                        <p className={`text-[8px] font-black uppercase leading-none ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>Your Friend Code</p>
                        <button 
                          type="button"
                          onClick={handleCopyCode}
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all outline-none focus:ring-2 focus:ring-[var(--theme)] ${copied ? 'bg-green-500 text-black' : isLightMode ? 'bg-white text-zinc-700 border border-zinc-200' : 'bg-white/5 text-zinc-300 hover:text-white'}`}
                        >
                          {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copied ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <div className={`${isLightMode ? 'bg-white border-zinc-200' : 'bg-white/5 border-white/5'} p-2 rounded-lg border max-h-20 overflow-y-auto`}>
                        <p className="text-[10px] font-mono font-black text-[var(--theme)] break-all leading-relaxed tracking-tight">
                          {friendCode || 'No code generated'}
                        </p>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* FRIENDS LIST */}
              {matchesSearch(['friends', 'list', 'social', 'add friend']) && (
                <section className={`space-y-4 ${sectionBg} p-4 rounded-2xl border transition-all`}>
                  <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    <Users className="w-3 h-3 text-[var(--theme)]" /> Friends List
                  </label>

                  <p className={`text-[9px] leading-relaxed ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                    How to add a friend: 1) Paste their CAPY1- code below, 2) Click Decode in the box below, 3) Click Add Friend.
                  </p>
                  
                  <div className="space-y-1">
                    <div className="flex gap-2">
                      <input 
                        id="friend-code-input"
                        type="text" 
                        placeholder="Paste friend code here..."
                        value={friendInput}
                        onChange={(e) => {
                          const next = e.target.value.slice(0, 100);
                          setFriendInput(next);
                          if (decodedFriend && decodedFriend.code.toLowerCase() !== next.trim().toLowerCase()) {
                            setDecodedFriend(null);
                          }
                          if (friendInputError) setFriendInputError('');
                        }}
                        className={`flex-1 ${inputBg} border rounded-xl p-2.5 text-xs outline-none transition-all focus:border-[var(--theme)] focus:ring-1 focus:ring-[var(--theme)]`}
                      />
                      <button 
                        type="button"
                        onClick={handleAddFriendClick}
                        className="px-3 py-2.5 bg-[var(--theme)] text-black rounded-xl hover:opacity-80 transition-opacity focus:ring-2 focus:ring-offset-1 focus:ring-[var(--theme)] outline-none flex items-center gap-1.5 text-[10px] font-black uppercase shrink-0"
                        title="Add friend"
                      >
                        <UserPlus className="w-4 h-4" />
                        Add
                      </button>
                    </div>
                    {friendInputError && (
                      <p className="text-[9px] text-red-500 font-bold px-1">{friendInputError}</p>
                    )}
                  </div>

                  {decodedFriend && (
                    <div className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${isLightMode ? 'bg-white border-zinc-200' : 'bg-white/5 border-white/10'}`}>
                      <div className="min-w-0">
                        <div className={`text-[10px] font-bold truncate ${isLightMode ? 'text-zinc-900' : 'text-zinc-100'}`}>
                          Ready to add: {decodedFriend.name}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddDecodedFriend(decodedFriend)}
                        className="px-3 py-1.5 rounded-lg bg-[var(--theme)] text-black text-[9px] font-black uppercase shrink-0 hover:opacity-90 transition-opacity"
                      >
                        Add Friend
                      </button>
                    </div>
                  )}

                  <div className="space-y-2 max-h-32 overflow-y-auto custom-scrollbar pr-1">
                    {Array.isArray(friends) && friends.length > 0 ? friends.map((friend, idx) => {
                      const friendKey = friend?.code || `${friend?.name || 'friend'}-${idx}`;
                      return (
                        <div key={friendKey} className={`flex items-center justify-between ${isLightMode ? 'bg-white border-zinc-200' : 'bg-white/5 border-white/5'} p-2 rounded-xl border`}>
                          <div className="min-w-0">
                            <span title={friend.name} className={`text-[10px] font-bold truncate max-w-[160px] block ${isLightMode ? 'text-zinc-900' : 'text-zinc-100'}`}>{friend.name}</span>
                          </div>
                          <div className="flex gap-1 items-center">
                            <button 
                              type="button"
                              onClick={() => typeof onViewFriend === 'function' && onViewFriend(friend)}
                              className={`p-1.5 rounded-lg transition-colors outline-none focus:ring-1 focus:ring-[var(--theme)] ${isLightMode ? 'bg-zinc-100 text-zinc-800 hover:bg-[var(--theme)] hover:text-black' : 'bg-white/5 text-zinc-200 hover:bg-[var(--theme)] hover:text-black'}`}
                            >
                              <Eye className="w-3 h-3" />
                            </button>
                            <button 
                              type="button"
                              onClick={() => typeof onRemoveFriend === 'function' && onRemoveFriend(friend.code)}
                              className={`px-2 py-1 rounded-lg text-[9px] font-black uppercase flex items-center gap-1 transition-colors outline-none focus:ring-1 focus:ring-red-400 ${isLightMode ? 'bg-red-50 text-red-600 hover:bg-red-500 hover:text-white border border-red-200' : 'bg-red-500/20 text-red-400 hover:bg-red-500 hover:text-white border border-red-500/30'}`}
                            >
                              <Trash2 className="w-3 h-3" /> Remove
                            </button>
                          </div>
                        </div>
                      );
                    }) : (
                      <p className={`text-[9px] text-center py-2 italic font-medium uppercase tracking-tighter ${isLightMode ? 'text-zinc-600' : 'text-zinc-300'}`}>No friends added yet</p>
                    )}
                  </div>

                  {/* CAPY1 Friend Code Generator & Decoder */}
                  <div className={`pt-3 border-t ${isLightMode ? 'border-zinc-200' : 'border-white/10'} space-y-2`}>
                    <div className={`text-[9px] font-black uppercase tracking-widest ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                      Decode a Friend’s CAPY1 Code
                    </div>
                    <FriendCodeBox
                      defaultHandle={localDisplayName || displayName || 'capybara_user'}
                      userId={(() => {
                        try { return localStorage.getItem('capy-uid') || ''; } catch { return ''; }
                      })()}
                      onDecodedFriend={(payload) => {
                        const payloadCode = String(payload?.code || '').trim().slice(0, 100);
                        const inputTrimmed = friendInput.trim().slice(0, 100);
                        const nextCode = payloadCode.startsWith('CAPY1-')
                          ? payloadCode
                          : inputTrimmed.startsWith('CAPY1-')
                            ? inputTrimmed
                            : '';
                        const nextName = String(payload?.handle || payload?.username || payload?.name || '').trim();

                        if (nextCode) {
                          setFriendInput(nextCode);
                        }
                        setDecodedFriend(
                          nextCode && nextName
                            ? { code: nextCode, name: nextName }
                            : null
                        );
                        setFriendInputError(
                          nextCode && nextName
                            ? ''
                            : 'Could not read a valid CAPY1- code and name. Check the code and click Decode.'
                        );
                        document.getElementById('friend-code-input')?.focus();
                      }}
                    />
                  </div>
                </section>
              )}

              {/* PERFORMANCE MODE & FPS/PING OVERLAY */}
              {matchesSearch(['performance', 'mode', 'cpu', 'ram', 'speed', 'fps', 'ping', 'latency', 'hud', 'overlay', 'counter']) && (
                <section className={`space-y-4 p-4 rounded-2xl border transition-all ${isLightMode ? 'bg-yellow-50 border-yellow-200' : 'bg-yellow-500/10 border-yellow-500/20'}`}>
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-yellow-800' : 'text-yellow-400'}`}>
                        <Cpu className="w-3 h-3" /> Performance Mode
                      </label>
                      <button 
                        type="button"
                        onClick={() => typeof setPerformanceMode === 'function' && setPerformanceMode(!performanceMode)}
                        className={`flex items-center gap-2 px-3 py-1 rounded-full text-[9px] font-black uppercase transition-all outline-none focus:ring-2 focus:ring-yellow-400 ${performanceMode ? 'bg-yellow-500 text-black shadow-md' : isLightMode ? 'bg-white text-zinc-700 border border-zinc-300' : 'bg-white/10 text-zinc-200 border border-white/20'}`}
                      >
                        <Zap className="w-3 h-3" />
                        {performanceMode ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    <p className={`text-[8px] uppercase font-bold leading-tight tracking-tighter ${isLightMode ? 'text-yellow-900' : 'text-yellow-300'}`}>
                      {performanceMode 
                        ? "Heavy background and visual effects disabled to maximize CPU/RAM speed."
                        : "Standard mode active. Background and visuals are enabled."}
                    </p>
                  </div>

                  <div className={`flex items-center justify-between pt-3 border-t ${isLightMode ? 'border-yellow-200' : 'border-yellow-500/20'}`}>
                    <div>
                      <span className={`text-[9px] font-bold flex items-center gap-1.5 ${isLightMode ? 'text-zinc-900' : 'text-zinc-100'}`}>
                        <Activity className="w-3 h-3 text-[var(--theme)]" /> FPS & Ping Counter
                      </span>
                      <span className={`text-[8px] uppercase font-medium block mt-0.5 ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                        {showPerfHud ? "FPS & ping counter in the top-right corner" : "Hidden (no FPS & ping counter)"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleTogglePerfHud}
                      className={`px-3 py-1.5 text-[9px] font-black uppercase rounded-xl transition-all cursor-pointer outline-none focus:ring-2 focus:ring-[var(--theme)] ${
                        showPerfHud
                          ? "bg-[var(--theme)] text-black hover:opacity-90 shadow-sm"
                          : isLightMode
                            ? "bg-white text-zinc-700 border border-zinc-300"
                            : "bg-white/10 text-zinc-300"
                      }`}
                    >
                      {showPerfHud ? "ON" : "OFF"}
                    </button>
                  </div>
                </section>
              )}

              {/* CUSTOM BACKGROUND UPLOADS */}
              {matchesSearch(['media', 'background', 'bg', 'upload', 'image', 'gif', 'video', 'opacity']) && (
                <section className={`space-y-4 ${sectionBg} p-4 rounded-2xl border transition-all`}>
                  <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    <ImageIcon className="w-3 h-3 text-[var(--theme)]" /> Custom Background
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className={`p-3 ${inputBg} border rounded-xl text-[9px] font-black uppercase text-center cursor-pointer hover:border-[var(--theme)] transition-colors`}>
                      <Upload className="w-3 h-3 mx-auto mb-1 text-[var(--theme)]" />
                      Upload BG IMG/GIF
                      <input 
                        type="file" 
                        accept="image/*,video/*" 
                        onChange={handleBackgroundChange} 
                        className="hidden" 
                      />
                    </label>
                    <button 
                      type="button"
                      onClick={() => {
                        setHasBackground(false);
                        if (typeof handleResetBackground === 'function') handleResetBackground();
                      }}
                      className={`p-3 border rounded-xl text-[9px] font-black uppercase flex flex-col items-center justify-center gap-1 transition-colors outline-none focus:ring-1 focus:ring-red-400 ${isLightMode ? 'bg-red-50 border-red-100 text-red-600 hover:bg-red-100' : 'bg-red-500/20 border-red-500/30 text-red-400 hover:bg-red-500/30'}`}
                    >
                      <RotateCcw className="w-3 h-3" /> Reset BG
                    </button>
                  </div>

                  {hasBackground && !performanceMode && (
                    <div className={`pt-2 border-t ${isLightMode ? 'border-zinc-200' : 'border-white/5'} space-y-3`}>
                      <div className="flex items-center justify-between">
                        <label className={`text-[9px] uppercase font-black flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
                          <ImageIcon className="w-3 h-3 text-[var(--theme)]" /> BG Opacity
                        </label>
                        <span className="text-[10px] font-mono text-[var(--theme)]">{bgOpacity}%</span>
                      </div>
                      <input 
                        type="range" 
                        min="0" max="100" 
                        value={bgOpacity} 
                        onChange={(e) => typeof setBgOpacity === 'function' && setBgOpacity(Number(e.target.value))}
                        className={`w-full h-1.5 ${isLightMode ? 'bg-zinc-200' : 'bg-white/20'} rounded-lg appearance-none cursor-pointer accent-[var(--theme)]`}
                      />
                    </div>
                  )}
                </section>
              )}

              {/* TAB DISGUISE */}
              {matchesSearch(['disguise', 'tab', 'cloak', 'google', 'classroom', 'drive']) && (
                <section className={`space-y-4 p-4 rounded-2xl border transition-all ${isLightMode ? 'bg-zinc-50 border-zinc-200' : 'bg-white/5 border-white/5'}`}>
                  <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    <Eye className="w-3 h-3 text-[var(--theme)]" /> Tab Disguise
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {['google', 'drive', 'classroom', 'powerschool'].map((cloak) => (
                      <button
                        key={cloak}
                        type="button"
                        onClick={() => typeof setActiveCloak === 'function' && setActiveCloak(cloak)}
                        className={`p-3 border rounded-xl text-[10px] font-black uppercase transition-all outline-none focus:ring-2 focus:ring-[var(--theme)] ${
                          activeCloak === cloak 
                          ? 'bg-[var(--theme)] text-black border-[var(--theme)] shadow-md' 
                          : isLightMode ? 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-400' : 'bg-white/5 border-white/10 text-zinc-300 hover:text-white hover:border-white/20'
                        }`}
                      >
                        {cloak}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* PANIC PROTOCOL */}
              {matchesSearch(['panic', 'key', 'shortcut', 'ghost']) && (
                <section className={`space-y-4 p-4 rounded-2xl border transition-all ${isLightMode ? 'bg-red-50 border-red-200' : 'bg-red-500/10 border-red-500/20'}`}>
                  <label className="text-[10px] uppercase font-black text-red-500 tracking-widest flex items-center gap-2">
                    <Ghost className="w-3 h-3" /> Panic Key
                  </label>
                  <div className="flex gap-2">
                    <input 
                      type="text" 
                      placeholder="Press key..."
                      value={panicKey} 
                      onKeyDown={handlePanicKeyDown}
                      className={`flex-1 border rounded-xl p-3 text-xs outline-none text-center font-mono font-bold ${isLightMode ? 'bg-white border-red-200 text-zinc-900' : 'bg-zinc-800 border-white/10 text-white'}`} 
                      readOnly 
                    />
                    {panicKey && (
                      <button type="button" onClick={() => typeof setPanicKey === 'function' && setPanicKey('')} className={`p-3 border rounded-xl transition-colors outline-none focus:ring-1 focus:ring-red-400 ${isLightMode ? 'bg-white border-red-200 hover:bg-red-100' : 'bg-red-500/20 border-red-500/30 hover:bg-red-500/30'}`}>
                        <Trash2 className="w-4 h-4 text-red-500" />
                      </button>
                    )}
                  </div>
                </section>
              )}

              {/* INTRO ANIMATION TOGGLE */}
              {matchesSearch(['intro', 'animation', 'skip', 'startup']) && (
                <section className={`space-y-4 p-4 rounded-2xl border transition-all ${isLightMode ? 'bg-zinc-50 border-zinc-200' : 'bg-white/5 border-white/5'}`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
                        <Play className="w-3.5 h-3.5 text-[var(--theme)]" /> Intro Animation
                      </label>
                      <p className={`text-[8px] uppercase font-bold tracking-tight mt-1 ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                        {skipIntroHidden 
                          ? "Intro is currently hidden (skipped on startup)." 
                          : "Intro is currently active (plays on startup)."}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleToggleSkipIntro}
                      className={`px-3 py-1.5 text-[9px] font-black uppercase rounded-xl transition-all cursor-pointer outline-none focus:ring-2 focus:ring-[var(--theme)] ${
                        skipIntroHidden
                          ? "bg-[var(--theme)] text-black hover:opacity-90 shadow-sm"
                          : isLightMode 
                            ? "bg-zinc-200 text-zinc-700" 
                            : "bg-white/10 text-zinc-300"
                      }`}
                    >
                      {skipIntroHidden ? "Hide Intro: ON" : "Hide Intro: OFF"}
                    </button>
                  </div>
                </section>
              )}

              {/* GAME & SOUNDBOARD DISCLAIMERS */}
              {matchesSearch(['disclaimer', 'gta', 'gta2', 'gta3', 'epstein', 'fnae', 'connie', 'sound', 'soundboard', 'language', 'warning', 'school', 'game']) && (
                <section className={`space-y-4 p-4 rounded-2xl border transition-all ${isLightMode ? 'bg-zinc-50 border-zinc-200' : 'bg-white/5 border-white/5'}`}>
                  <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    <AlertTriangle className="w-3.5 h-3.5 text-[var(--theme)]" /> Disclaimers
                  </label>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between pt-1">
                      <div>
                        <span className={`text-[9px] font-bold block ${isLightMode ? 'text-zinc-900' : 'text-zinc-200'}`}>GTA Disclaimer</span>
                        <span className={`text-[8px] uppercase font-medium ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                          {gtaDisclaimerHidden ? "Hidden (Don't Show Again Enabled)" : "Active (Shows Warning)"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleGtaDisclaimer}
                        className={`px-3 py-1.5 text-[9px] font-black uppercase rounded-xl transition-all cursor-pointer outline-none focus:ring-2 focus:ring-[var(--theme)] ${
                          gtaDisclaimerHidden
                            ? "bg-[var(--theme)] text-black hover:opacity-90 shadow-sm"
                            : isLightMode
                              ? "bg-zinc-200 text-zinc-700"
                              : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        {gtaDisclaimerHidden ? "Reset Warning" : "Hide Warning"}
                      </button>
                    </div>

                    <div className={`flex items-center justify-between pt-2 border-t ${isLightMode ? 'border-zinc-200' : 'border-white/5'}`}>
                      <div>
                        <span className={`text-[9px] font-bold block ${isLightMode ? 'text-zinc-900' : 'text-zinc-200'}`}>GTA 2 Disclaimer</span>
                        <span className={`text-[8px] uppercase font-medium ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                          {gta2DisclaimerHidden ? "Hidden (Don't Show Again Enabled)" : "Active (Shows Warning)"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleGta2Disclaimer}
                        className={`px-3 py-1.5 text-[9px] font-black uppercase rounded-xl transition-all cursor-pointer outline-none focus:ring-2 focus:ring-[var(--theme)] ${
                          gta2DisclaimerHidden
                            ? "bg-[var(--theme)] text-black hover:opacity-90 shadow-sm"
                            : isLightMode
                              ? "bg-zinc-200 text-zinc-700"
                              : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        {gta2DisclaimerHidden ? "Reset Warning" : "Hide Warning"}
                      </button>
                    </div>
                    
                    <div className={`flex items-center justify-between pt-2 border-t ${isLightMode ? 'border-zinc-200' : 'border-white/5'}`}>
                      <div>
                        <span className={`text-[9px] font-bold block ${isLightMode ? 'text-zinc-900' : 'text-zinc-200'}`}>GTA III Disclaimer</span>
                        <span className={`text-[8px] uppercase font-medium ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                          {gta3DisclaimerHidden ? "Hidden (Don't Show Again Enabled)" : "Active (Shows Warning)"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleGta3Disclaimer}
                        className={`px-3 py-1.5 text-[9px] font-black uppercase rounded-xl transition-all cursor-pointer outline-none focus:ring-2 focus:ring-[var(--theme)] ${
                          gta3DisclaimerHidden
                            ? "bg-[var(--theme)] text-black hover:opacity-90 shadow-sm"
                            : isLightMode
                              ? "bg-zinc-200 text-zinc-700"
                              : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        {gta3DisclaimerHidden ? "Reset Warning" : "Hide Warning"}
                      </button>
                    </div>

                    <div className={`flex items-center justify-between pt-2 border-t ${isLightMode ? 'border-zinc-200' : 'border-white/5'}`}>
                      <div>
                        <span className={`text-[9px] font-bold block ${isLightMode ? 'text-zinc-900' : 'text-zinc-200'}`}>Five Nights at Epstein's Disclaimer</span>
                        <span className={`text-[8px] uppercase font-medium ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                          {fnaeDisclaimerHidden ? "Hidden (Accepted)" : "Active"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleFnaeDisclaimer}
                        className={`px-3 py-1.5 text-[9px] font-black uppercase rounded-xl transition-all cursor-pointer outline-none focus:ring-2 focus:ring-[var(--theme)] ${
                          fnaeDisclaimerHidden
                            ? "bg-[var(--theme)] text-black hover:opacity-90 shadow-sm"
                            : isLightMode
                              ? "bg-zinc-200 text-zinc-700"
                              : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        {fnaeDisclaimerHidden ? "Reset Warning" : "Active"}
                      </button>
                    </div>

                    <div className={`flex items-center justify-between pt-2 border-t ${isLightMode ? 'border-zinc-200' : 'border-white/5'}`}>
                      <div>
                        <span className={`text-[9px] font-bold block ${isLightMode ? 'text-zinc-900' : 'text-zinc-200'}`}>"Connie You Evil Bitch" Sound Disclaimer</span>
                        <span className={`text-[8px] uppercase font-medium ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                          {connieDisclaimerHidden ? "Hidden (Skipped on Play)" : "Active (Shows Before Play)"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleConnieDisclaimer}
                        className={`px-3 py-1.5 text-[9px] font-black uppercase rounded-xl transition-all cursor-pointer outline-none focus:ring-2 focus:ring-[var(--theme)] ${
                          !connieDisclaimerHidden
                            ? "bg-[var(--theme)] text-black hover:opacity-90 shadow-sm"
                            : isLightMode
                              ? "bg-zinc-200 text-zinc-700"
                              : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        {connieDisclaimerHidden ? "Turn Back On" : "Active"}
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {/* ABOUT & ACCESSIBILITY */}
              {matchesSearch(['about', 'accessibility', 'contrast']) && (
                <section className={`space-y-2 p-4 rounded-2xl border transition-all ${isLightMode ? 'bg-zinc-50 border-zinc-200' : 'bg-white/5 border-white/5'}`}>
                  <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    <ShieldAlert className="w-3 h-3 text-[var(--theme)]" /> Note about Themes
                  </label>
                  <p className={`text-[9px] leading-relaxed ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                    This website is very customizable. If you encounter any issues with custom themes or anything else, feel free to adjust your theme.
                  </p>
                </section>
              )}

              {/* FONTS */}
              {matchesSearch(['font', 'fonts', 'typography', 'text', 'baloo', 'fredoka', 'inter', 'jetbrains', 'google']) && (
                <section className={`space-y-3 p-4 rounded-2xl border transition-all ${isLightMode ? 'bg-zinc-50 border-zinc-200' : 'bg-white/5 border-white/5'}`}>
                  <label
                    htmlFor="capy-font-select"
                    className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}
                  >
                    <Type className="w-3 h-3 text-[var(--theme)]" /> Site Font
                  </label>
                  <select
                    id="capy-font-select"
                    value={selectedFont}
                    onChange={(e) => typeof setSelectedFont === 'function' && setSelectedFont(e.target.value)}
                    className={`w-full ${inputBg} border rounded-xl p-2.5 text-xs outline-none font-bold cursor-pointer transition-all focus:border-[var(--theme)] focus:ring-1 focus:ring-[var(--theme)]`}
                  >
                    <optgroup label="Capybara Sciences Fonts">
                      {LOCAL_FONTS.map((font) => (
                        <option key={font.id} value={font.id}>
                          {font.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Google Fonts">
                      {GOOGLE_FONTS.map((font) => (
                        <option key={font.id} value={font.id}>
                          {font.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </section>
              )}

              {/* THEMES */}
              {matchesSearch(['themes', 'color', 'palette', 'light mode', 'dark mode', 'background', 'reset', 'christmas', 'red', 'green', 'holiday', 'snow', 'snowfall', 'flakes']) && (
                <section className="space-y-3">
                  <label className={`text-[10px] uppercase font-black tracking-widest flex items-center gap-2 ${isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    <Palette className="w-3 h-3" /> Themes
                  </label>
                  
                  <button 
                    type="button"
                    onClick={() => typeof setIsLightMode === 'function' && setIsLightMode(!isLightMode)}
                    className={`w-full p-3 mb-2 border rounded-xl text-[10px] font-black uppercase flex items-center justify-center gap-2 transition-all outline-none focus:ring-2 focus:ring-[var(--theme)] ${isLightMode ? 'bg-white border-zinc-200 text-zinc-900 hover:bg-zinc-50' : 'bg-white/5 border-white/10 text-white hover:bg-white/10'}`}
                  >
                    {isLightMode ? <Sun className="w-3.5 h-3.5 text-yellow-500" /> : <Moon className="w-3.5 h-3.5 text-blue-400" />} 
                    {isLightMode ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
                  </button>

                  {/* CHRISTMAS THEME TOGGLE (RED & GREEN) */}
                  <div className={`p-3 border rounded-xl flex items-center justify-between transition-all ${
                    activeChristmasTheme
                      ? isLightMode
                        ? 'bg-red-50 border-green-600/40 text-zinc-900'
                        : 'bg-red-950/30 border-green-500/40 text-white'
                      : isLightMode
                        ? 'bg-white border-zinc-200 text-zinc-900'
                        : 'bg-white/5 border-white/10 text-white'
                  }`}>
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-1" aria-hidden="true">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
                        <span className="w-2.5 h-2.5 rounded-full bg-green-600" />
                      </span>
                      <div>
                        <span className="text-[10px] font-black uppercase block">Christmas Theme</span>
                        <span className={`text-[8px] uppercase font-medium block ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                          {activeChristmasTheme ? 'Active (Red & Green)' : 'Off (Default Accent)'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={activeChristmasTheme}
                      onClick={handleToggleChristmas}
                      className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all cursor-pointer outline-none focus:ring-2 focus:ring-green-500 ${
                        activeChristmasTheme
                          ? 'bg-red-600 text-white border border-green-500 shadow-sm hover:bg-red-500'
                          : isLightMode
                            ? 'bg-zinc-200 text-zinc-800 hover:bg-zinc-300'
                            : 'bg-white/10 text-zinc-300 hover:bg-white/20'
                      }`}
                    >
                      {activeChristmasTheme ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* FALLING SNOW TOGGLE */}
                  <div className={`p-3 border rounded-xl flex items-center justify-between transition-all ${
                    isLightMode
                      ? 'bg-white border-zinc-200 text-zinc-900'
                      : 'bg-white/5 border-white/10 text-white'
                  }`}>
                    <div className="flex items-center gap-2.5">
                      <Sparkles className="w-3.5 h-3.5 text-[var(--theme)] flex-shrink-0" />
                      <div>
                        <span className="text-[10px] font-black uppercase block">Falling Snow</span>
                        <span className={`text-[8px] uppercase font-medium block ${isLightMode ? 'text-zinc-600' : 'text-zinc-400'}`}>
                          {activeChristmasSnow
                            ? activeChristmasTheme
                              ? 'Enabled (Showing with Christmas Theme)'
                              : 'Enabled (Turns on with Christmas Theme)'
                            : 'Disabled (Snow hidden during Christmas Theme)'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={activeChristmasSnow}
                      onClick={handleToggleSnow}
                      className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all cursor-pointer outline-none focus:ring-2 focus:ring-[var(--theme)] ${
                        activeChristmasSnow
                          ? 'bg-[var(--theme)] text-black shadow-sm hover:opacity-90'
                          : isLightMode
                            ? 'bg-zinc-200 text-zinc-800 hover:bg-zinc-300'
                            : 'bg-white/10 text-zinc-300 hover:bg-white/20'
                      }`}
                    >
                      {activeChristmasSnow ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {Object.entries(themes || {}).map(([id, t]) => (
                      <button 
                        key={id} 
                        type="button"
                        onClick={() => {
                          const nextColor = normalizeHexColor(t?.color, DEFAULT_ACCENT_COLOR);
                          pendingAccentRef.current = nextColor;
                          setAccentPickerValue(nextColor);
                          if (accentSwatchRef.current) {
                            accentSwatchRef.current.style.backgroundColor = nextColor;
                          }
                          if (typeof applyTheme === 'function') applyTheme(t);
                          setCustomThemeColor(null);
                          try { localStorage.removeItem(ACCENT_COLOR_STORAGE_KEY); } catch (e) {}
                        }} 
                        className={`p-3 border rounded-xl text-[10px] font-bold flex items-center gap-2 transition-all outline-none focus:ring-1 focus:ring-[var(--theme)] ${isLightMode ? 'bg-white border-zinc-200 text-zinc-900 hover:border-[var(--theme)]' : 'bg-white/5 border-white/10 text-zinc-100 hover:border-[var(--theme)]'}`}
                      >
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: t?.color || DEFAULT_ACCENT_COLOR }} /> {t?.name || 'Theme'}
                      </button>
                    ))}
                  </div>
                  
                  {/* Custom Color Picker (rAF-batched live preview + commit on blur/release) */}
                  <div 
                    className={`p-3 border rounded-xl flex items-center justify-between ${isLightMode ? 'bg-white border-zinc-200' : 'bg-white/5 border-white/10'}`}
                    onBlur={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) {
                        commitAccentColor(pendingAccentRef.current, pendingAccentRef.current.toLowerCase() !== DEFAULT_ACCENT_COLOR.toLowerCase());
                        setPreviousColor(null);
                      }
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <div className="relative w-6 h-6 rounded-lg overflow-hidden border border-white/20 cursor-pointer flex items-center justify-center flex-shrink-0">
                        <input 
                          type="color" 
                          value={accentPickerValue}
                          onMouseDown={() => {
                            if (!previousColor) {
                              setPreviousColor(pendingAccentRef.current);
                            }
                          }}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAccentPickerValue(val);
                            scheduleAccentDomWrite(val);
                          }}
                          onBlur={(e) => {
                            commitAccentColor(e.target.value, true);
                          }}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10"
                        />
                        <div
                          ref={accentSwatchRef}
                          className="w-full h-full"
                          style={{ backgroundColor: accentPickerValue }}
                        />
                      </div>
                      <span className={`text-[10px] font-bold uppercase ${isLightMode ? 'text-zinc-900' : 'text-zinc-100'}`}>Custom Color Picker</span>
                    </div>
                    <div className="flex items-center gap-2 relative z-20">
                      {previousColor && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            if (accentRafRef.current) {
                              cancelAnimationFrame(accentRafRef.current);
                              accentRafRef.current = null;
                            }
                            commitAccentColor(previousColor, previousColor.toLowerCase() !== DEFAULT_ACCENT_COLOR.toLowerCase());
                            setPreviousColor(null);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase transition-colors cursor-pointer outline-none focus:ring-1 focus:ring-zinc-400 ${
                            isLightMode 
                              ? 'bg-zinc-200 text-zinc-800 hover:bg-zinc-300' 
                              : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                          }`}
                        >
                          Cancel
                        </button>
                      )}
                      {(customThemeColor || accentPickerValue.toLowerCase() !== DEFAULT_ACCENT_COLOR.toLowerCase()) && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            if (accentRafRef.current) {
                              cancelAnimationFrame(accentRafRef.current);
                              accentRafRef.current = null;
                            }
                            commitAccentColor(DEFAULT_ACCENT_COLOR, false);
                            setPreviousColor(null);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase transition-colors cursor-pointer outline-none focus:ring-1 focus:ring-red-400 ${
                            isLightMode 
                              ? 'bg-red-50 text-red-600 hover:bg-red-100 border border-red-200' 
                              : 'bg-red-500/20 text-red-400 hover:bg-red-500/30 border border-red-500/30'
                          }`}
                        >
                          Reset
                        </button>
                      )}
                      <span className="text-[10px] font-mono text-[var(--theme)]">Live Pick</span>
                    </div>
                  </div>

                  {/* Background Color Picker (rAF-batched live preview + commit on blur/release) */}
                  <div 
                    className={`p-3 border rounded-xl flex items-center justify-between ${isLightMode ? 'bg-white border-zinc-200' : 'bg-white/5 border-white/10'}`}
                    onBlur={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) {
                        commitSiteBackgroundColor(pendingBgRef.current, true);
                        setPreviousBgColor(null);
                      }
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <div className="relative w-6 h-6 rounded-lg overflow-hidden border border-white/20 cursor-pointer flex items-center justify-center flex-shrink-0">
                        <input 
                          type="color" 
                          value={bgColorValue}
                          onMouseDown={() => {
                            if (!previousBgColor) {
                              setPreviousBgColor(pendingBgRef.current);
                            }
                          }}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBgColorValue(val);
                            scheduleBgDomWrite(val);
                          }}
                          onBlur={(e) => {
                            commitSiteBackgroundColor(e.target.value, true);
                          }}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10"
                        />
                        <div
                          ref={bgSwatchRef}
                          className="w-full h-full"
                          style={{ backgroundColor: bgColorValue }}
                        />
                      </div>
                      <span className={`text-[10px] font-bold uppercase ${isLightMode ? 'text-zinc-900' : 'text-zinc-100'}`}>Background Color Picker</span>
                    </div>
                    <div className="flex items-center gap-2 relative z-20">
                      {previousBgColor && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            if (bgRafRef.current) {
                              cancelAnimationFrame(bgRafRef.current);
                              bgRafRef.current = null;
                            }
                            commitSiteBackgroundColor(previousBgColor, true);
                            setPreviousBgColor(null);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase transition-colors cursor-pointer outline-none focus:ring-1 focus:ring-zinc-400 ${
                            isLightMode 
                              ? 'bg-zinc-200 text-zinc-800 hover:bg-zinc-300' 
                              : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                          }`}
                        >
                          Cancel
                        </button>
                      )}
                      {(isCustomBgColor || bgColorValue.toLowerCase() !== DEFAULT_BG_COLOR.toLowerCase()) && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            if (bgRafRef.current) {
                              cancelAnimationFrame(bgRafRef.current);
                              bgRafRef.current = null;
                            }
                            commitSiteBackgroundColor(DEFAULT_BG_COLOR, true);
                            setPreviousBgColor(null);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase transition-colors cursor-pointer outline-none focus:ring-1 focus:ring-red-400 ${
                            isLightMode 
                              ? 'bg-red-50 text-red-600 hover:bg-red-100 border border-red-200' 
                              : 'bg-red-500/20 text-red-400 hover:bg-red-500/30 border border-red-500/30'
                          }`}
                        >
                          Reset
                        </button>
                      )}
                      <span className="text-[10px] font-mono text-[var(--theme)]">Live Pick</span>
                    </div>
                  </div>
                </section>
              )}

              {/* DANGER ZONE */}
              {matchesSearch(['danger', 'reset', 'clear', 'factory', 'settings']) && (
                <section className={`space-y-3 p-4 rounded-2xl border transition-all ${isLightMode ? 'bg-red-50/50 border-red-200' : 'bg-red-500/5 border-red-500/20'}`}>
                  <label className="text-[10px] uppercase font-black text-red-500 tracking-widest flex items-center gap-2">
                    <ShieldAlert className="w-3 h-3" /> Danger Zone
                  </label>
                  <p className={`text-[9px] uppercase font-bold tracking-tighter leading-tight ${isLightMode ? 'text-red-900' : 'text-red-300'}`}>
                    Irreversible actions that clear local settings, cache, or reset app defaults.
                  </p>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <button 
                      type="button"
                      onClick={handleClearSettings} 
                      className={`p-3 rounded-xl border text-[9px] font-black uppercase flex items-center justify-center gap-2 transition-all outline-none focus:ring-2 focus:ring-orange-400 ${
                        confirmClearSettings 
                          ? 'bg-orange-500 text-black border-orange-400 animate-pulse' 
                          : isLightMode 
                            ? 'border-orange-300 bg-white text-orange-700 hover:bg-orange-50' 
                            : 'border-orange-500/30 bg-orange-500/10 text-orange-400 hover:bg-orange-500/20'
                      }`}
                    >
                      <RotateCcw className={`w-3.5 h-3.5 ${confirmClearSettings ? 'animate-spin' : ''}`} /> 
                      {confirmClearSettings ? 'ARE YOU SURE?' : 'Clear Settings'}
                    </button>

                    <button 
                      type="button"
                      onClick={handleReset} 
                      className={`p-3 rounded-xl border text-[9px] font-black uppercase flex items-center justify-center gap-2 transition-all outline-none focus:ring-2 focus:ring-red-400 ${
                        confirmReset 
                          ? 'bg-red-500 text-black border-red-400 animate-pulse' 
                          : isLightMode 
                            ? 'border-red-300 bg-white text-red-600 hover:bg-red-500 hover:text-white' 
                            : 'border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 hover:text-white'
                      }`}
                    >
                      <RotateCcw className={`w-4 h-4 ${confirmReset ? 'animate-spin' : ''}`} />
                      {confirmReset ? 'ARE YOU SURE?' : 'Factory Reset'}
                    </button>
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      </div>

      {cropperOpen && imageToCrop && (
        <AvatarCropperModal
          show={cropperOpen}
          imageSrc={imageToCrop}
          onClose={() => {
            setCropperOpen(false);
            setImageToCrop(null);
          }}
          onSave={handleCropSave}
          isLightMode={isLightMode}
        />
      )}
    </>
  );
}

export function SettingsModal(props) {
  return (
    <SettingsErrorBoundary show={props.show} onClose={props.onClose}>
      <SettingsModalContent {...props} />
    </SettingsErrorBoundary>
  );
}
