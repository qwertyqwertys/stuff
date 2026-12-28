import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  X, Play, Pause, SkipBack, SkipForward, Shuffle, Repeat,
  Volume2, VolumeX, Search, Disc3, ListMusic, Heart, Plus, Music, Upload, Pencil, Trash2, MessageSquarePlus, ExternalLink
} from 'lucide-react';

const D1_API_BASE = 'https://mathisreallythebestiwillusematheverydayfortherestofmylife.pages.dev';
const ADMIN_TOKEN_STORAGE_KEY = 'capy-spotify-admin-token';
const OWNER_ID_STORAGE_KEY = 'capy-spotify-owner-id';
const LEGACY_CUSTOM_TRACKS_KEY = 'capy-spotify-custom-tracks';
const LEGACY_CUSTOM_ALBUMS_KEY = 'capy-spotify-custom-albums';
const LIKED_TRACKS_STORAGE_KEY = 'capy-spotify-liked-tracks';
const SINGLE_ALBUM_ID = 'single-not-in-album';
const CREATE_ALBUM_ID = '__create-new-album__';
const ACCENT_HEX = '#38BDF8';
const GOOGLE_FORM_EMBED_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSdEShHU4pr9ZaXwzKVmS2FRkLoQM0IdOdxtuNTN1rsddeVXug/viewform';
// Allow up to 15 MB for D1 request payloads
const MAX_D1_REQUEST_MB = 15;
const MAX_D1_DATA_URL_CHARS = MAX_D1_REQUEST_MB * 1024 * 1024; // 15 MB

const IDB_NAME = 'capy-spotify-db';
const IDB_VERSION = 1;
const STORE_ALBUMS = 'customAlbums';
const STORE_TRACKS = 'customTracks';
const STORE_BLOBS = 'mediaBlobs';

function getOrCreateOwnerId() {
  try {
    let existing = (localStorage.getItem(OWNER_ID_STORAGE_KEY) || '').trim();
    if (!existing) {
      existing = `user-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(OWNER_ID_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return 'local-browser-user';
  }
}

function readOwnerId(item) {
  return (item?.ownerId || item?.owner_id || '').trim();
}

function parseUploadTimestamp(track) {
  const raw = track?.uploadedAt ?? track?.uploaded_at ?? track?.createdAt ?? track?.created_at;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum)) return asNum;
    const parsedDate = Date.parse(raw);
    if (Number.isFinite(parsedDate)) return parsedDate;
  }
  const idMatch = String(track?.id || '').match(/(\d{10,})/);
  return idMatch ? Number(idMatch[1]) : 0;
}

function inspectSpotifyUrl(rawUrl) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return { isSpotify: false, kind: '', id: '' };

  const uriMatch = trimmed.match(/^spotify:(track|album|playlist|episode):([A-Za-z0-9]+)$/i);
  if (uriMatch) {
    return { isSpotify: true, kind: uriMatch[1].toLowerCase(), id: uriMatch[2] };
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === 'open.spotify.com' || host.endsWith('.spotify.com')) {
      const parts = parsed.pathname.split('/').filter(Boolean);
      const filtered = parts[0] && /^intl-[a-z]{2}$/i.test(parts[0]) ? parts.slice(1) : parts;
      if (filtered.length >= 2 && ['track', 'album', 'playlist', 'episode'].includes(filtered[0].toLowerCase())) {
        return { isSpotify: true, kind: filtered[0].toLowerCase(), id: filtered[1] };
      }
      return { isSpotify: true, kind: 'link', id: '' };
    }
  } catch {
    // Not a valid URL
  }

  return { isSpotify: false, kind: '', id: '' };
}

function openMusicDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }

    const request = indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_ALBUMS)) {
        db.createObjectStore(STORE_ALBUMS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TRACKS)) {
        db.createObjectStore(STORE_TRACKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbGetAll(storeName) {
  const db = await openMusicDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName, value) {
  const db = await openMusicDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(value);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(storeName, key) {
  const db = await openMusicDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(',');
  if (parts.length < 2) return null;
  const mimeMatch = parts[0].match(/data:([^;]+);base64/i);
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binary = atob(parts[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    if (!blob || typeof FileReader === 'undefined') {
      reject(new Error('FileReader is not available.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Failed to read file as data URL.'));
    reader.readAsDataURL(blob);
  });
}

function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const DEFAULT_ALBUMS = [
  {
    id: 'back-in-black',
    title: 'Back in Black',
    artist: 'AC/DC',
    year: '1980',
    coverUrl: 'https://external-content.duckduckgo.com/iu/?u=https%3A%2F%2Fupload.wikimedia.org%2Fwikipedia%2Fcommons%2F9%2F92%2FACDC_Back_in_Black.png&f=1&nofb=1&ipt=a3387b1026ff2015988b5c98ec700909bf911f87e7cec217735f66e20800dfd1&ipo=images',
  },
  {
    id: 'dookie',
    title: 'Dookie',
    artist: 'Green Day',
    year: '1994',
    coverUrl: 'https://external-content.duckduckgo.com/iu/?u=https%3A%2F%2Fimages.shoutwiki.com%2Fgreenday%2Fthumb%2F2%2F2e%2FDookie.jpg%2F1200px-Dookie.jpg&f=1&nofb=1&ipt=1cbb997a15c1eaf6404a1d34c09900ccfa656bebc971ab1dac8cd073bd6cef65&ipo=images',
  }
];

const DEFAULT_TRACKS = [
  {
    id: 'track-1',
    title: 'Hells Bells',
    artist: 'AC/DC',
    albumId: 'back-in-black',
    albumTitle: 'Back in Black',
    duration: '5:12',
    coverUrl: '',
    url: '/music/hells-bells.mp3'
  },
  {
    id: 'track-2',
    title: 'Shoot to Thrill',
    artist: 'AC/DC',
    albumId: 'back-in-black',
    albumTitle: 'Back in Black',
    duration: '5:18',
    coverUrl: '',
    url: '/music/shoot-to-thrill.mp3'
  },
  {
    id: 'track-3',
    title: 'What Do You Do for Money Honey',
    artist: 'AC/DC',
    albumId: 'back-in-black',
    albumTitle: 'Back in Black',
    duration: '3:35',
    coverUrl: '',
    url: '/music/what-do-you-do-for-money-honey.mp3'
  },
  {
    id: 'track-4',
    title: 'Givin the Dog a Bone',
    artist: 'AC/DC',
    albumId: 'back-in-black',
    albumTitle: 'Back in Black',
    duration: '3:32',
    coverUrl: '',
    url: '/music/givin-the-dog-a-bone.mp3'
  },
  {
    id: 'track-5',
    title: 'Let Me Put My Love Into You',
    artist: 'AC/DC',
    albumId: 'back-in-black',
    albumTitle: 'Back in Black',
    duration: '4:16',
    coverUrl: '',
    url: '/music/let-me-put-my-love-into-you.mp3'
  },
  {
    id: 'track-6',
    title: 'Back in Black',
    artist: 'AC/DC',
    albumId: 'back-in-black',
    albumTitle: 'Back in Black',
    duration: '4:15',
    coverUrl: '',
    url: '/music/back-in-black.mp3'
  },
  {
    id: 'track-7',
    title: 'You Shook Me All Night Long',
    artist: 'AC/DC',
    albumId: 'back-in-black',
    albumTitle: 'Back in Black',
    duration: '3:30',
    coverUrl: '',
    url: '/music/you-shook-me-all-night-long.mp4'
  },
  {
    id: 'track-8',
    title: 'Have a Drink on Me',
    artist: 'AC/DC',
    albumId: 'back-in-black',
    albumTitle: 'Back in Black',
    duration: '3:59',
    coverUrl: '',
    url: '/music/have-a-drink-on-me.mp3'
  },
  {
    id: 'track-9',
    title: 'Shake a Leg',
    artist: 'AC/DC',
    albumId: 'back-in-black',
    albumTitle: 'Back in Black',
    duration: '4:06',
    coverUrl: '',
    url: '/music/shake-a-leg.mp3'
  },
  {
    id: 'track-10',
    title: "Rock and Roll Ain't Noise Pollution",
    artist: 'AC/DC',
    albumId: 'back-in-black',
    albumTitle: 'Back in Black',
    duration: '4:15',
    coverUrl: '',
    url: '/music/rock-and-roll-aint-noise-pollution.mp3'
  },
  {
    id: 'track-12',
    title: 'Loser',
    artist: 'Beck',
    albumId: 'loser',
    albumTitle: 'Song',
    duration: '3:55',
    coverUrl: 'https://external-content.duckduckgo.com/iu/?u=https%3A%2F%2Fupload.wikimedia.org%2Fwikipedia%2Fen%2Fe%2Feb%2FBeck_Loser.jpg&f=1&nofb=1&ipt=8cb0186e2f2e5bde88e6f2c16ba527076b914339fca347d71d23a30e2150d147&ipo=images',
    url: '/music/loser.mp3'
  },
  {
    id: 'track-13',
    title: 'Burnout',
    artist: 'Greem Day',
    albumId: 'dookie',
    albumTitle: 'Dookie',
    duration: '2:07',
    coverUrl: '',
    url: '/music/burnout.mp3'
  },
  {
    id: 'track-14',
    title: 'Having a Blast',
    artist: 'Greem Day',
    albumId: 'dookie',
    albumTitle: 'Dookie',
    duration: '2:44',
    coverUrl: '',
    url: '/music/having-a-blast.mp3'
  },
  {
    id: 'track-15',
    title: 'Chump',
    artist: 'Greem Day',
    albumId: 'dookie',
    albumTitle: 'Dookie',
    duration: '2:54',
    coverUrl: '',
    url: '/music/chump.mp3'
  },
];

function formatSeconds(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const totalSec = Math.round(sec);
  const mins = Math.floor(totalSec / 60);
  const rem = totalSec % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

async function decodeBlobDurationSeconds(blob) {
  const AudioCtx =
    typeof AudioContext !== 'undefined'
      ? AudioContext
      : (typeof webkitAudioContext !== 'undefined' ? webkitAudioContext : null);
  if (!blob || !AudioCtx) return null;

  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await new Promise((resolve, reject) => {
      const maybePromise = ctx.decodeAudioData(arrayBuffer, resolve, reject);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve).catch(reject);
      }
    });
    return Number.isFinite(audioBuffer?.duration) && audioBuffer.duration > 0
      ? audioBuffer.duration
      : null;
  } catch {
    return null;
  } finally {
    try {
      await ctx.close();
    } catch {}
  }
}

function readAudioDurationLabel(source, fallbackLabel = '0:00', timeoutMs = 6000) {
  return new Promise((resolve) => {
    if (typeof Audio === 'undefined' || !source) {
      if (source instanceof Blob) {
        decodeBlobDurationSeconds(source)
          .then((decodedSec) => resolve(decodedSec !== null ? formatSeconds(decodedSec) : fallbackLabel))
          .catch(() => resolve(fallbackLabel));
        return;
      }
      resolve(fallbackLabel);
      return;
    }

    let settled = false;
    let objectUrl = '';
    const audio = new Audio();
    audio.preload = 'metadata';

    const cleanup = () => {
      clearTimeout(timer);
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('durationchange', onLoaded);
      audio.removeEventListener('canplaythrough', onLoaded);
      audio.removeEventListener('error', onError);
      try {
        audio.src = '';
      } catch {}
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {}
      }
    };

    const finish = (value) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const fallbackToDecode = async () => {
      if (source instanceof Blob) {
        const decodedSec = await decodeBlobDurationSeconds(source);
        if (decodedSec !== null) {
          finish(formatSeconds(decodedSec));
          return;
        }
      }
      finish(fallbackLabel);
    };

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        finish(formatSeconds(audio.duration));
      }
    };

    const onError = () => {
      fallbackToDecode();
    };

    const timer = setTimeout(() => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        finish(formatSeconds(audio.duration));
      } else {
        fallbackToDecode();
      }
    }, timeoutMs);

    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('durationchange', onLoaded);
    audio.addEventListener('canplaythrough', onLoaded);
    audio.addEventListener('error', onError);

    if (source instanceof Blob) {
      objectUrl = URL.createObjectURL(source);
      audio.src = objectUrl;
    } else {
      audio.src = String(source);
    }
  });
}

function escapeHtmlAttr(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function toCleanGoogleFormUrl(rawUrl) {
  const trimmed = String(rawUrl || GOOGLE_FORM_EMBED_URL || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    parsed.searchParams.delete('embedded');
    return parsed.toString();
  } catch {
    return trimmed.replace(/([?&])embedded=true(&|$)/i, (_, sep, tail) =>
      tail ? sep : ''
    );
  }
}

function openAboutBlankCloakTab(url) {
  const targetUrl = toCleanGoogleFormUrl(url);
  if (!targetUrl) return false;

  const cloakWindow = window.open('about:blank', '_blank');
  if (!cloakWindow) return false;

  try {
    cloakWindow.opener = null;
    cloakWindow.document.open();
    cloakWindow.document.write(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>DO NOT REFRESH</title>
    <style>
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        background: #0b0b0b;
        color: #e4e4e7;
        font-family: system-ui, -apple-system, sans-serif;
        overflow: hidden;
      }
      iframe {
        width: 100%;
        height: 100%;
        border: 0;
        display: block;
        background: #0b0b0b;
      }
      .fallback {
        position: fixed;
        right: 12px;
        bottom: 12px;
        z-index: 10;
        font-size: 12px;
        opacity: 0.8;
      }
      .fallback a {
        color: #38bdf8;
        background: rgba(18, 18, 18, 0.92);
        border: 1px solid rgba(255, 255, 255, 0.16);
        padding: 6px 10px;
        border-radius: 999px;
        text-decoration: none;
      }
    </style>
  </head>
  <body>
    <iframe
      src="${escapeHtmlAttr(targetUrl)}"
      title="DO NOT REFRESH"
      allow="clipboard-write; forms"
    ></iframe>
    <div class="fallback">
      <a href="${escapeHtmlAttr(targetUrl)}" target="_top" rel="noopener noreferrer">
        Sign-in blank? Open full tab
      </a>
    </div>
  </body>
</html>`);
    cloakWindow.document.close();
    cloakWindow.document.title = 'DO NOT REFRESH';
  } catch {
    cloakWindow.location.href = targetUrl;
  }

  return true;
}

const ArtworkBox = React.memo(function ArtworkBox({
  imageUrl,
  alt = 'Artwork',
  badgeText = '',
  className = 'w-10 h-10 rounded-lg',
  isBroken = false,
  onMarkBroken,
  fallbackKey
}) {
  const hasImage = Boolean(imageUrl && imageUrl.trim()) && !isBroken;

  return (
    <div className={`relative overflow-hidden shrink-0 ${className}`}>
      {hasImage ? (
        <img
          src={imageUrl.trim()}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => onMarkBroken?.(fallbackKey)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full bg-zinc-800 flex items-center justify-center">
          <Music className="w-4 h-4 text-white/80" />
        </div>
      )}

      {badgeText && (
        <span className="absolute bottom-2 left-2 text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded bg-black/75 text-white">
          {badgeText}
        </span>
      )}
    </div>
  );
});

export function MusicModal({ isOpen, onClose, isLightMode, adminToken = '', requestFormUrl = '' }) {
  const [ownerId] = useState(() => getOrCreateOwnerId());
  const [customAlbums, setCustomAlbums] = useState([]);
  const [customTracks, setCustomTracks] = useState([]);
  const [sharedAlbums, setSharedAlbums] = useState([]);
  const [sharedTracks, setSharedTracks] = useState([]);
  const [fetchedTrackMedia, setFetchedTrackMedia] = useState({});
  const [deletedTrackIds, setDeletedTrackIds] = useState(() => new Set());
  const [blobMap, setBlobMap] = useState({});
  const [objectUrlMap, setObjectUrlMap] = useState({});

  const [likedIds, setLikedIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LIKED_TRACKS_STORAGE_KEY) || '[]');
      return Array.isArray(saved) ? saved : ['track-1'];
    } catch {
      return ['track-1'];
    }
  });

  const [brokenImages, setBrokenImages] = useState({});

  const resolveMediaRef = useCallback((refOrUrl) => {
    if (!refOrUrl) return '';
    if (refOrUrl.startsWith('idb-blob:')) {
      return objectUrlMap[refOrUrl] || '';
    }
    return refOrUrl;
  }, [objectUrlMap]);

  const hydrateAlbum = useCallback((album) => ({
    ...album,
    ownerId: readOwnerId(album),
    coverUrl: resolveMediaRef(album.coverRef || album.coverUrl)
  }), [resolveMediaRef]);

  const hydrateTrack = useCallback((track) => {
    const fetched = fetchedTrackMedia[track.id];
    const resolvedUrl = resolveMediaRef(track.audioRef || track.url) || fetched?.url || '';
    const resolvedCover = resolveMediaRef(track.coverRef || track.coverUrl) || fetched?.coverUrl || '';
    return {
      ...track,
      ownerId: readOwnerId(track),
      uploadedAt: parseUploadTimestamp(track),
      coverUrl: resolvedCover,
      url: resolvedUrl
    };
  }, [fetchedTrackMedia, resolveMediaRef]);

  const { allAlbums, allTracks, standaloneSongs, featuredEntries } = useMemo(() => {
    const hydratedCustomAlbums = customAlbums.map(hydrateAlbum);
    const hydratedCustomTracks = customTracks.map(hydrateTrack);

    const albumMap = new Map();
    for (const a of sharedAlbums) {
      albumMap.set(a.id, { ...a, ownerId: readOwnerId(a) });
    }
    for (const a of hydratedCustomAlbums) {
      if (!albumMap.has(a.id)) {
        albumMap.set(a.id, a);
      } else if (a.ownerId && !readOwnerId(albumMap.get(a.id))) {
        albumMap.set(a.id, { ...albumMap.get(a.id), ownerId: a.ownerId });
      }
    }

    const trackMap = new Map();
    for (const t of sharedTracks) {
      if (deletedTrackIds.has(t.id)) continue;
      const hydratedShared = hydrateTrack(t);
      trackMap.set(t.id, { ...hydratedShared, ownerId: readOwnerId(t), uploadedAt: parseUploadTimestamp(t) });
    }
    for (const t of hydratedCustomTracks) {
      if (deletedTrackIds.has(t.id)) continue;
      if (!trackMap.has(t.id)) {
        trackMap.set(t.id, t);
      } else {
        const existing = trackMap.get(t.id);
        trackMap.set(t.id, {
          ...existing,
          ownerId: existing.ownerId || t.ownerId,
          uploadedAt: existing.uploadedAt || t.uploadedAt,
          url: existing.url || t.url,
          coverUrl: existing.coverUrl || t.coverUrl,
          hasInlineAudio: existing.hasInlineAudio || t.hasInlineAudio,
          hasInlineCover: existing.hasInlineCover || t.hasInlineCover
        });
      }
    }

    const mergedRemoteTracks = Array.from(trackMap.values()).sort((a, b) => {
      const diff = parseUploadTimestamp(a) - parseUploadTimestamp(b);
      if (diff !== 0) return diff;
      return String(a.id).localeCompare(String(b.id));
    });

    const combinedAlbums = [...DEFAULT_ALBUMS, ...Array.from(albumMap.values())];
    const combinedTracks = [...DEFAULT_TRACKS, ...mergedRemoteTracks];
    const albumIdSet = new Set(combinedAlbums.map(a => a.id));
    const standalones = combinedTracks.filter(
      t => !t.albumId || t.albumId === SINGLE_ALBUM_ID || !albumIdSet.has(t.albumId)
    );

    const entries = [
      ...combinedAlbums.map(album => ({
        kind: 'album',
        id: `album-${album.id}`,
        album
      })),
      ...standalones.map(song => ({
        kind: 'song',
        id: `song-${song.id}`,
        song
      }))
    ];

    return {
      allAlbums: combinedAlbums,
      allTracks: combinedTracks,
      standaloneSongs: standalones,
      featuredEntries: entries
    };
  }, [customAlbums, customTracks, sharedAlbums, sharedTracks, deletedTrackIds, hydrateAlbum, hydrateTrack]);

  const [viewMode, setViewMode] = useState('home'); // 'home' | 'album' | 'liked' | 'add' | 'edit-track' | 'edit-album'
  const [mobileLibraryOpen, setMobileLibraryOpen] = useState(false);
  const [selectedAlbumId, setSelectedAlbumId] = useState(DEFAULT_ALBUMS[0].id);
  const [filterQuery, setFilterQuery] = useState('');

  const [currentTrack, setCurrentTrack] = useState(DEFAULT_TRACKS[0]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [albumShuffleQueue, setAlbumShuffleQueue] = useState([]);
  const [albumShuffleIndex, setAlbumShuffleIndex] = useState(-1);
  const [isRepeat, setIsRepeat] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Add / Edit song form state (URL + File upload + New Album option)
  const [editingTrackId, setEditingTrackId] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [newArtist, setNewArtist] = useState('');
  const [newAlbumId, setNewAlbumId] = useState(DEFAULT_ALBUMS[0].id);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [newCoverUrl, setNewCoverUrl] = useState('');
  const [newCoverBlob, setNewCoverBlob] = useState(null);
  const [newCoverFileName, setNewCoverFileName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newAudioBlob, setNewAudioBlob] = useState(null);
  const [newAudioFileName, setNewAudioFileName] = useState('');
  const [uploadNotice, setUploadNotice] = useState('');

  // Edit custom album form state
  const [editingAlbumId, setEditingAlbumId] = useState(null);
  const [editAlbumTitle, setEditAlbumTitle] = useState('');
  const [editAlbumArtist, setEditAlbumArtist] = useState('');
  const [editAlbumYear, setEditAlbumYear] = useState('');
  const [editAlbumCoverUrl, setEditAlbumCoverUrl] = useState('');
  const [editAlbumCoverBlob, setEditAlbumCoverBlob] = useState(null);
  const [editAlbumCoverFileName, setEditAlbumCoverFileName] = useState('');

  const audioRef = useRef(null);
  const audioFileInputRef = useRef(null);
  const coverFileInputRef = useRef(null);
  const editAlbumCoverInputRef = useRef(null);
  const objectUrlMapRef = useRef({});
  const currentTrackRef = useRef(currentTrack);
  const isRepeatRef = useRef(isRepeat);
  const nextTrackFnRef = useRef(null);

  currentTrackRef.current = currentTrack;
  isRepeatRef.current = isRepeat;

  const spotifyUrlInfo = inspectSpotifyUrl(newUrl);
  const isSpotifyAudioUrl = !newAudioBlob && spotifyUrlInfo.isSpotify;

  const stopPlayback = (resetPos = true) => {
    if (audioRef.current) {
      audioRef.current.pause();
      if (resetPos) {
        audioRef.current.currentTime = 0;
      }
    }
    setIsPlaying(false);
    if (resetPos) {
      setCurrentTime(0);
    }
  };

  const clearAlbumShuffleSession = () => {
    setAlbumShuffleQueue([]);
    setAlbumShuffleIndex(-1);
  };

  const getAuthToken = () => {
    if (adminToken && adminToken.trim()) return adminToken.trim();
    try {
      return (localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || '').trim();
    } catch {
      return '';
    }
  };

  const hasAdminAccess = Boolean(getAuthToken());

  const { formEmbedUrl, formExternalUrl } = useMemo(() => {
    const raw = (requestFormUrl || GOOGLE_FORM_EMBED_URL || '').trim();
    if (!raw) return { formEmbedUrl: '', formExternalUrl: '' };
    try {
      const parsed = new URL(raw);
      const externalUrl = parsed.toString();
      const params = new URLSearchParams(parsed.search);
      params.set('embedded', 'true');
      parsed.search = params.toString();
      return { formEmbedUrl: parsed.toString(), formExternalUrl: externalUrl };
    } catch {
      const hasQuery = raw.includes('?');
      const embedUrl = /embedded=true/i.test(raw)
        ? raw
        : `${raw}${hasQuery ? '&' : '?'}embedded=true`;
      return { formEmbedUrl: embedUrl, formExternalUrl: raw };
    }
  }, [requestFormUrl]);

  const handleOpenRequestFormCloak = useCallback(() => {
    const targetUrl = toCleanGoogleFormUrl(formExternalUrl || formEmbedUrl || GOOGLE_FORM_EMBED_URL);
    const opened = openAboutBlankCloakTab(targetUrl);
    if (!opened) {
      setUploadNotice('Pop-up blocked — allow pop-ups in your browser to open the request form in a DO NOT REFRESH tab.');
    } else {
      setUploadNotice('');
    }
    setMobileLibraryOpen(false);
  }, [formEmbedUrl, formExternalUrl]);

  const canManageItem = (item, kind = 'auto') => {
    if (!item) return false;
    const isDefaultTrack = DEFAULT_TRACKS.some(t => t.id === item.id);
    const isDefaultAlbum = DEFAULT_ALBUMS.some(a => a.id === item.id);
    if (isDefaultTrack || isDefaultAlbum) return false;

    if (hasAdminAccess) return true;

    const resolvedKind =
      kind !== 'auto'
        ? kind
        : ('albumId' in item || 'url' in item || 'audioRef' in item || 'hasInlineAudio' in item)
          ? 'track'
          : 'album';

    if (resolvedKind === 'album') {
      const localAlbum = customAlbums.find(a => a.id === item.id);
      const albumOwnerId = readOwnerId(item) || readOwnerId(localAlbum);
      return Boolean(albumOwnerId && albumOwnerId === ownerId);
    }

    const localTrack = customTracks.find(t => t.id === item.id);
    if (localTrack) {
      const localOwnerId = readOwnerId(localTrack) || readOwnerId(item);
      return !localOwnerId || localOwnerId === ownerId;
    }

    const trackOwnerId = readOwnerId(item);
    return Boolean(trackOwnerId && trackOwnerId === ownerId);
  };

  const apiUrl = (path) => {
    const base = D1_API_BASE.replace(/\/+$/, '');
    return base ? `${base}${path}` : path;
  };

  const applyLibraryPayload = (data) => {
    if (Array.isArray(data?.albums)) {
      setSharedAlbums(data.albums);
    }
    if (Array.isArray(data?.tracks)) {
      setSharedTracks(data.tracks);
    }
  };

  const fetchSharedLibrary = async () => {
    try {
      const res = await fetch(apiUrl('/api/music'), { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      applyLibraryPayload(data);
    } catch {
      // Keep local/default tracks available if D1 endpoint isn't configured yet
    }
  };

  const ensureTrackMediaLoaded = async (track) => {
    if (!track) return track;

    const existingFetched = fetchedTrackMedia[track.id];
    let nextUrl = track.url || existingFetched?.url || '';
    let nextCover = track.coverUrl || existingFetched?.coverUrl || '';

    const needsAudio = !nextUrl && Boolean(track.hasInlineAudio);
    const needsCover = !nextCover && Boolean(track.hasInlineCover);

    if (!needsAudio && !needsCover) {
      return {
        ...track,
        url: nextUrl,
        coverUrl: nextCover
      };
    }

    try {
      const res = await fetch(apiUrl(`/api/music/tracks/${encodeURIComponent(track.id)}/audio`), {
        cache: 'no-store'
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      nextUrl = String(data?.url || nextUrl || '');
      nextCover = String(data?.coverUrl || nextCover || '');

      setFetchedTrackMedia(prev => ({
        ...prev,
        [track.id]: {
          url: nextUrl,
          coverUrl: nextCover
        }
      }));
    } catch {
      setUploadNotice('Could not load song audio from D1.');
    }

    return {
      ...track,
      url: nextUrl,
      coverUrl: nextCover
    };
  };

  const mutateD1 = async (path, method, payload) => {
    const token = getAuthToken();
    const headers = {
      'Content-Type': 'application/json',
      'X-Owner-Id': ownerId,
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const bodyPayload =
      payload && typeof payload === 'object' && !Array.isArray(payload)
        ? { ownerId, ...payload }
        : payload;

    const res = await fetch(apiUrl(path), {
      method,
      headers,
      body: bodyPayload !== undefined ? JSON.stringify(bodyPayload) : undefined,
    });

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || `Request failed (${res.status})`);
    }
    return body;
  };

  const toD1CompatibleMediaValue = async (blob, fallbackUrl = '', label = 'file') => {
    const trimmedFallback = (fallbackUrl || '').trim();
    if (!blob) {
      return { value: trimmedFallback, skippedReason: '' };
    }

    try {
      const dataUrl = await blobToDataUrl(blob);
      if (!dataUrl) {
        return { value: trimmedFallback, skippedReason: `Could not encode ${label} for D1.` };
      }
      if (dataUrl.length > MAX_D1_DATA_URL_CHARS) {
        return {
          value: trimmedFallback,
          skippedReason: `${label} exceeds the ${MAX_D1_REQUEST_MB} MB D1 request limit (kept locally in browser).`
        };
      }
      return { value: dataUrl, skippedReason: '' };
    } catch {
      return { value: trimmedFallback, skippedReason: `Could not read ${label} for D1.` };
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchSharedLibrary();
    }
  }, [isOpen]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        let [storedAlbums, storedTracks, storedBlobs] = await Promise.all([
          idbGetAll(STORE_ALBUMS),
          idbGetAll(STORE_TRACKS),
          idbGetAll(STORE_BLOBS)
        ]);

        if (storedAlbums.length === 0 && storedTracks.length === 0) {
          try {
            const legacyAlbums = JSON.parse(localStorage.getItem(LEGACY_CUSTOM_ALBUMS_KEY) || '[]');
            const legacyTracks = JSON.parse(localStorage.getItem(LEGACY_CUSTOM_TRACKS_KEY) || '[]');

            if (Array.isArray(legacyAlbums) && legacyAlbums.length > 0) {
              for (const album of legacyAlbums) {
                let coverRef = album.coverUrl || '';
                if (typeof coverRef === 'string' && coverRef.startsWith('data:')) {
                  const blob = dataUrlToBlob(coverRef);
                  if (blob) {
                    const blobId = `blob-album-cover-${album.id}-${Date.now()}`;
                    await idbPut(STORE_BLOBS, { id: blobId, blob });
                    coverRef = `idb-blob:${blobId}`;
                  }
                }
                const cleanAlbum = {
                  ...album,
                  ownerId: readOwnerId(album) || ownerId,
                  coverRef,
                  coverUrl: coverRef.startsWith('idb-blob:') ? '' : coverRef
                };
                await idbPut(STORE_ALBUMS, cleanAlbum);
              }
            }

            if (Array.isArray(legacyTracks) && legacyTracks.length > 0) {
              for (let i = 0; i < legacyTracks.length; i += 1) {
                const track = legacyTracks[i];
                let audioRefVal = track.url || '';
                let coverRefVal = track.coverUrl || '';
                if (typeof audioRefVal === 'string' && audioRefVal.startsWith('data:')) {
                  const blob = dataUrlToBlob(audioRefVal);
                  if (blob) {
                    const blobId = `blob-audio-${track.id}-${Date.now()}`;
                    await idbPut(STORE_BLOBS, { id: blobId, blob });
                    audioRefVal = `idb-blob:${blobId}`;
                  }
                }
                if (typeof coverRefVal === 'string' && coverRefVal.startsWith('data:')) {
                  const blob = dataUrlToBlob(coverRefVal);
                  if (blob) {
                    const blobId = `blob-cover-${track.id}-${Date.now()}`;
                    await idbPut(STORE_BLOBS, { id: blobId, blob });
                    coverRefVal = `idb-blob:${blobId}`;
                  }
                }
                const cleanTrack = {
                  ...track,
                  ownerId: readOwnerId(track) || ownerId,
                  uploadedAt: parseUploadTimestamp(track) || (Date.now() + i),
                  audioRef: audioRefVal,
                  coverRef: coverRefVal,
                  url: audioRefVal.startsWith('idb-blob:') ? '' : audioRefVal,
                  coverUrl: coverRefVal.startsWith('idb-blob:') ? '' : coverRefVal
                };
                await idbPut(STORE_TRACKS, cleanTrack);
              }
            }

            localStorage.removeItem(LEGACY_CUSTOM_ALBUMS_KEY);
            localStorage.removeItem(LEGACY_CUSTOM_TRACKS_KEY);

            [storedAlbums, storedTracks, storedBlobs] = await Promise.all([
              idbGetAll(STORE_ALBUMS),
              idbGetAll(STORE_TRACKS),
              idbGetAll(STORE_BLOBS)
            ]);
          } catch {}
        }

        if (!active) return;

        const nextBlobMap = {};
        const nextUrlMap = {};
        for (const row of storedBlobs) {
          if (row?.id && row?.blob) {
            const key = `idb-blob:${row.id}`;
            nextBlobMap[key] = row.blob;
            nextUrlMap[key] = URL.createObjectURL(row.blob);
          }
        }

        Object.values(objectUrlMapRef.current).forEach((u) => {
          try { URL.revokeObjectURL(u); } catch {}
        });
        objectUrlMapRef.current = nextUrlMap;

        const normalizedTracks = storedTracks.map((t, idx) => ({
          ...t,
          uploadedAt: parseUploadTimestamp(t) || (idx + 1)
        }));

        setBlobMap(nextBlobMap);
        setObjectUrlMap(nextUrlMap);
        setCustomAlbums(storedAlbums);
        setCustomTracks(normalizedTracks);
      } catch {
        if (active) {
          setUploadNotice('Could not open IndexedDB storage — uploaded files will stay in this session.');
        }
      }
    })();

    return () => {
      active = false;
      Object.values(objectUrlMapRef.current).forEach((u) => {
        try { URL.revokeObjectURL(u); } catch {}
      });
    };
  }, [ownerId]);

  const registerBlobMedia = async (blob, prefix) => {
    const blobId = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const refKey = `idb-blob:${blobId}`;
    const objectUrl = URL.createObjectURL(blob);

    await idbPut(STORE_BLOBS, { id: blobId, blob });
    setBlobMap(prev => ({ ...prev, [refKey]: blob }));
    setObjectUrlMap(prev => {
      const next = { ...prev, [refKey]: objectUrl };
      objectUrlMapRef.current = next;
      return next;
    });

    return { refKey, objectUrl };
  };

  const cleanupUnusedBlobs = async (remainingAlbums, remainingTracks) => {
    const referenced = new Set();
    for (const a of remainingAlbums) {
      if (a.coverRef) referenced.add(a.coverRef);
    }
    for (const t of remainingTracks) {
      if (t.audioRef) referenced.add(t.audioRef);
      if (t.coverRef) referenced.add(t.coverRef);
    }

    const unusedKeys = Object.keys(blobMap).filter(key => !referenced.has(key));
    if (unusedKeys.length === 0) return;

    for (const key of unusedKeys) {
      const blobId = key.replace(/^idb-blob:/, '');
      try {
        await idbDelete(STORE_BLOBS, blobId);
      } catch {}
      const urlToRevoke = objectUrlMapRef.current[key];
      if (urlToRevoke) {
        try { URL.revokeObjectURL(urlToRevoke); } catch {}
      }
    }

    setBlobMap(prev => {
      const next = { ...prev };
      for (const key of unusedKeys) delete next[key];
      return next;
    });
    setObjectUrlMap(prev => {
      const next = { ...prev };
      for (const key of unusedKeys) delete next[key];
      objectUrlMapRef.current = next;
      return next;
    });
  };

  const markImageBroken = useCallback((key) => {
    if (!key) return;
    setBrokenImages(prev => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  const clearBrokenKey = useCallback((key) => {
    if (!key) return;
    setBrokenImages(prev => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const albumById = useMemo(() => {
    const map = new Map();
    for (const a of allAlbums) map.set(a.id, a);
    return map;
  }, [allAlbums]);

  const getTrackArtwork = useCallback((track) => {
    if (!track) return { imageUrl: '', artKey: '' };
    const album = albumById.get(track.albumId);
    const imageUrl = (track.coverUrl && track.coverUrl.trim()) || (album?.coverUrl && album.coverUrl.trim()) || '';
    const artKey = track.coverUrl?.trim() ? `track-${track.id}` : `album-${album?.id || track.id}`;
    return { imageUrl, artKey };
  }, [albumById]);

  useEffect(() => {
    try {
      localStorage.setItem(LIKED_TRACKS_STORAGE_KEY, JSON.stringify(likedIds));
    } catch {}
  }, [likedIds]);

  useEffect(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    const audio = audioRef.current;

    const syncPlayerState = () => {
      setCurrentTime(audio.currentTime || 0);
      setDuration(audio.duration || 0);
      setIsPlaying(!audio.paused);
    };

    const handleTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const handleLoadedMetadata = () => {
      const dur = audio.duration || 0;
      setDuration(dur);
      const activeTrack = currentTrackRef.current;
      if (Number.isFinite(dur) && dur > 0 && activeTrack?.id) {
        const formatted = formatSeconds(dur);
        if (activeTrack.duration !== formatted) {
          setCurrentTrack(prev => (prev ? { ...prev, duration: formatted } : prev));
          setCustomTracks(prev => {
            let changed = false;
            const next = prev.map(t => {
              if (t.id === activeTrack.id && t.duration !== formatted) {
                changed = true;
                const updated = { ...t, duration: formatted };
                idbPut(STORE_TRACKS, updated).catch(() => {});
                return updated;
              }
              return t;
            });
            return changed ? next : prev;
          });
        }
      }
    };
    const handlePlay = () => {
      setUploadNotice('');
      setIsPlaying(true);
    };
    const handlePause = () => setIsPlaying(false);
    const handleError = () => {
      setIsPlaying(false);
      if (!audio.src) return;
      const srcInfo = inspectSpotifyUrl(audio.src);
      if (srcInfo.isSpotify) {
        setUploadNotice('Spotify links cannot be played directly as audio. Upload an audio file or use a direct .mp3/.mp4 URL.');
      } else {
        setUploadNotice('Could not play this audio source. Check that the URL is a direct audio file or upload a file.');
      }
    };
    const handleEnded = () => {
      if (isRepeatRef.current) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      } else {
        nextTrackFnRef.current?.();
      }
    };

    syncPlayerState();
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('error', handleError);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('error', handleError);
      audio.removeEventListener('ended', handleEnded);
    };
  }, []);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = isMuted ? 0 : volume;
  }, [volume, isMuted]);

  const resetTrackForm = () => {
    setEditingTrackId(null);
    setNewTitle('');
    setNewArtist('');
    setNewAlbumName('');
    setNewCoverUrl('');
    setNewCoverBlob(null);
    setNewCoverFileName('');
    setNewUrl('');
    setNewAudioBlob(null);
    setNewAudioFileName('');
    if (audioFileInputRef.current) audioFileInputRef.current.value = '';
    if (coverFileInputRef.current) coverFileInputRef.current.value = '';
  };

  const openAddTrackView = () => {
    resetTrackForm();
    setNewAlbumId(allAlbums[0]?.id || SINGLE_ALBUM_ID);
    setUploadNotice('');
    setViewMode('add');
  };

  const openEditTrackView = async (track) => {
    if (!canManageItem(track, 'track')) {
      setUploadNotice('Only the uploader or an admin can edit this song.');
      return;
    }

    const hydrated = await ensureTrackMediaLoaded(track);
    const rawTrack = customTracks.find(t => t.id === hydrated.id);

    setEditingTrackId(hydrated.id);
    setNewTitle(hydrated.title || '');
    setNewArtist(hydrated.artist || '');
    setNewAlbumId(hydrated.albumId || SINGLE_ALBUM_ID);
    setNewAlbumName('');

    const existingCoverRef = rawTrack?.coverRef || '';
    setNewCoverBlob(existingCoverRef ? blobMap[existingCoverRef] || null : null);
    setNewCoverUrl(existingCoverRef ? '' : (hydrated.coverUrl || ''));
    setNewCoverFileName(existingCoverRef ? 'Saved cover image' : '');

    const existingAudioRef = rawTrack?.audioRef || '';
    setNewAudioBlob(existingAudioRef ? blobMap[existingAudioRef] || null : null);
    setNewUrl(existingAudioRef ? '' : (hydrated.url || ''));
    setNewAudioFileName(existingAudioRef ? 'Saved audio file' : '');

    setUploadNotice('');
    if (audioFileInputRef.current) audioFileInputRef.current.value = '';
    if (coverFileInputRef.current) coverFileInputRef.current.value = '';
    setViewMode('edit-track');
  };

  const openEditAlbumView = (album) => {
    if (!canManageItem(album, 'album')) {
      setUploadNotice('Only the album creator or an admin can edit this album.');
      return;
    }

    const rawAlbum = customAlbums.find(a => a.id === album.id);
    setEditingAlbumId(album.id);
    setEditAlbumTitle(album.title || '');
    setEditAlbumArtist(album.artist || '');
    setEditAlbumYear(album.year || String(new Date().getFullYear()));

    const existingCoverRef = rawAlbum?.coverRef || '';
    setEditAlbumCoverBlob(existingCoverRef ? blobMap[existingCoverRef] || null : null);
    setEditAlbumCoverUrl(existingCoverRef ? '' : (album.coverUrl || ''));
    setEditAlbumCoverFileName(existingCoverRef ? 'Saved album cover' : '');

    setUploadNotice('');
    if (editAlbumCoverInputRef.current) editAlbumCoverInputRef.current.value = '';
    setViewMode('edit-album');
  };

  const handleDeleteTrack = async (trackId) => {
    const targetTrack = allTracks.find(t => t.id === trackId);
    if (!canManageItem(targetTrack, 'track')) {
      setUploadNotice('Only the uploader or an admin can delete this song.');
      return;
    }

    const isSharedTrack = sharedTracks.some(t => t.id === trackId);
    let syncedPayload = null;

    if (isSharedTrack) {
      try {
        syncedPayload = await mutateD1(`/api/music/tracks/${encodeURIComponent(trackId)}`, 'DELETE', {
          ownerId: readOwnerId(targetTrack) || ownerId
        });
      } catch (err) {
        setUploadNotice(err.message || 'Could not delete song from D1.');
        return;
      }
    }

    const remainingTracks = customTracks.filter(t => t.id !== trackId);
    try {
      await idbDelete(STORE_TRACKS, trackId);
    } catch {}

    setDeletedTrackIds(prev => {
      const next = new Set(prev);
      next.add(trackId);
      return next;
    });
    setFetchedTrackMedia(prev => {
      if (!prev[trackId]) return prev;
      const next = { ...prev };
      delete next[trackId];
      return next;
    });
    setCustomTracks(remainingTracks);
    if (syncedPayload) {
      applyLibraryPayload(syncedPayload);
    } else {
      setSharedTracks(prev => prev.filter(t => t.id !== trackId));
    }
    setLikedIds(prev => prev.filter(id => id !== trackId));
    clearBrokenKey(`track-${trackId}`);

    if (editingTrackId === trackId) {
      resetTrackForm();
      setViewMode('home');
    }

    if (albumShuffleQueue.some(t => t.id === trackId)) {
      clearAlbumShuffleSession();
      setIsShuffle(false);
    }

    if (currentTrack?.id === trackId) {
      const fallbackPool = allTracks.filter(t => t.id !== trackId);
      const nextTrack = fallbackPool[0] || null;
      setCurrentTrack(nextTrack);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = nextTrack ? nextTrack.url : '';
      }
    }

    await cleanupUnusedBlobs(customAlbums, remainingTracks);
  };

  const handleDeleteAlbum = async (albumId) => {
    const targetAlbum = allAlbums.find(a => a.id === albumId);
    if (!canManageItem(targetAlbum, 'album')) {
      setUploadNotice('Only the album creator or an admin can delete this album.');
      return;
    }

    const isCustomAlbum = customAlbums.some(a => a.id === albumId);
    const isSharedAlbum = sharedAlbums.some(a => a.id === albumId);
    if (!isCustomAlbum && !isSharedAlbum) return;

    let syncedPayload = null;
    if (isSharedAlbum) {
      try {
        syncedPayload = await mutateD1(`/api/music/albums/${encodeURIComponent(albumId)}`, 'DELETE', {
          ownerId: readOwnerId(targetAlbum) || ownerId
        });
      } catch (err) {
        setUploadNotice(err.message || 'Could not delete album from D1.');
        return;
      }
    }

    const remainingAlbums = customAlbums.filter(a => a.id !== albumId);
    const updatedTracks = customTracks.map(t =>
      t.albumId === albumId
        ? { ...t, albumId: SINGLE_ALBUM_ID, albumTitle: 'Song' }
        : t
    );

    try {
      await idbDelete(STORE_ALBUMS, albumId);
      for (const t of updatedTracks) {
        if (t.albumId === SINGLE_ALBUM_ID) {
          await idbPut(STORE_TRACKS, t);
        }
      }
    } catch {}

    setCustomAlbums(remainingAlbums);
    setCustomTracks(updatedTracks);
    if (syncedPayload) {
      applyLibraryPayload(syncedPayload);
    }
    clearBrokenKey(`album-${albumId}`);

    if (albumShuffleQueue.some(t => t.albumId === albumId)) {
      clearAlbumShuffleSession();
      setIsShuffle(false);
    }

    if (currentTrack?.albumId === albumId) {
      setCurrentTrack(prev => (prev ? { ...prev, albumId: SINGLE_ALBUM_ID, albumTitle: 'Song' } : prev));
    }

    if (editingAlbumId === albumId) {
      setEditingAlbumId(null);
      setViewMode('home');
    } else if (viewMode === 'album' && selectedAlbumId === albumId) {
      setSelectedAlbumId(DEFAULT_ALBUMS[0].id);
      setViewMode('home');
    }

    await cleanupUnusedBlobs(remainingAlbums, updatedTracks);
  };

  const playTrack = async (track) => {
    if (!track || !audioRef.current) return;
    const audio = audioRef.current;
    const resolvedTrack = await ensureTrackMediaLoaded(track);

    if (!resolvedTrack.url) {
      setCurrentTrack(resolvedTrack);
      stopPlayback(true);
      setUploadNotice('No playable audio URL or file is available for this track.');
      return;
    }

    if (inspectSpotifyUrl(resolvedTrack.url).isSpotify) {
      setCurrentTrack(resolvedTrack);
      stopPlayback(true);
      setUploadNotice('Spotify URLs cannot be played directly in the audio player. Edit the song to upload an audio file or paste a direct audio URL.');
      return;
    }

    if (currentTrack?.id === resolvedTrack.id) {
      if (isPlaying) {
        audio.pause();
        setIsPlaying(false);
      } else {
        if (!audio.src || audio.src !== resolvedTrack.url) {
          audio.src = resolvedTrack.url;
        }
        audio.play().then(() => setIsPlaying(true)).catch(() => {
          setIsPlaying(false);
          setUploadNotice('Could not play this audio source.');
        });
      }
      return;
    }

    if (albumShuffleQueue.length > 0 && !albumShuffleQueue.some(t => t.id === resolvedTrack.id)) {
      clearAlbumShuffleSession();
      setIsShuffle(false);
    } else if (albumShuffleQueue.length > 0) {
      const idxInQueue = albumShuffleQueue.findIndex(t => t.id === resolvedTrack.id);
      if (idxInQueue >= 0) setAlbumShuffleIndex(idxInQueue);
    }

    setCurrentTrack(resolvedTrack);
    audio.src = resolvedTrack.url;
    audio.currentTime = 0;
    audio.play().then(() => setIsPlaying(true)).catch(() => {
      setIsPlaying(false);
      setUploadNotice('Could not play this audio source.');
    });
  };

  const togglePlayPause = async () => {
    if (!audioRef.current) return;
    if (currentTrack) {
      const resolvedTrack = await ensureTrackMediaLoaded(currentTrack);
      if (resolvedTrack.url !== currentTrack.url || resolvedTrack.coverUrl !== currentTrack.coverUrl) {
        setCurrentTrack(resolvedTrack);
      }
      if (inspectSpotifyUrl(resolvedTrack.url).isSpotify) {
        stopPlayback(true);
        setUploadNotice('Spotify URLs cannot be played directly in the audio player. Upload an audio file or use a direct audio URL.');
        return;
      }
      if (!audioRef.current.src && resolvedTrack.url) {
        audioRef.current.src = resolvedTrack.url;
      }
    }
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {
        setIsPlaying(false);
        setUploadNotice('Could not play this audio source.');
      });
    }
  };

  const handleToggleShuffle = async () => {
    if (isShuffle) {
      setIsShuffle(false);
      clearAlbumShuffleSession();
      return;
    }

    if (viewMode === 'album') {
      const albumTracks = allTracks.filter(t => t.albumId === selectedAlbum.id);
      if (albumTracks.length === 0) return;
      const shuffled = shuffleArray(albumTracks);
      const firstTrack = await ensureTrackMediaLoaded(shuffled[0]);
      setIsShuffle(true);
      setAlbumShuffleQueue(shuffled);
      setAlbumShuffleIndex(0);
      setCurrentTrack(firstTrack);
      if (inspectSpotifyUrl(firstTrack.url).isSpotify) {
        stopPlayback(true);
        setUploadNotice('Spotify URLs cannot be played directly in the audio player.');
        return;
      }
      if (audioRef.current && firstTrack.url) {
        audioRef.current.src = firstTrack.url;
        audioRef.current.currentTime = 0;
        audioRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      }
      return;
    }

    clearAlbumShuffleSession();
    setIsShuffle(true);
  };

  const handleNextTrack = async () => {
    if (albumShuffleQueue.length > 0) {
      const nextIdx = albumShuffleIndex + 1;
      if (nextIdx >= albumShuffleQueue.length) {
        stopPlayback(true);
        return;
      }
      const next = await ensureTrackMediaLoaded(albumShuffleQueue[nextIdx]);
      setAlbumShuffleIndex(nextIdx);
      setCurrentTrack(next);
      if (inspectSpotifyUrl(next.url).isSpotify) {
        stopPlayback(true);
        setUploadNotice('Spotify URLs cannot be played directly in the audio player.');
        return;
      }
      if (audioRef.current && next.url) {
        audioRef.current.src = next.url;
        audioRef.current.currentTime = 0;
        audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
      }
      return;
    }

    if (allTracks.length === 0) return;
    let candidate = null;
    if (isShuffle) {
      const randomIdx = Math.floor(Math.random() * allTracks.length);
      candidate = allTracks[randomIdx];
    } else {
      const currentIdx = allTracks.findIndex(t => t.id === currentTrack?.id);
      const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % allTracks.length : 0;
      candidate = allTracks[nextIdx];
    }

    const next = await ensureTrackMediaLoaded(candidate);
    setCurrentTrack(next);
    if (inspectSpotifyUrl(next.url).isSpotify) {
      stopPlayback(true);
      setUploadNotice('Spotify URLs cannot be played directly in the audio player.');
      return;
    }
    if (audioRef.current && next.url) {
      audioRef.current.src = next.url;
      audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  nextTrackFnRef.current = handleNextTrack;

  const handlePrevTrack = async () => {
    if (albumShuffleQueue.length > 0) {
      if (audioRef.current && audioRef.current.currentTime > 3) {
        audioRef.current.currentTime = 0;
        return;
      }
      if (albumShuffleIndex > 0) {
        const prevIdx = albumShuffleIndex - 1;
        const prev = await ensureTrackMediaLoaded(albumShuffleQueue[prevIdx]);
        setAlbumShuffleIndex(prevIdx);
        setCurrentTrack(prev);
        if (inspectSpotifyUrl(prev.url).isSpotify) {
          stopPlayback(true);
          setUploadNotice('Spotify URLs cannot be played directly in the audio player.');
          return;
        }
        if (audioRef.current && prev.url) {
          audioRef.current.src = prev.url;
          audioRef.current.currentTime = 0;
          audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
        }
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      return;
    }

    if (allTracks.length === 0) return;
    if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      return;
    }
    const currentIdx = allTracks.findIndex(t => t.id === currentTrack?.id);
    const prevIdx = currentIdx > 0 ? currentIdx - 1 : allTracks.length - 1;
    const prev = await ensureTrackMediaLoaded(allTracks[prevIdx]);
    setCurrentTrack(prev);
    if (inspectSpotifyUrl(prev.url).isSpotify) {
      stopPlayback(true);
      setUploadNotice('Spotify URLs cannot be played directly in the audio player.');
      return;
    }
    if (audioRef.current && prev.url) {
      audioRef.current.src = prev.url;
      audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  const toggleLike = (trackId) => {
    setLikedIds(prev =>
      prev.includes(trackId) ? prev.filter(id => id !== trackId) : [...prev, trackId]
    );
  };

  const handleAudioFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setNewAudioFileName(file.name);
    setNewAudioBlob(file);
    setNewUrl('');
    setUploadNotice('');

    if (!newTitle.trim()) {
      const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (baseName) setNewTitle(baseName);
    }
  };

  const handleAudioUrlInputChange = (val) => {
    setNewUrl(val);
    setNewAudioBlob(null);
    setNewAudioFileName('');
    setUploadNotice('');

    const info = inspectSpotifyUrl(val);
    if (info.isSpotify) {
      setUploadNotice(
        'Spotify links are page links, not direct audio streams—upload an audio file (MP3/MP4/OGG/WAV) or paste a direct audio file URL instead.'
      );
      if (!newTitle.trim() && info.kind === 'track' && info.id) {
        setNewTitle(`Spotify Track (${info.id})`);
      }
    }
  };

  const handleCoverFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setNewCoverFileName(file.name);
    setNewCoverBlob(file);
    setNewCoverUrl('');
  };

  const handleEditAlbumCoverChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setEditAlbumCoverFileName(file.name);
    setEditAlbumCoverBlob(file);
    setEditAlbumCoverUrl('');
  };

  const handleSaveTrackForm = async (e) => {
    e.preventDefault();
    const existingTrack = editingTrackId ? customTracks.find(t => t.id === editingTrackId) : null;
    const existingFetched = editingTrackId ? fetchedTrackMedia[editingTrackId] : null;
    const existingShared = editingTrackId ? sharedTracks.find(t => t.id === editingTrackId) : null;

    const preservedAudioUrl =
      newUrl.trim() ||
      existingFetched?.url ||
      (existingShared && !existingShared.hasInlineAudio ? existingShared.url : '') ||
      '';
    const preservedCoverUrl =
      newCoverUrl.trim() ||
      existingFetched?.coverUrl ||
      (existingShared && !existingShared.hasInlineCover ? existingShared.coverUrl : '') ||
      '';

    const hasAudioSource = Boolean(newAudioBlob || preservedAudioUrl || existingTrack?.audioRef || existingShared?.hasInlineAudio);
    if (!newTitle.trim() || !hasAudioSource) return;

    if (!newAudioBlob && inspectSpotifyUrl(preservedAudioUrl).isSpotify) {
      setUploadNotice(
        'Spotify URLs do not contain playable audio files. Click "Upload Audio" to pick a file from your device or enter a direct audio file URL.'
      );
      return;
    }

    const isCreatingAlbum = newAlbumId === CREATE_ALBUM_ID;
    const isStandalone = newAlbumId === SINGLE_ALBUM_ID;
    const trimmedArtist = newArtist.trim() || 'Custom Artist';

    let finalCoverRef = '';
    let finalCoverUrl = '';
    if (newCoverBlob) {
      const savedCover = await registerBlobMedia(newCoverBlob, 'cover');
      finalCoverRef = savedCover.refKey;
      finalCoverUrl = savedCover.objectUrl;
    } else {
      finalCoverUrl = preservedCoverUrl;
    }

    let finalAudioRef = '';
    let finalAudioUrl = '';
    if (newAudioBlob) {
      const savedAudio = await registerBlobMedia(newAudioBlob, 'audio');
      finalAudioRef = savedAudio.refKey;
      finalAudioUrl = savedAudio.objectUrl;
    } else {
      finalAudioUrl = preservedAudioUrl;
    }

    const fallbackDuration = existingTrack?.duration || existingShared?.duration || '0:00';
    const measuredDuration = newAudioBlob
      ? await readAudioDurationLabel(newAudioBlob, fallbackDuration)
      : finalAudioUrl
        ? await readAudioDurationLabel(finalAudioUrl, fallbackDuration)
        : fallbackDuration;

    const coverForD1 = await toD1CompatibleMediaValue(
      newCoverBlob,
      finalCoverRef ? '' : finalCoverUrl,
      'Cover image'
    );
    const audioForD1 = await toD1CompatibleMediaValue(
      newAudioBlob,
      finalAudioRef ? '' : finalAudioUrl,
      'Audio file'
    );

    const d1Notices = [coverForD1.skippedReason, audioForD1.skippedReason].filter(Boolean);

    let targetAlbumId = SINGLE_ALBUM_ID;
    let targetAlbumTitle = 'Song';
    let createdAlbumForD1 = null;

    if (isCreatingAlbum) {
      const albumTitle = newAlbumName.trim() || `${newTitle.trim()} (Album)`;
      const createdAlbumId = `custom-album-${Date.now()}`;
      targetAlbumId = createdAlbumId;
      targetAlbumTitle = albumTitle;

      createdAlbumForD1 = {
        id: createdAlbumId,
        ownerId,
        title: albumTitle,
        artist: trimmedArtist,
        year: String(new Date().getFullYear()),
        coverUrl: coverForD1.value,
      };
    } else if (!isStandalone) {
      const albumObj = allAlbums.find(a => a.id === newAlbumId) || allAlbums[0];
      targetAlbumId = albumObj.id;
      targetAlbumTitle = albumObj.title;
    }

    const nowTs = Date.now();
    const trackId = editingTrackId || `custom-${nowTs}`;
    const recordOwnerId = readOwnerId(existingTrack) || readOwnerId(existingShared) || ownerId;
    const uploadedAt = existingTrack
      ? parseUploadTimestamp(existingTrack)
      : existingShared
        ? parseUploadTimestamp(existingShared)
        : nowTs;

    if (createdAlbumForD1) {
      try {
        const albumRes = await mutateD1('/api/music/albums', 'PUT', createdAlbumForD1);
        applyLibraryPayload(albumRes);
      } catch (err) {
        d1Notices.push(err.message || 'Could not sync album to D1.');
      }
    }

    if (audioForD1.value) {
      try {
        const trackRes = await mutateD1('/api/music/tracks', 'PUT', {
          id: trackId,
          ownerId: recordOwnerId,
          uploadedAt,
          title: newTitle.trim(),
          artist: trimmedArtist,
          albumId: targetAlbumId,
          albumTitle: targetAlbumTitle,
          duration: measuredDuration,
          coverUrl: coverForD1.value,
          url: audioForD1.value
        });
        applyLibraryPayload(trackRes);
      } catch (err) {
        d1Notices.push(err.message || 'Could not sync song to D1.');
      }
    }

    let nextAlbumsState = customAlbums;
    if (isCreatingAlbum) {
      const newAlbumRecord = {
        id: targetAlbumId,
        ownerId,
        title: targetAlbumTitle,
        artist: trimmedArtist,
        year: String(new Date().getFullYear()),
        coverRef: finalCoverRef,
        coverUrl: finalCoverRef ? '' : finalCoverUrl,
      };
      await idbPut(STORE_ALBUMS, newAlbumRecord);
      nextAlbumsState = [...customAlbums, newAlbumRecord];
      setCustomAlbums(nextAlbumsState);
    }

    const trackRecord = {
      id: trackId,
      ownerId: recordOwnerId,
      uploadedAt,
      title: newTitle.trim(),
      artist: trimmedArtist,
      albumId: targetAlbumId,
      albumTitle: targetAlbumTitle,
      duration: measuredDuration,
      audioRef: finalAudioRef,
      coverRef: finalCoverRef,
      coverUrl: finalCoverRef ? '' : finalCoverUrl,
      url: finalAudioRef ? '' : finalAudioUrl
    };

    await idbPut(STORE_TRACKS, trackRecord);
    setDeletedTrackIds(prev => {
      if (!prev.has(trackId)) return prev;
      const next = new Set(prev);
      next.delete(trackId);
      return next;
    });
    const nextTracksState = customTracks.some(t => t.id === trackId)
      ? customTracks.map(t => (t.id === trackId ? trackRecord : t))
      : [...customTracks, trackRecord];
    setCustomTracks(nextTracksState);
    clearBrokenKey(`track-${trackId}`);

    const hydratedUpdated = hydrateTrack(trackRecord);
    if (albumShuffleQueue.some(t => t.id === trackId)) {
      setAlbumShuffleQueue(prev =>
        prev.map(t => (t.id === trackId ? hydratedUpdated : t))
      );
    }
    if (currentTrack?.id === trackId) {
      setCurrentTrack(hydratedUpdated);
      if (audioRef.current && hydratedUpdated.url && audioRef.current.src !== hydratedUpdated.url) {
        const wasPlaying = !audioRef.current.paused;
        const prevPos = audioRef.current.currentTime || 0;
        audioRef.current.src = hydratedUpdated.url;
        audioRef.current.currentTime = prevPos;
        if (wasPlaying) {
          audioRef.current.play().catch(() => {});
        }
      }
    }

    resetTrackForm();
    setUploadNotice(d1Notices.join(' '));
    await cleanupUnusedBlobs(nextAlbumsState, nextTracksState);

    if (isStandalone) {
      setViewMode('home');
    } else {
      setSelectedAlbumId(targetAlbumId);
      setViewMode('album');
    }
  };

  const handleSaveAlbumEdit = async (e) => {
    e.preventDefault();
    if (!editingAlbumId) return;

    const existingAlbum = customAlbums.find(a => a.id === editingAlbumId) || sharedAlbums.find(a => a.id === editingAlbumId);
    if (!existingAlbum || !canManageItem(existingAlbum, 'album')) {
      setUploadNotice('Only the album creator or an admin can edit this album.');
      return;
    }

    const updatedTitle = editAlbumTitle.trim() || existingAlbum.title;
    const updatedArtist = editAlbumArtist.trim() || existingAlbum.artist;
    const updatedYear = editAlbumYear.trim() || existingAlbum.year;

    let finalCoverRef = existingAlbum.coverRef || '';
    let finalCoverUrl = existingAlbum.coverUrl || '';

    if (editAlbumCoverBlob) {
      const savedCover = await registerBlobMedia(editAlbumCoverBlob, 'album-cover');
      finalCoverRef = savedCover.refKey;
      finalCoverUrl = '';
    } else {
      finalCoverRef = '';
      finalCoverUrl = editAlbumCoverUrl.trim();
    }

    const coverForD1 = await toD1CompatibleMediaValue(
      editAlbumCoverBlob,
      finalCoverRef ? '' : finalCoverUrl,
      'Album cover image'
    );
    const d1Notices = coverForD1.skippedReason ? [coverForD1.skippedReason] : [];

    const recordOwnerId = readOwnerId(existingAlbum) || ownerId;

    try {
      const albumRes = await mutateD1('/api/music/albums', 'PUT', {
        id: editingAlbumId,
        ownerId: recordOwnerId,
        title: updatedTitle,
        artist: updatedArtist,
        year: updatedYear,
        coverUrl: coverForD1.value,
      });
      applyLibraryPayload(albumRes);
    } catch (err) {
      d1Notices.push(err.message || 'Could not sync album to D1.');
    }

    const updatedAlbumRecord = {
      ...existingAlbum,
      ownerId: recordOwnerId,
      title: updatedTitle,
      artist: updatedArtist,
      year: updatedYear,
      coverRef: finalCoverRef,
      coverUrl: finalCoverUrl
    };

    const nextAlbumsState = customAlbums.some(a => a.id === editingAlbumId)
      ? customAlbums.map(a => (a.id === editingAlbumId ? updatedAlbumRecord : a))
      : customAlbums;

    if (customAlbums.some(a => a.id === editingAlbumId)) {
      await idbPut(STORE_ALBUMS, updatedAlbumRecord);
      setCustomAlbums(nextAlbumsState);
    }

    const updatedTracksForAlbum = customTracks.map(t =>
      t.albumId === editingAlbumId ? { ...t, albumTitle: updatedTitle } : t
    );
    for (const t of updatedTracksForAlbum) {
      if (t.albumId === editingAlbumId) {
        await idbPut(STORE_TRACKS, t);
      }
    }
    setCustomTracks(updatedTracksForAlbum);

    if (currentTrack?.albumId === editingAlbumId) {
      setCurrentTrack(prev => (prev ? { ...prev, albumTitle: updatedTitle } : prev));
    }

    clearBrokenKey(`album-${editingAlbumId}`);
    setEditingAlbumId(null);
    setEditAlbumTitle('');
    setEditAlbumArtist('');
    setEditAlbumYear('');
    setEditAlbumCoverUrl('');
    setEditAlbumCoverBlob(null);
    setEditAlbumCoverFileName('');
    setUploadNotice(d1Notices.join(' '));
    await cleanupUnusedBlobs(nextAlbumsState, updatedTracksForAlbum);
    setSelectedAlbumId(editingAlbumId);
    setViewMode('album');
  };

  const [previewNewCoverSrc, setPreviewNewCoverSrc] = useState('');
  const [previewEditAlbumCoverSrc, setPreviewEditAlbumCoverSrc] = useState('');

  useEffect(() => {
    if (!newCoverBlob) {
      setPreviewNewCoverSrc(newCoverUrl);
      return;
    }
    const objUrl = URL.createObjectURL(newCoverBlob);
    setPreviewNewCoverSrc(objUrl);
    return () => {
      try { URL.revokeObjectURL(objUrl); } catch {}
    };
  }, [newCoverBlob, newCoverUrl]);

  useEffect(() => {
    if (!editAlbumCoverBlob) {
      setPreviewEditAlbumCoverSrc(editAlbumCoverUrl);
      return;
    }
    const objUrl = URL.createObjectURL(editAlbumCoverBlob);
    setPreviewEditAlbumCoverSrc(objUrl);
    return () => {
      try { URL.revokeObjectURL(objUrl); } catch {}
    };
  }, [editAlbumCoverBlob, editAlbumCoverUrl]);

  const selectedAlbum = useMemo(
    () => allAlbums.find(a => a.id === selectedAlbumId) || allAlbums[0],
    [allAlbums, selectedAlbumId]
  );

  const likedSet = useMemo(() => new Set(likedIds), [likedIds]);
  const likedTracks = useMemo(
    () => allTracks.filter(t => likedSet.has(t.id)),
    [allTracks, likedSet]
  );

  const visibleTracks = useMemo(() => {
    const baseList =
      viewMode === 'liked'
        ? likedTracks
        : viewMode === 'album'
          ? allTracks.filter(t => t.albumId === selectedAlbum.id)
          : allTracks;

    const q = filterQuery.trim().toLowerCase();
    if (!q) return baseList;
    return baseList.filter(t =>
      t.title.toLowerCase().includes(q) ||
      t.artist.toLowerCase().includes(q) ||
      t.albumTitle.toLowerCase().includes(q)
    );
  }, [viewMode, likedTracks, allTracks, selectedAlbum.id, filterQuery]);

  if (!isOpen) return null;

  const currentArtwork = getTrackArtwork(currentTrack);
  const canManageSelectedAlbum = canManageItem(selectedAlbum, 'album');

  const handleSeek = (e) => {
    const nextSec = Number(e.target.value);
    setCurrentTime(nextSec);
    if (audioRef.current) {
      audioRef.current.currentTime = nextSec;
    }
  };

  return (
    <div
      className="fixed inset-0 z-[650] bg-black/85 flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-5xl h-[92dvh] sm:h-[86vh] rounded-3xl border shadow-xl overflow-hidden flex flex-col ${
          isLightMode ? 'bg-zinc-100 border-zinc-300 text-zinc-900' : 'bg-[#121212] border-white/10 text-zinc-100'
        }`}
        onClick={e => e.stopPropagation()}
      >
        {/* Top Spotify-Style Header Bar */}
        <div className={`px-4 sm:px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
          isLightMode ? 'bg-white border-zinc-200' : 'bg-[#181818] border-white/10'
        }`}>
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="w-8 h-8 rounded-full text-white border border-white/15 flex items-center justify-center shrink-0"
              style={{ backgroundColor: ACCENT_HEX }}
            >
              <Music className="w-4 h-4 fill-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black tracking-tight truncate">Capyify</h2>
              <p className="text-[10px] opacity-60 truncate">Albums, Songs & Ad-free</p>
            </div>
          </div>

          <div className="relative flex-1 max-w-xs hidden sm:block">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="What do you want to play?"
              className={`w-full pl-8 pr-3 py-1.5 rounded-full text-xs border outline-none ${
                isLightMode ? 'bg-zinc-100 border-zinc-300 text-zinc-900' : 'bg-[#242424] border-white/10 text-white'
              }`}
            />
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close music player"
            className="p-2 rounded-full hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mobile-only Search + Library Row */}
        <div className={`sm:hidden px-3 py-2 border-b shrink-0 flex items-center gap-2 ${
          isLightMode ? 'bg-white border-zinc-200' : 'bg-[#141414] border-white/10'
        }`}>
          <button
            type="button"
            onClick={() => setMobileLibraryOpen(v => !v)}
            className={`p-2 rounded-full border shrink-0 transition-colors ${
              mobileLibraryOpen
                ? 'text-white border-white/20'
                : isLightMode ? 'bg-zinc-100 border-zinc-300 text-zinc-900' : 'bg-[#242424] border-white/10 text-zinc-100'
            }`}
            style={mobileLibraryOpen ? { backgroundColor: ACCENT_HEX } : undefined}
            aria-label="Toggle library sidebar"
          >
            <ListMusic className="w-4 h-4" />
          </button>

          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="What do you want to play?"
              className={`w-full pl-8 pr-3 py-1.5 rounded-full text-xs border outline-none ${
                isLightMode ? 'bg-zinc-100 border-zinc-300 text-zinc-900' : 'bg-[#242424] border-white/10 text-white'
              }`}
            />
          </div>
        </div>

        {/* Middle Workspace: Sidebar + Main Spotify Content */}
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          {mobileLibraryOpen && (
            <div
              className="sm:hidden fixed inset-0 z-20 bg-black/60"
              onClick={() => setMobileLibraryOpen(false)}
            />
          )}

          {/* Left Library Sidebar (drawer on mobile, fixed column on sm+) */}
          <aside className={`${
            mobileLibraryOpen
              ? 'fixed inset-y-0 left-0 z-30 w-64 shadow-2xl'
              : 'hidden sm:flex sm:w-56'
          } border-r p-3 flex-col gap-2 overflow-y-auto shrink-0 ${
            isLightMode ? 'bg-white border-zinc-200' : 'bg-[#0a0a0a] border-white/10'
          }`}>
            <button
              type="button"
              onClick={() => { setViewMode('home'); setMobileLibraryOpen(false); }}
              style={viewMode === 'home' ? { backgroundColor: ACCENT_HEX } : undefined}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                viewMode === 'home'
                  ? 'text-white border border-white/15'
                  : 'hover:bg-white/10 opacity-80 hover:opacity-100'
              }`}
            >
              <Disc3 className="w-4 h-4" />
              Browse Albums & Songs
            </button>

            <button
              type="button"
              onClick={() => { setViewMode('liked'); setMobileLibraryOpen(false); }}
              style={viewMode === 'liked' ? { backgroundColor: ACCENT_HEX } : undefined}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                viewMode === 'liked'
                  ? 'text-white border border-white/15'
                  : 'hover:bg-white/10 opacity-80 hover:opacity-100'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Heart className="w-4 h-4" />
                Liked Songs
              </span>
              <span className="text-[10px] opacity-75">{likedTracks.length}</span>
            </button>

            {hasAdminAccess && (
              <button
                type="button"
                onClick={() => { openAddTrackView(); setMobileLibraryOpen(false); }}
                style={viewMode === 'add' ? { backgroundColor: ACCENT_HEX } : undefined}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                  viewMode === 'add'
                    ? 'text-white border border-white/15'
                    : 'hover:bg-white/10 opacity-80 hover:opacity-100'
                }`}
              >
                <Plus className="w-4 h-4" />
                Add Track URL
              </button>
            )}

            <button
              type="button"
              onClick={handleOpenRequestFormCloak}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors hover:bg-white/10 opacity-80 hover:opacity-100"
            >
              <MessageSquarePlus className="w-4 h-4" />
              Request Music
            </button>

            <div className="pt-3 mt-2 border-t border-white/10">
              <div className="px-3 mb-2 text-[10px] font-black uppercase tracking-wider opacity-50 flex items-center gap-1.5">
                <ListMusic className="w-3.5 h-3.5" />
                Albums
              </div>
              <div className="space-y-1">
                {allAlbums.map(album => (
                  <button
                    key={album.id}
                    type="button"
                    onClick={() => {
                      setSelectedAlbumId(album.id);
                      setViewMode('album');
                      setMobileLibraryOpen(false);
                    }}
                    style={viewMode === 'album' && selectedAlbum.id === album.id ? { color: ACCENT_HEX } : undefined}
                    className={`w-full flex items-center gap-2 text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                      viewMode === 'album' && selectedAlbum.id === album.id
                        ? 'bg-white/15 font-bold'
                        : 'hover:bg-white/5 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <ArtworkBox
                      imageUrl={album.coverUrl}
                      alt={album.title}
                      className="w-6 h-6 rounded"
                      isBroken={Boolean(brokenImages[`album-${album.id}`])}
                      onMarkBroken={markImageBroken}
                      fallbackKey={`album-${album.id}`}
                    />
                    <span className="truncate">{album.title}</span>
                  </button>
                ))}
              </div>

              {standaloneSongs.length > 0 && (
                <>
                  <div className="px-3 mt-4 mb-2 text-[10px] font-black uppercase tracking-wider opacity-50 flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5" />
                    Songs
                  </div>
                  <div className="space-y-1">
                    {standaloneSongs.map(song => {
                      const isCurrent = currentTrack?.id === song.id;
                      const songArt = getTrackArtwork(song);
                      return (
                        <button
                          key={song.id}
                          type="button"
                          onClick={() => { playTrack(song); setMobileLibraryOpen(false); }}
                          style={isCurrent ? { color: ACCENT_HEX } : undefined}
                          className={`w-full flex items-center gap-2 text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                            isCurrent
                              ? 'bg-white/15 font-bold'
                              : 'hover:bg-white/5 opacity-75 hover:opacity-100'
                          }`}
                        >
                          <ArtworkBox
                            imageUrl={songArt.imageUrl}
                            alt={song.title}
                            className="w-6 h-6 rounded"
                            isBroken={Boolean(brokenImages[songArt.artKey])}
                            onMarkBroken={markImageBroken}
                            fallbackKey={songArt.artKey}
                          />
                          <span className="truncate flex-1">{song.title}</span>
                          {isCurrent && isPlaying && <span className="text-[10px] shrink-0">▶</span>}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </aside>

          {/* Main Scrollable Content */}
          <main className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-6">
            {viewMode === 'request' ? (
              <div className="max-w-3xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-black">Request a Song, Album, or EP</h3>
                    <p className="text-xs opacity-60">
                      Submit requests here and they&apos;ll be reviewed for Capyify.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {formExternalUrl && (
                      <button
                        type="button"
                        onClick={handleOpenRequestFormCloak}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold border border-white/15 hover:bg-white/10 flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Form
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setViewMode('home')}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold border border-white/15 hover:bg-white/10"
                    >
                      Back
                    </button>
                  </div>
                </div>

                {formEmbedUrl ? (
                  <div className={`rounded-2xl border overflow-hidden ${
                    isLightMode ? 'bg-white border-zinc-200' : 'bg-[#181818] border-white/10'
                  }`}>
                    <iframe
                      src={formEmbedUrl}
                      title="Capyify Music Request Form"
                      loading="lazy"
                      className="w-full h-[62vh] min-h-[420px] border-0 bg-white"
                    />
                  </div>
                ) : (
                  <div className={`p-5 rounded-2xl border space-y-2 text-xs ${
                    isLightMode ? 'bg-white border-zinc-200' : 'bg-[#181818] border-white/10'
                  }`}>
                    <div className="font-bold text-sm">Google Form URL not configured yet</div>
                    <p className="opacity-75">
                      Paste your Google Form link into <code className="px-1.5 py-0.5 rounded bg-black/20">GOOGLE_FORM_EMBED_URL</code> in{' '}
                      <code className="px-1.5 py-0.5 rounded bg-black/20">MusicModal.jsx</code> (or pass{' '}
                      <code className="px-1.5 py-0.5 rounded bg-black/20">requestFormUrl</code>) to embed it here.
                    </p>
                  </div>
                )}
              </div>
            ) : viewMode === 'edit-album' ? (
              <form onSubmit={handleSaveAlbumEdit} className="max-w-lg space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-black">Update Custom Album</h3>
                    <p className="text-xs opacity-60">
                      Edit your custom album&apos;s name, artist, year, or cover image.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewMode('album')}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold border border-white/15 hover:bg-white/10"
                  >
                    Cancel
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider opacity-70 mb-1">
                    Album Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editAlbumTitle}
                    onChange={(e) => setEditAlbumTitle(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                      isLightMode ? 'bg-white border-zinc-300' : 'bg-white/5 border-white/10'
                    }`}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider opacity-70 mb-1">
                      Artist
                    </label>
                    <input
                      type="text"
                      value={editAlbumArtist}
                      onChange={(e) => setEditAlbumArtist(e.target.value)}
                      className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                        isLightMode ? 'bg-white border-zinc-300' : 'bg-white/5 border-white/10'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider opacity-70 mb-1">
                      Year
                    </label>
                    <input
                      type="text"
                      value={editAlbumYear}
                      onChange={(e) => setEditAlbumYear(e.target.value)}
                      className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                        isLightMode ? 'bg-white border-zinc-300' : 'bg-white/5 border-white/10'
                      }`}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider opacity-70">
                    Album Cover Image (URL or File Upload)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={editAlbumCoverUrl}
                      onChange={(e) => {
                        setEditAlbumCoverUrl(e.target.value);
                        setEditAlbumCoverBlob(null);
                        setEditAlbumCoverFileName('');
                      }}
                      placeholder="https://example.com/album-cover.jpg"
                      className={`flex-1 px-3 py-2 rounded-xl border text-xs outline-none ${
                        isLightMode ? 'bg-white border-zinc-300' : 'bg-white/5 border-white/10'
                      }`}
                    />
                    <input
                      ref={editAlbumCoverInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleEditAlbumCoverChange}
                      className="hidden"
                      aria-label="Upload new album cover image"
                    />
                    <button
                      type="button"
                      onClick={() => editAlbumCoverInputRef.current?.click()}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition-colors ${
                        isLightMode ? 'bg-white border-zinc-300 hover:bg-zinc-200' : 'bg-white/10 border-white/15 hover:bg-white/15'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Image
                    </button>
                  </div>
                  {(editAlbumCoverFileName || previewEditAlbumCoverSrc) && (
                    <div className="flex items-center gap-2.5 pt-1">
                      <ArtworkBox
                        imageUrl={previewEditAlbumCoverSrc}
                        alt="Updated album cover preview"
                        className="w-10 h-10 rounded-lg border border-white/15"
                        isBroken={Boolean(brokenImages['edit-album-preview'])}
                        onMarkBroken={markImageBroken}
                        fallbackKey="edit-album-preview"
                      />
                      <span className="text-[11px] opacity-70 truncate">
                        {editAlbumCoverFileName ? `Selected file: ${editAlbumCoverFileName}` : 'Using image URL'}
                      </span>
                    </div>
                  )}
                </div>

                {uploadNotice && (
                  <p className="text-[11px] text-amber-400">{uploadNotice}</p>
                )}

                <button
                  type="submit"
                  style={{ backgroundColor: ACCENT_HEX }}
                  className="px-5 py-2.5 rounded-full hover:opacity-90 text-white border border-white/15 font-black text-xs uppercase tracking-wider transition-opacity"
                >
                  Save Album Changes
                </button>
              </form>
            ) : (viewMode === 'add' || viewMode === 'edit-track') ? (
              <form onSubmit={handleSaveTrackForm} className="max-w-lg space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-black">
                      {editingTrackId ? 'Update Custom Song' : 'Add a Song to Your Library'}
                    </h3>
                    <p className="text-xs opacity-60">
                      Upload an audio file or paste a direct audio URL / repo path like /music/song.mp3 (no Spotify links; D1 upload limit is {MAX_D1_REQUEST_MB} MB).
                    </p>
                  </div>
                  {editingTrackId && (
                    <button
                      type="button"
                      onClick={() => {
                        resetTrackForm();
                        setViewMode('home');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold border border-white/15 hover:bg-white/10"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider opacity-70 mb-1">
                    Song Title
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Back in Blood"
                    className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                      isLightMode ? 'bg-white border-zinc-300' : 'bg-white/5 border-white/10'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider opacity-70 mb-1">
                    Artist
                  </label>
                  <input
                    type="text"
                    value={newArtist}
                    onChange={(e) => setNewArtist(e.target.value)}
                    placeholder="e.g. Pooh Shiesty, Lil Durk"
                    className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                      isLightMode ? 'bg-white border-zinc-300' : 'bg-white/5 border-white/10'
                    }`}
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider opacity-70 mb-1">
                    Album
                  </label>
                  <select
                    value={newAlbumId}
                    onChange={(e) => setNewAlbumId(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                      isLightMode ? 'bg-white border-zinc-300' : 'bg-[#1e1e1e] border-white/10'
                    }`}
                  >
                    <option value={CREATE_ALBUM_ID}>+ Create New Album</option>
                    <option value={SINGLE_ALBUM_ID}>Not in Album (Standalone Song)</option>
                    {allAlbums.map(album => (
                      <option key={album.id} value={album.id}>{album.title}</option>
                    ))}
                  </select>

                  {newAlbumId === CREATE_ALBUM_ID && (
                    <div className="pt-1">
                      <label className="block text-[11px] font-bold uppercase tracking-wider opacity-70 mb-1">
                        New Album Name
                      </label>
                      <input
                        type="text"
                        required
                        value={newAlbumName}
                        onChange={(e) => setNewAlbumName(e.target.value)}
                        placeholder="e.g. Late Night Sessions"
                        className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                          isLightMode ? 'bg-white border-zinc-300' : 'bg-white/5 border-white/10'
                        }`}
                      />
                      <p className="text-[11px] opacity-60 mt-1">
                        The cover image you pick below will also be used as this new album&apos;s cover.
                      </p>
                    </div>
                  )}
                </div>

                {/* Song / Album Cover Image: URL + File Upload */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider opacity-70">
                    {newAlbumId === CREATE_ALBUM_ID
                      ? 'Album & Song Cover Image (URL or File Upload)'
                      : 'Song / Album Cover Image (URL or File Upload)'}
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={newCoverUrl}
                      onChange={(e) => {
                        setNewCoverUrl(e.target.value);
                        setNewCoverBlob(null);
                        setNewCoverFileName('');
                      }}
                      placeholder="https://example.com/song-cover.jpg"
                      className={`flex-1 px-3 py-2 rounded-xl border text-xs outline-none ${
                        isLightMode ? 'bg-white border-zinc-300' : 'bg-white/5 border-white/10'
                      }`}
                    />
                    <input
                      ref={coverFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleCoverFileChange}
                      className="hidden"
                      aria-label="Upload song or album cover image"
                    />
                    <button
                      type="button"
                      onClick={() => coverFileInputRef.current?.click()}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition-colors ${
                        isLightMode ? 'bg-white border-zinc-300 hover:bg-zinc-200' : 'bg-white/10 border-white/15 hover:bg-white/15'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Image
                    </button>
                  </div>
                  {(newCoverFileName || previewNewCoverSrc) && (
                    <div className="flex items-center gap-2.5 pt-1">
                      <ArtworkBox
                        imageUrl={previewNewCoverSrc}
                        alt="Selected cover preview"
                        className="w-10 h-10 rounded-lg border border-white/15"
                        isBroken={Boolean(brokenImages['preview-cover'])}
                        onMarkBroken={markImageBroken}
                        fallbackKey="preview-cover"
                      />
                      <span className="text-[11px] opacity-70 truncate">
                        {newCoverFileName ? `Selected file: ${newCoverFileName}` : 'Using image URL'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Audio File: URL + File Upload */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider opacity-70">
                    Audio File (Direct Audio URL or Upload MP3 / MP4 / OGG / WAV)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      required={!newAudioBlob && !editingTrackId}
                      value={newUrl}
                      onChange={(e) => handleAudioUrlInputChange(e.target.value)}
                      placeholder={editingTrackId ? 'Keep existing audio or enter /music/song.mp3' : '/music/song.mp3, https://.../song.mp3, or Upload Audio'}
                      className={`flex-1 px-3 py-2 rounded-xl border text-xs outline-none ${
                        isSpotifyAudioUrl
                          ? 'bg-amber-500/10 border-amber-400/60'
                          : isLightMode ? 'bg-white border-zinc-300' : 'bg-white/5 border-white/10'
                      }`}
                    />
                    <input
                      ref={audioFileInputRef}
                      type="file"
                      accept="audio/*,video/mp4,.mp3,.mp4,.m4a,.ogg,.opus,.wav,.flac,.aac,.webm"
                      onChange={handleAudioFileChange}
                      className="hidden"
                      aria-label="Upload audio file"
                    />
                    <button
                      type="button"
                      onClick={() => audioFileInputRef.current?.click()}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 transition-colors ${
                        isLightMode ? 'bg-white border-zinc-300 hover:bg-zinc-200' : 'bg-white/10 border-white/15 hover:bg-white/15'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Audio
                    </button>
                  </div>
                  {isSpotifyAudioUrl && (
                    <p className="text-[11px] text-amber-400">
                      Spotify links open a web page, not an audio stream. Upload a local audio file or paste a direct audio URL ending in .mp3, .mp4, .m4a, .ogg, or .wav.
                    </p>
                  )}
                  {newAudioFileName && (
                    <p className="text-[11px] opacity-70 truncate">
                      Selected audio file: {newAudioFileName}
                    </p>
                  )}
                </div>

                {uploadNotice && (
                  <p className="text-[11px] text-amber-400">{uploadNotice}</p>
                )}

                <button
                  type="submit"
                  style={{ backgroundColor: ACCENT_HEX }}
                  className="px-5 py-2.5 rounded-full hover:opacity-90 text-white border border-white/15 font-black text-xs uppercase tracking-wider transition-opacity"
                >
                  {editingTrackId
                    ? 'Save Song Changes'
                    : newAlbumId === CREATE_ALBUM_ID
                      ? 'Create Album & Save Song'
                      : newAlbumId === SINGLE_ALBUM_ID
                        ? 'Add Standalone Song'
                        : 'Save to Album'}
                </button>
              </form>
            ) : (
              <>
                {uploadNotice && (
                  <p className="text-[11px] text-amber-400">{uploadNotice}</p>
                )}

                {viewMode === 'home' && (
                  <section>
                    <h3 className="text-base font-black mb-3">Featured Albums & Songs</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                      {featuredEntries.map(entry => {
                        if (entry.kind === 'album') {
                          const { album } = entry;
                          const allowManageAlbum = canManageItem(album, 'album');
                          return (
                            <div
                              key={entry.id}
                              onClick={() => {
                                setSelectedAlbumId(album.id);
                                setViewMode('album');
                              }}
                              className={`group text-left p-3 sm:p-3.5 rounded-2xl border transition-colors cursor-pointer ${
                                isLightMode ? 'bg-white border-zinc-200 hover:bg-zinc-50' : 'bg-[#181818] border-white/10 hover:bg-[#222222]'
                              }`}
                            >
                              <ArtworkBox
                                imageUrl={album.coverUrl}
                                alt={`${album.title} cover`}
                                badgeText={album.year}
                                className="w-full aspect-square rounded-xl mb-2.5 sm:mb-3"
                                isBroken={Boolean(brokenImages[`album-${album.id}`])}
                                onMarkBroken={markImageBroken}
                                fallbackKey={`album-${album.id}`}
                              />
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="font-bold text-xs sm:text-sm truncate">{album.title}</div>
                                  <div className="text-[11px] sm:text-xs opacity-60 truncate">{album.artist}</div>
                                </div>
                                {allowManageAlbum && (
                                  <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                                    <button
                                      type="button"
                                      onClick={() => openEditAlbumView(album)}
                                      className="px-2 py-1 rounded-lg text-[10px] font-bold border border-white/15 hover:bg-white/10 flex items-center gap-1"
                                      aria-label={`Edit ${album.title} album`}
                                    >
                                      <Pencil className="w-3 h-3" />
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteAlbum(album.id)}
                                      className="px-2 py-1 rounded-lg text-[10px] font-bold border border-red-400/30 text-red-400 hover:bg-red-500/15 flex items-center gap-1"
                                      aria-label={`Delete ${album.title} album`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      Delete
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        }

                        const { song } = entry;
                        const isCurrent = currentTrack?.id === song.id;
                        const allowManageSong = canManageItem(song, 'track');
                        const songArt = getTrackArtwork(song);
                        return (
                          <div
                            key={entry.id}
                            onClick={() => playTrack(song)}
                            style={isCurrent ? { borderColor: ACCENT_HEX } : undefined}
                            className={`group text-left p-3 sm:p-3.5 rounded-2xl border transition-colors cursor-pointer ${
                              isLightMode ? 'bg-white border-zinc-200 hover:bg-zinc-50' : 'bg-[#181818] border-white/10 hover:bg-[#222222]'
                            }`}
                          >
                            <ArtworkBox
                              imageUrl={songArt.imageUrl}
                              alt={`${song.title} cover`}
                              badgeText={isCurrent && isPlaying ? 'Playing' : 'Song'}
                              className="w-full aspect-square rounded-xl mb-2.5 sm:mb-3"
                              isBroken={Boolean(brokenImages[songArt.artKey])}
                              onMarkBroken={markImageBroken}
                              fallbackKey={songArt.artKey}
                            />
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-bold text-xs sm:text-sm truncate">{song.title}</div>
                                <div className="text-[11px] sm:text-xs opacity-60 truncate">{song.artist}</div>
                              </div>
                              {allowManageSong && (
                                <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={() => openEditTrackView(song)}
                                    className="px-2 py-1 rounded-lg text-[10px] font-bold border border-white/15 hover:bg-white/10 flex items-center gap-1"
                                    aria-label={`Edit ${song.title}`}
                                  >
                                    <Pencil className="w-3 h-3" />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTrack(song.id)}
                                    className="px-2 py-1 rounded-lg text-[10px] font-bold border border-red-400/30 text-red-400 hover:bg-red-500/15 flex items-center gap-1"
                                    aria-label={`Delete ${song.title}`}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Delete
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {viewMode === 'album' && (
                  <div className={`p-4 sm:p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-end justify-between gap-4 ${
                    isLightMode ? 'bg-white border-zinc-200 text-zinc-900' : 'bg-[#181818] border-white/10 text-white'
                  }`}>
                    <div className="flex items-end gap-4">
                      <ArtworkBox
                        imageUrl={selectedAlbum.coverUrl}
                        alt={`${selectedAlbum.title} cover`}
                        className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl border border-white/20"
                        isBroken={Boolean(brokenImages[`album-${selectedAlbum.id}`])}
                        onMarkBroken={markImageBroken}
                        fallbackKey={`album-${selectedAlbum.id}`}
                      />
                      <div>
                        <span className="text-[10px] font-black uppercase tracking-widest opacity-80">Album</span>
                        <h3 className="text-2xl font-black tracking-tight">{selectedAlbum.title}</h3>
                        {selectedAlbum.description && (
                          <p className="text-xs opacity-90 mt-1">{selectedAlbum.description}</p>
                        )}
                        <p className="text-[11px] opacity-75 mt-1">{selectedAlbum.artist} • {selectedAlbum.year}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 self-start sm:self-end shrink-0">
                      {canManageSelectedAlbum && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditAlbumView(selectedAlbum)}
                            className="px-3 py-2 rounded-xl text-xs font-bold bg-black/45 hover:bg-black/65 border border-white/20 flex items-center gap-1.5"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit Album
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAlbum(selectedAlbum.id)}
                            className="px-3 py-2 rounded-xl text-xs font-bold bg-red-950/70 hover:bg-red-900/80 text-red-200 border border-red-400/30 flex items-center gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete Album
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const firstInAlbum = allTracks.find(t => t.albumId === selectedAlbum.id);
                          if (firstInAlbum) playTrack(firstInAlbum);
                        }}
                        style={{ backgroundColor: ACCENT_HEX }}
                        className="w-12 h-12 rounded-full hover:opacity-90 text-white border border-white/20 flex items-center justify-center"
                        aria-label="Play album"
                      >
                        <Play className="w-5 h-5 fill-white ml-0.5" />
                      </button>
                    </div>
                  </div>
                )}

                {viewMode === 'liked' && (
                  <div>
                    <h3 className="text-xl font-black">Liked Songs</h3>
                    <p className="text-xs opacity-60">{likedTracks.length} saved tracks</p>
                  </div>
                )}

                {/* Tracklist Table */}
                <section>
                  <h4 className="text-xs font-black uppercase tracking-wider opacity-60 mb-2">
                    {viewMode === 'home' ? 'All Tracks' : 'Tracks'}
                  </h4>
                  <div className={`rounded-2xl border divide-y ${
                    isLightMode ? 'bg-white border-zinc-200 divide-zinc-200' : 'bg-[#181818] border-white/10 divide-white/5'
                  }`}>
                    {visibleTracks.length === 0 ? (
                      <div className="p-6 text-center text-xs opacity-60">No songs match your current view.</div>
                    ) : (
                      visibleTracks.map((track, idx) => {
                        const isCurrent = currentTrack?.id === track.id;
                        const isLiked = likedSet.has(track.id);
                        const allowManageTrack = canManageItem(track, 'track');
                        const trackArt = getTrackArtwork(track);
                        return (
                          <div
                            key={track.id}
                            onClick={() => playTrack(track)}
                            style={isCurrent ? { backgroundColor: 'rgba(13, 17, 23, 0.35)', color: ACCENT_HEX } : undefined}
                            className={`px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2.5 sm:gap-3 cursor-pointer transition-colors ${
                              isCurrent ? 'font-bold' : 'hover:bg-white/5'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                              <span className="w-5 text-right text-xs opacity-50">
                                {isCurrent && isPlaying ? '▶' : idx + 1}
                              </span>
                              <ArtworkBox
                                imageUrl={trackArt.imageUrl}
                                alt={`${track.title} artwork`}
                                className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg"
                                isBroken={Boolean(brokenImages[trackArt.artKey])}
                                onMarkBroken={markImageBroken}
                                fallbackKey={trackArt.artKey}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold truncate">{track.title}</div>
                                <div className="text-[11px] opacity-60 truncate">
                                  {track.artist} • {track.albumTitle}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 sm:gap-2 shrink-0" onClick={e => e.stopPropagation()}>
                              {allowManageTrack && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditTrackView(track)}
                                    className="px-2 py-1 rounded-lg text-[10px] font-bold border border-white/15 hover:bg-white/10 flex items-center gap-1"
                                    aria-label={`Edit ${track.title}`}
                                  >
                                    <Pencil className="w-3 h-3" />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTrack(track.id)}
                                    className="px-2 py-1 rounded-lg text-[10px] font-bold border border-red-400/30 text-red-400 hover:bg-red-500/15 flex items-center gap-1"
                                    aria-label={`Delete ${track.title}`}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Delete
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => toggleLike(track.id)}
                                className="p-1.5 rounded-full hover:bg-white/10"
                                aria-label={isLiked ? 'Unlike song' : 'Like song'}
                              >
                                <Heart
                                  style={isLiked ? { color: ACCENT_HEX, fill: ACCENT_HEX } : undefined}
                                  className={`w-3.5 h-3.5 ${isLiked ? '' : 'opacity-60'}`}
                                />
                              </button>
                              <span className="text-xs opacity-60 w-10 text-right">{track.duration}</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>
              </>
            )}
          </main>
        </div>

        {/* Bottom Spotify-Style Now Playing Bar */}
        <footer
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          className={`px-4 py-3 border-t flex flex-col sm:flex-row items-center justify-between gap-2.5 shrink-0 ${
            isLightMode ? 'bg-white border-zinc-200' : 'bg-[#181818] border-white/10'
          }`}
        >
          <div className="flex items-center gap-3 w-full sm:w-1/3 min-w-0">
            <ArtworkBox
              imageUrl={currentArtwork.imageUrl}
              alt={currentTrack?.title || 'Now playing'}
              className="w-10 h-10 rounded-lg"
              isBroken={Boolean(brokenImages[currentArtwork.artKey])}
              onMarkBroken={markImageBroken}
              fallbackKey={currentArtwork.artKey}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">{currentTrack?.title || 'No song selected'}</div>
              <div className="text-[11px] opacity-60 truncate">{currentTrack?.artist || 'Pick a track to play'}</div>
            </div>
          </div>

          <div className="flex flex-col items-center gap-1 w-full sm:w-1/3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleToggleShuffle}
                style={isShuffle ? { color: ACCENT_HEX } : undefined}
                className={`p-1.5 rounded-full ${isShuffle ? 'font-bold' : 'opacity-60 hover:opacity-100'}`}
                aria-label="Toggle shuffle"
              >
                <Shuffle className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handlePrevTrack}
                className="p-1.5 rounded-full opacity-80 hover:opacity-100"
                aria-label="Previous track"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={togglePlayPause}
                style={{ backgroundColor: ACCENT_HEX }}
                className="w-9 h-9 rounded-full hover:opacity-90 text-white border border-white/20 flex items-center justify-center"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={handleNextTrack}
                className="p-1.5 rounded-full opacity-80 hover:opacity-100"
                aria-label="Next track"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsRepeat(r => !r)}
                style={isRepeat ? { color: ACCENT_HEX } : undefined}
                className={`p-1.5 rounded-full ${isRepeat ? 'font-bold' : 'opacity-60 hover:opacity-100'}`}
                aria-label="Toggle repeat"
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2 w-full max-w-xs text-[10px] opacity-70">
              <span>{formatSeconds(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration || 100}
                value={currentTime}
                onChange={handleSeek}
                style={{ accentColor: ACCENT_HEX }}
                className="flex-1 cursor-pointer h-1"
              />
              <span>{formatSeconds(duration)}</span>
            </div>
          </div>

          <div className="hidden sm:flex items-center justify-end gap-2 w-1/3">
            <button
              type="button"
              onClick={() => setIsMuted(m => !m)}
              className="p-1.5 rounded-full opacity-75 hover:opacity-100"
              aria-label={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                setIsMuted(false);
                setVolume(Number(e.target.value));
              }}
              style={{ accentColor: ACCENT_HEX }}
              className="w-24 cursor-pointer h-1"
            />
          </div>
        </footer>
      </div>
    </div>
  );
}

export default MusicModal;
