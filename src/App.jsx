import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Routes, Route, Link } from 'react-router-dom'; 
import { useBackgroundContrast } from './hooks/useBackgroundContrast.js'; 
import { 
  X, CheckCircle2, ChevronLeft, ChevronRight, History 
} from 'lucide-react';
import { supabase } from './supabaseClient';

import gamesDataRaw from './games.json';
import gnMathDataRaw from './gn-math-games.json';
import { GameCard } from './components/GameCard';
import {
  SettingsModal,
  FpsPingHud,
  readCustomCursor,
  readCustomCursorHotspot,
  applyCustomCursor,
} from './components/SettingsModal';
import GTADisclaimerModal from './components/GTADisclaimer';
import GTA2DisclaimerModal from './components/GTA2Disclaimer';
import GTA3DisclaimerModal from './components/GTA3Disclaimer';
import { Header } from './components/Header';
import { FriendViewModal } from './components/FriendViewModal';
import { tracklist } from './components/tracklist'; 
import { ChatCard } from './components/ChatCard';
import { SoundboardCard } from './components/SoundboardCard';
import { MusicModal } from './components/MusicModal';
import VoiceRoom from './components/VoiceRoom';
import ChristmasSnow from './components/ChristmasSnow';
import { applyCloak } from './utils';
import { applyFontById, getSavedFontId } from './utils/fontSwitcher';
import { resolveDisplayName } from "./utils/chatIdentity";
import {
  readChristmasTheme,
  applyChristmasThemeDom,
  setChristmasTheme,
  isPastChristmasCutoff,
  CHRISTMAS_THEME_EVENT,
  CHRISTMAS_RED,
} from './utils/christmasTheme';

// --- CONSTANTS & CONFIGS ---

const GOOGLE_FAVICON = "https://www.gstatic.com/images/branding/searchlogo/ico/favicon.ico";
const DEFAULT_TITLE = "Google"; 
const DEFAULT_ICON = GOOGLE_FAVICON; 
const DEFAULT_COLOR = '#38bdf8';
const DEFAULT_GLOW = 50;
const CAPY_LOGO = "https://img.icons8.com/color/32/capybara.png";
const PROFILE_API_URL = 'https://capybara-science-backend.ljkl.workers.dev/api/profile';
const FRIENDS_ADD_API_URL = 'https://capybara-science-backend.ljkl.workers.dev/api/friends/add';
const FRIENDS_REMOVE_API_URL = 'https://capybara-science-backend.ljkl.workers.dev/api/friends/remove';
const REMOVED_FRIENDS_STORAGE_KEY = 'capy-removed-friends';
const CUSTOM_CLOAK_STORAGE_KEY = 'capy_custom_tab_cloak_v1';
const PERF_HUD_STORAGE_KEY = 'capy-show-perf-hud';
const CARD_DENSITY_STORAGE_KEY = 'capy-card-density';
const SOUNDBOARD_BOOST_STORAGE_KEY = 'capy-soundboard-boost';
const CHRISTMAS_SNOW_STORAGE_KEY = 'capy-christmas-snow';
const SETTINGS_UPDATED_EVENT = 'capy-settings-updated';

const readSavedCardDensity = () => {
  try {
    return localStorage.getItem(CARD_DENSITY_STORAGE_KEY) === 'compact' ? 'compact' : 'wide';
  } catch {
    return 'wide';
  }
};

const readSavedChristmasSnow = () => {
  try {
    const saved = localStorage.getItem(CHRISTMAS_SNOW_STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  } catch {
    return true;
  }
};

const normalizeFriendKey = (f, safeDecode) => {
  const norm = (v) => String(v || '').trim().toLowerCase();
  const code = String(f?.code || '').trim();
  const rawId = String(f?.id || '').trim();
  // If `id` is actually a CAPY1- token (happens when server/client stores the code as id),
  // ignore it for idKey so it collapses with the real short ID (e.g. `8f2dc553`).
  const idIsCode = rawId.startsWith('CAPY1-');
  const decoded = code && !code.startsWith('CAPY1-') && typeof safeDecode === 'function' ? safeDecode(code) : null;
  const idKey = norm(decoded?.id || (!idIsCode ? rawId : '') || '');
  if (idKey) return `id:${idKey}`;
  const nameKey = norm(f?.name || '');
  if (nameKey && nameKey !== 'capy friend') return `name:${nameKey}`;
  return code ? `code:${norm(code)}` : '';
};

const dedupeFriendsList = (list, safeDecode) => {
  if (!Array.isArray(list)) return [];
  const byKey = new Map();
  for (const item of list) {
    if (!item) continue;
    const key = normalizeFriendKey(item, safeDecode);
    if (!key) continue;
    const prev = byKey.get(key);
    const code = String(item.code || prev?.code || '').trim();
    const preferredCode =
      (String(item.code || '').startsWith('CAPY1-') ? item.code : '') ||
      (String(prev?.code || '').startsWith('CAPY1-') ? prev.code : '') ||
      code;
    const itemId = String(item.id || '').trim();
    const prevId = String(prev?.id || '').trim();
    const bestId =
      (!itemId.startsWith('CAPY1-') && itemId) ||
      (!prevId.startsWith('CAPY1-') && prevId) ||
      itemId ||
      prevId ||
      preferredCode;

    byKey.set(key, {
      id: bestId,
      code: preferredCode,
      name: item.name || prev?.name || 'Capy Friend',
      avatar: item.avatar || prev?.avatar || '',
    });
  }
  return Array.from(byKey.values());
};

const readRemovedFriendsSet = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(REMOVED_FRIENDS_STORAGE_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
};

const writeRemovedFriendsSet = (set) => {
  try {
    localStorage.setItem(REMOVED_FRIENDS_STORAGE_KEY, JSON.stringify([...set]));
  } catch {}
};

// --- ACHIEVEMENT DEFINITIONS ---
const TROPHIES = [
  { id: 'first_game', name: 'The GOAT', desc: 'Play your first game', icon: '👑' },
  { id: 'marathon', name: 'F Student', desc: 'Play for over 1 hour total', icon: '🫡' },
  { id: 'collector', name: 'The Collector', desc: 'Favorite 10 different games', icon: '⭐' },
  { id: 'loyal', name: 'D Student', desc: 'Play one game for 30 mins', icon: '🎮' },
  { id: 'styler', name: 'The Artist', desc: 'Change your theme 5 times', icon: '🎨' },
  { id: 'unemployed_biggie', name: 'Unemployed Biggie', desc: 'Play 20 games about food, or stuff you can eat you unemployed fattie', icon: '🍔' }
];

const UNEMPLOYED_BIGGIE_GAMES = [
  'cookie clicker',
  'eggy car',
  'tiny fishing',
  'bacon may die',
  'crossy road',
  'google baseball',
  'growden.io',
  'grow a garden (fake)',
  'candy crush (fake)',
  'jelly drift',
  'jelly mario',
  'jelly restraunt',
  'crazy cattle 3d',
  'crazy chicken 3d',
  'melon playground',
  'bad ice cream',
  'bad ice cream 2',
  'bad ice cream 3',
  'hungry llama',
  'hungry llama 2'
];

const UNEMPLOYED_BIGGIE_ALIASES = {
  'jelly restaurant': 'jelly restraunt',
  'growden io': 'growden.io',
  'grow a garden': 'grow a garden (fake)',
  'candy crush': 'candy crush (fake)'
};

const normalizeGameKey = (val = '') =>
  String(val)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const matchFoodGame = (item) => {
  const candidates = [item?.id, item?.title, item?.name]
    .map(normalizeGameKey)
    .filter(Boolean);

  for (const key of candidates) {
    if (UNEMPLOYED_BIGGIE_GAMES.includes(key)) return key;
    if (UNEMPLOYED_BIGGIE_ALIASES[key]) return UNEMPLOYED_BIGGIE_ALIASES[key];
  }
  return null;
};

const THEMES = {
  cyber: { name: 'Cyberpunk', color: '#ff6699', glow: 60 },
  midnight: { name: 'Midnight', color: '#a78bfa', glow: 40 }, 
  forest: { name: 'Forest', color: '#34d399', glow: 30 },
  classic: { name: 'Classic', color: DEFAULT_COLOR, glow: DEFAULT_GLOW }
};

const DISGUISE_CONFIG = {
  none: { title: DEFAULT_TITLE, icon: DEFAULT_ICON },
  google: { title: "Google", icon: GOOGLE_FAVICON },
  drive: { title: "My Drive - Google Drive", icon: "https://ssl.gstatic.com/images/branding/product/2x/drive_2020q4_48dp.png" },
  classroom: { title: "Home - Classroom", icon: "https://www.gstatic.com/classroom/favicon.png" },
  powerschool: { title: "Grades and Attendance", icon: "https://caisps.powerschool.com/favicon.ico" }
};

const updateThemeVariables = (color, glow) => {
  const root = document.documentElement;
  root.style.setProperty('--theme', color);
  root.style.setProperty('--glow', `${glow}px`);
};

const formatPlaytime = (seconds) => {
  if (!seconds || seconds <= 0) return '0s';
  if (seconds < 60) return `${seconds}s`;
  
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);

  if (hrs > 0) {
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  return `${mins}m`;
};

// --- URL TAB CLOAKER HELPERS ---
function normalizeTargetUrl(rawUrl = '') {
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function resolveAssetUrl(href, baseUrl) {
  if (!href) return '';
  try {
    return new URL(href, baseUrl).href;
  } catch {
    return '';
  }
}

function getFallbackTitleFromUrl(parsedUrl) {
  const host = parsedUrl.hostname.replace(/^www\./i, '');
  const root = host.split('.')[0] || host;
  return root.charAt(0).toUpperCase() + root.slice(1);
}

function setDocumentTabIdentity(title, iconUrl) {
  if (title) {
    document.title = title;
  }
  if (iconUrl) {
    let link = document.querySelector("link[rel*='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.getElementsByTagName('head')[0].appendChild(link);
    }
    link.href = iconUrl;
  }
}

function loadCustomTabCloak() {
  try {
    const raw = localStorage.getItem(CUSTOM_CLOAK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && (parsed.title || parsed.iconUrl)) {
      return parsed;
    }
  } catch {}
  return null;
}

async function fetchSiteCloakFromUrl(rawUrl) {
  const normalized = normalizeTargetUrl(rawUrl);
  const parsed = new URL(normalized);
  const fallbackIcon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=64`;
  const fallbackTitle = getFallbackTitleFromUrl(parsed);

  let title = fallbackTitle;
  let iconUrl = fallbackIcon;

  const proxies = [
    (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
    (u) => `https://corsproxy.io/?${encodeURIComponent(u)}`,
  ];

  for (const makeProxyUrl of proxies) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(makeProxyUrl(normalized), { signal: controller.signal });
      clearTimeout(timer);

      if (!res.ok) continue;
      const html = await res.text();
      if (!html) continue;

      const doc = new DOMParser().parseFromString(html, 'text/html');
      const parsedTitle = doc.querySelector('title')?.textContent?.trim();
      if (parsedTitle) {
        title = parsedTitle;
      }

      const iconEl =
        doc.querySelector("link[rel='icon']") ||
        doc.querySelector("link[rel='shortcut icon']") ||
        doc.querySelector("link[rel='apple-touch-icon']") ||
        doc.querySelector("link[rel~='icon']");

      const resolvedIcon = resolveAssetUrl(iconEl?.getAttribute('href'), normalized);
      if (resolvedIcon) {
        iconUrl = resolvedIcon;
      }

      break;
    } catch {
      // Fall back to next proxy or Google favicon + domain title
    }
  }

  return {
    title,
    iconUrl,
    sourceUrl: normalized,
  };
}

export function UrlCloakBox({ onCloakChange, onNotify }) {
  const saved = useMemo(() => loadCustomTabCloak(), []);
  const [urlInput, setUrlInput] = useState(saved?.sourceUrl || '');
  const [cloakTitle, setCloakTitle] = useState(saved?.title || '');
  const [cloakIcon, setCloakIcon] = useState(saved?.iconUrl || '');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState(saved?.title ? `Active: "${saved.title}"` : '');

  const saveAndApply = (cloakData) => {
    localStorage.setItem(CUSTOM_CLOAK_STORAGE_KEY, JSON.stringify(cloakData));
    setDocumentTabIdentity(cloakData.title, cloakData.iconUrl);
    if (onCloakChange) onCloakChange(cloakData);
  };

  const handleGrabAndApply = async (e) => {
    e.preventDefault();
    if (!urlInput.trim()) return;

    setLoading(true);
    setStatusMsg('Grabbing tab title & icon...');

    try {
      const result = await fetchSiteCloakFromUrl(urlInput);
      setCloakTitle(result.title);
      setCloakIcon(result.iconUrl);
      saveAndApply(result);
      setStatusMsg(`Cloaked as "${result.title}"`);
      if (onNotify) onNotify(`Cloaked tab as "${result.title}"`);
    } catch {
      setStatusMsg('Could not parse that URL — check the link and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualSave = () => {
    const updated = {
      title: cloakTitle.trim(),
      iconUrl: cloakIcon.trim(),
      sourceUrl: urlInput.trim(),
    };
    saveAndApply(updated);
    setStatusMsg(`Cloaked as "${updated.title || 'Custom Tab'}"`);
    if (onNotify) onNotify('Custom tab cloak saved!');
  };

  const handleClearCloak = () => {
    localStorage.removeItem(CUSTOM_CLOAK_STORAGE_KEY);
    setUrlInput('');
    setCloakTitle('');
    setCloakIcon('');
    setStatusMsg('');
    if (onCloakChange) onCloakChange(null);
    if (onNotify) onNotify('URL tab cloak cleared');
  };

  return (
    <div className="space-y-3 p-4 rounded-2xl bg-zinc-900/90 border border-white/10">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-black uppercase tracking-widest text-[var(--theme)]">
          URL Tab Cloak
        </span>
        {saved && (
          <button
            type="button"
            onClick={handleClearCloak}
            className="text-[10px] font-bold uppercase text-zinc-400 hover:text-white cursor-pointer"
          >
            Clear Cloak
          </button>
        )}
      </div>

      <form onSubmit={handleGrabAndApply} className="flex gap-2">
        <input
          type="text"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="https://classroom.google.com or example.com"
          className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-[var(--theme)] text-black text-xs font-black uppercase transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          {loading ? '...' : 'Cloak'}
        </button>
      </form>

      {(cloakTitle || cloakIcon) && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center gap-2">
            {cloakIcon && (
              <img
                src={cloakIcon}
                alt="Tab icon preview"
                className="w-5 h-5 rounded object-contain bg-white/10 p-0.5"
              />
            )}
            <input
              type="text"
              value={cloakTitle}
              onChange={(e) => setCloakTitle(e.target.value)}
              placeholder="Tab title"
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-xs text-white"
            />
          </div>
          <input
            type="text"
            value={cloakIcon}
            onChange={(e) => setCloakIcon(e.target.value)}
            placeholder="Favicon image URL"
            className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-xs text-zinc-300"
          />
          <button
            type="button"
            onClick={handleManualSave}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer"
          >
            Save Title & Icon
          </button>
        </div>
      )}

      {statusMsg && <p className="text-[11px] text-zinc-400">{statusMsg}</p>}
    </div>
  );
}

// Main App Layout & Dashboard Component
function MainDashboard({
  christmasTheme,
  onToggleChristmasTheme,
  christmasSnowEnabled,
  onToggleChristmasSnow,
}) {
  const [playtimes, setPlaytimes] = useState(() => JSON.parse(localStorage.getItem('capy-playtimes') || '{}'));
  const [favorites, setFavorites] = useState(() => JSON.parse(localStorage.getItem('capy-favs') || '[]'));
  const [removedGames, setRemovedGames] = useState(() => JSON.parse(localStorage.getItem('capy-removed-games') || '[]'));
  const [themeChangeCount, setThemeChangeCount] = useState(() => parseInt(localStorage.getItem('capy-theme-changes') || '0'));
  const [foodGamesPlayed, setFoodGamesPlayed] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('capy-unemployed-biggie-games') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch (e) {
      return [];
    }
  });
  const [cardDensity, setCardDensity] = useState(readSavedCardDensity);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isInVoice, setIsInVoice] = useState(false);
  const [isSoundboardOpen, setIsSoundboardOpen] = useState(false);
  const [isMusicOpen, setIsMusicOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [customUrlCloak, setCustomUrlCloak] = useState(() => loadCustomTabCloak());
  const [remoteFriendProfiles, setRemoteFriendProfiles] = useState({});

  const [uniqueId] = useState(() => {
    let id = localStorage.getItem('capy-unique-id');
    if (!id) {
      id = typeof crypto.randomUUID === 'function' 
        ? crypto.randomUUID().substring(0, 8) 
        : Math.random().toString(36).substring(2, 10);
      localStorage.setItem('capy-unique-id', id);
    }
    return id;
  });

  const [achievements, setAchievements] = useState([]);
  const [activeCloak, setActiveCloak] = useState(() => localStorage.getItem('capy-cloak-type') || 'google');
  const [theme, setTheme] = useState(() => localStorage.getItem('capy-theme') || DEFAULT_COLOR);
  const [glowIntensity, setGlowIntensity] = useState(() => Number(localStorage.getItem('capy-glow')) || DEFAULT_GLOW);
  const [selectedFrame, setSelectedFrame] = useState(() => localStorage.getItem('capy-selected-frame') || '');
  const [selectedEffect, setSelectedEffect] = useState(() => localStorage.getItem('capy-selected-effect') || '');
  const [selectedFont, setSelectedFont] = useState(() => getSavedFontId());
  const [displayName, setDisplayNameState] = useState(() => resolveDisplayName());
  const [profilePic, setProfilePic] = useState(() => localStorage.getItem('capy-pfp') || localStorage.getItem('capy-avatar') || '');
  const [friends, setFriends] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('capy-friends') || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [selectedFriendId, setSelectedFriendId] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const playtimesRef = useRef(playtimes);
  const achievementsRef = useRef(achievements);
  useEffect(() => {
    playtimesRef.current = playtimes;
  }, [playtimes]);
  useEffect(() => {
    achievementsRef.current = achievements;
  }, [achievements]);

  const safeDecode = useCallback((str) => {
    try {
      let base64 = String(str || '').trim().replace(/-/g, '+').replace(/_/g, '/');
      while (base64.length % 4 !== 0) base64 += '=';
      return JSON.parse(decodeURIComponent(escape(atob(base64))));
    } catch (e) {
      console.error("Decode failed", e);
      return null;
    }
  }, []);

  const friendCode = useMemo(() => {
    const currentFavs = favorites || [];
    const topFavs = currentFavs.slice(0, 5);
    const topTimes = {};
    
    topFavs.forEach(id => {
      if (playtimes[id]) topTimes[id] = playtimes[id];
    });

    const data = {
      n: displayName,
      id: uniqueId,
      f: topFavs,
      t: topTimes,
      p: profilePic,
      a: achievements
    };
    
    return btoa(unescape(encodeURIComponent(JSON.stringify(data)))).replace(/=/g, '');
  }, [displayName, uniqueId, favorites, playtimes, profilePic, achievements]);

  const fullSyncCode = useMemo(() => {
    const data = {
      n: displayName,
      id: uniqueId,
      p: profilePic,
      t: theme,
      g: glowIntensity,
      favs: favorites,
      ach: achievements
    };
    return btoa(unescape(encodeURIComponent(JSON.stringify(data)))).replace(/=/g, '');
  }, [displayName, uniqueId, profilePic, theme, glowIntensity, favorites, achievements]);

  const syncProfileToBackend = useCallback(async ({
    username,
    avatarUrl,
    frameUrl,
    effectUrl,
    favoritesList,
    friendsList,
    achievementsList,
  } = {}) => {
    const userId = localStorage.getItem('capy-uid') || uniqueId || '';
    const finalUsername = String(
      username ??
        localStorage.getItem('capy-username') ??
        localStorage.getItem('capy-display-name') ??
        localStorage.getItem('username') ??
        ''
    ).trim();

    if (!userId && !finalUsername) return;

    const favsToSend = Array.isArray(favoritesList)
      ? favoritesList
      : (() => {
          try {
            const parsed = JSON.parse(localStorage.getItem('capy-favs') || '[]');
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        })();

    const friendsToSend = Array.isArray(friendsList)
      ? friendsList
      : (() => {
          try {
            const parsed = JSON.parse(localStorage.getItem('capy-friends') || '[]');
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        })();

    const achievementsToSend = Array.isArray(achievementsList)
      ? achievementsList
      : achievementsRef.current;

    try {
      await fetch(PROFILE_API_URL, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          friend_code: friendCode,
          username: finalUsername,
          avatar_url: avatarUrl ?? null,
          frame_url: frameUrl ?? null,
          effect_url: effectUrl ?? null,
          favorites: favsToSend,
          playtimes: playtimesRef.current,
          achievements: achievementsToSend,
          friends: friendsToSend.map((f) => ({
            code: f.code,
            name: f.name,
            id: f.id || f.code,
          })),
        }),
      });
    } catch (err) {
      console.error('[App] Profile sync failed:', err);
    }
  }, [uniqueId, friendCode]);

  const fetchFriendProfile = useCallback(async (friend) => {
    if (!friend) return null;
    const candidateIds = Array.from(
      new Set(
        [friend.id, !String(friend.code || '').startsWith('CAPY1-') ? safeDecode(friend.code)?.id : null]
          .map((v) => String(v || '').trim())
          .filter(Boolean)
      )
    );
    const urls = [];
    for (const id of candidateIds) {
      urls.push(`${PROFILE_API_URL}?user_id=${encodeURIComponent(id)}`);
    }
    if (friend.code) {
      urls.push(`${PROFILE_API_URL}?code=${encodeURIComponent(friend.code)}`);
    }

    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const data = await res.json();
        const profile = data?.profile || data;
        if (!profile || typeof profile !== 'object') continue;

        const hasData =
          (Array.isArray(profile.favorites) && profile.favorites.length > 0) ||
          (Array.isArray(profile.achievements) && profile.achievements.length > 0) ||
          (profile.playtimes && Object.keys(profile.playtimes).length > 0);

        setRemoteFriendProfiles((prev) => {
          const prevEntry = prev[friend.code] || (friend.id ? prev[friend.id] : null);
          const merged = {
            ...prevEntry,
            ...profile,
            favorites:
              Array.isArray(profile.favorites) && profile.favorites.length > 0
                ? profile.favorites
                : prevEntry?.favorites || [],
            achievements:
              Array.isArray(profile.achievements) && profile.achievements.length > 0
                ? profile.achievements
                : prevEntry?.achievements || [],
            playtimes:
              profile.playtimes && Object.keys(profile.playtimes).length > 0
                ? profile.playtimes
                : prevEntry?.playtimes || {},
          };
          return {
            ...prev,
            ...(friend.code ? { [friend.code]: merged } : {}),
            ...(friend.id ? { [friend.id]: merged } : {}),
          };
        });

        if (hasData) return profile;
      } catch {
        // try next lookup
      }
    }
    return null;
  }, [safeDecode]);

  const pullMyServerFriends = useCallback(async ({ notify = false } = {}) => {
    const myUid = localStorage.getItem('capy-uid') || '';
    const myUnique = uniqueId || '';
    const storedCode = localStorage.getItem('capy-friend-code') || localStorage.getItem('capy-code') || '';
    const decodedStored = storedCode && !storedCode.startsWith('CAPY1-') ? safeDecode(storedCode) : null;
    const decodedCurrent = friendCode && !friendCode.startsWith('CAPY1-') ? safeDecode(friendCode) : null;

    const candidateIds = Array.from(
      new Set(
        [myUid, myUnique, decodedStored?.id, decodedCurrent?.id]
          .map((v) => String(v || '').trim())
          .filter(Boolean)
      )
    );
    const candidateCodes = Array.from(
      new Set([storedCode, friendCode].map((v) => String(v || '').trim()).filter(Boolean))
    );

    if (candidateIds.length === 0 && candidateCodes.length === 0) return [];

    try {
      let profile = null;
      let serverFriends = [];

      const requests = [];
      for (const id of candidateIds) {
        requests.push(`${PROFILE_API_URL}?user_id=${encodeURIComponent(id)}`);
      }
      for (const c of candidateCodes) {
        requests.push(`${PROFILE_API_URL}?code=${encodeURIComponent(c)}`);
      }

      for (const reqUrl of requests) {
        const res = await fetch(reqUrl);
        if (!res.ok) continue;
        const data = await res.json();
        const candidateProfile = data?.profile;
        if (!candidateProfile) continue;
        if (!profile) profile = candidateProfile;
        const list = Array.isArray(candidateProfile.friends) ? candidateProfile.friends : [];
        if (list.length > serverFriends.length) {
          serverFriends = list;
          profile = candidateProfile;
        }
      }

      if (profile?.user_id && !localStorage.getItem('capy-uid')) {
        try {
          localStorage.setItem('capy-uid', String(profile.user_id));
        } catch {}
      }
      if (profile?.friend_code && !localStorage.getItem('capy-friend-code')) {
        try {
          localStorage.setItem('capy-friend-code', String(profile.friend_code));
        } catch {}
      }

      if (!profile) {
        setFriends((prev) => {
          const cleaned = dedupeFriendsList(prev, safeDecode);
          if (cleaned.length !== prev.length) {
            try {
              localStorage.setItem('capy-friends', JSON.stringify(cleaned));
            } catch {}
          }
          return cleaned;
        });
        return [];
      }

      const removedSet = readRemovedFriendsSet();
      let mergedCount = 0;

      setFriends((prev) => {
        const map = new Map();
        for (const f of prev) {
          const idKey = String(f.id || '');
          const codeKey = String(f.code || '');
          if ((idKey && removedSet.has(idKey)) || (codeKey && removedSet.has(codeKey))) continue;
          const key = idKey || codeKey;
          if (key) map.set(key, f);
        }
        for (const sf of serverFriends) {
          const idKey = String(sf.id || '');
          const codeKey = String(sf.code || '');
          if ((idKey && removedSet.has(idKey)) || (codeKey && removedSet.has(codeKey))) continue;
          const existing = (idKey && map.get(idKey)) || (codeKey && map.get(codeKey));
          const mergedItem = {
            id: sf.id || existing?.id || codeKey,
            code: sf.code || existing?.code || idKey,
            name: sf.name || existing?.name || 'Capy Friend',
            avatar: sf.avatar || existing?.avatar || '',
          };
          const key = mergedItem.id || mergedItem.code;
          if (key) map.set(key, mergedItem);
        }

        const deduped = dedupeFriendsList(Array.from(map.values()), safeDecode);

        mergedCount = deduped.length;
        localStorage.setItem('capy-friends', JSON.stringify(deduped));
        return deduped;
      });

      if (Array.isArray(profile.favorites) && profile.favorites.length > 0) {
        setFavorites((prev) => {
          if (prev.length > 0) return prev;
          const next = profile.favorites.map(String);
          localStorage.setItem('capy-favs', JSON.stringify(next));
          return next;
        });
      }

      const serverAchievements = Array.isArray(profile.achievements)
        ? profile.achievements
        : Array.isArray(profile.trophies)
          ? profile.trophies
          : [];
      if (serverAchievements.length > 0) {
        serverAchievements.forEach((id) => localStorage.setItem(`achievement_${id}`, 'true'));
        setAchievements((prev) => Array.from(new Set([...prev, ...serverAchievements])));
      }

      if (notify) {
        setNotification(
          mergedCount > 0
            ? `Synced ${mergedCount} friend${mergedCount === 1 ? '' : 's'} from server`
            : '0 friends from server'
        );
      }
      return serverFriends;
    } catch {
      if (notify) setNotification('Friend sync failed (network error)');
      return [];
    }
  }, [uniqueId, friendCode, safeDecode]);

  useEffect(() => {
    setFriends((prev) => {
      const cleaned = dedupeFriendsList(prev, safeDecode);
      if (cleaned.length !== prev.length) {
        try {
          localStorage.setItem('capy-friends', JSON.stringify(cleaned));
        } catch {}
      }
      return cleaned;
    });
    void pullMyServerFriends();
    const interval = setInterval(() => {
      if (!document.hidden) void pullMyServerFriends();
    }, 8000);
    const onFocus = () => void pullMyServerFriends();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [pullMyServerFriends]);

  useEffect(() => {
    if (!selectedFriendId || selectedFriendId === 'me') return;
    const friend = friends.find((f) => f.code === selectedFriendId || f.id === selectedFriendId);
    if (friend) {
      void fetchFriendProfile(friend);
    }
  }, [selectedFriendId, friends, fetchFriendProfile]);

  useEffect(() => {
    const syncCardDensity = () => setCardDensity(readSavedCardDensity());
    window.addEventListener(SETTINGS_UPDATED_EVENT, syncCardDensity);
    window.addEventListener('storage', syncCardDensity);
    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, syncCardDensity);
      window.removeEventListener('storage', syncCardDensity);
    };
  }, []);

  const updateCardDensity = useCallback((nextDensity) => {
    const normalized = nextDensity === 'compact' ? 'compact' : 'wide';
    setCardDensity(normalized);
    try {
      localStorage.setItem(CARD_DENSITY_STORAGE_KEY, normalized);
    } catch {}
    window.dispatchEvent(new Event(SETTINGS_UPDATED_EVENT));
  }, []);

  // --- GTA DISCLAIMERS STATE ---
  const [gtaModalOpen, setGtaModalOpen] = useState(false);
  const [gta2ModalOpen, setGta2ModalOpen] = useState(false);
  const [gta3ModalOpen, setGta3ModalOpen] = useState(false);
  const [pendingGame, setPendingGame] = useState(null);
  const [disclaimerTick, setDisclaimerTick] = useState(0);

  useEffect(() => {
    const handleDisclaimersUpdated = () => {
      setDisclaimerTick((t) => t + 1);
    };
    window.addEventListener('capy-disclaimers-updated', handleDisclaimersUpdated);
    return () => window.removeEventListener('capy-disclaimers-updated', handleDisclaimersUpdated);
  }, []);

  useEffect(() => {
    const handleUrlCloakUpdated = (e) => {
      setCustomUrlCloak(e.detail ?? loadCustomTabCloak());
    };
    window.addEventListener('capy-url-cloak-updated', handleUrlCloakUpdated);
    return () => window.removeEventListener('capy-url-cloak-updated', handleUrlCloakUpdated);
  }, []);

  // --- INTRO OVERLAY STATE ---
  const [showIntro, setShowIntro] = useState(() => localStorage.getItem('skipIntro') !== 'true');

  useEffect(() => {
    const handleMessage = (event) => {
      if (event.data === 'hide-intro') {
        setShowIntro(false);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  useEffect(() => {
    applyFontById(selectedFont);
  }, [selectedFont]);

  const setDisplayName = useCallback((val) => {
    const cleaned = (val || '').trim().slice(0, 25) || resolveDisplayName();
    setDisplayNameState(cleaned);
    localStorage.setItem('capy-username', cleaned);
    localStorage.setItem('capy-display-name', cleaned);
    localStorage.setItem('username', cleaned);
    window.dispatchEvent(new Event('capy-username-updated'));

    const currentAvatar = localStorage.getItem('capy-pfp') || localStorage.getItem('capy-avatar') || null;
    const currentFrame = localStorage.getItem('capy-selected-frame') || null;
    const currentEffect = localStorage.getItem('capy-selected-effect') || null;
    void syncProfileToBackend({
      username: cleaned,
      avatarUrl: currentAvatar,
      frameUrl: currentFrame,
      effectUrl: currentEffect,
      favoritesList: favorites,
      friendsList: friends,
    });
  }, [syncProfileToBackend, favorites, friends]);

  useEffect(() => {
    const syncIdentityFromStorage = () => {
      setDisplayNameState(resolveDisplayName());
      const nextPfp = localStorage.getItem('capy-pfp') || localStorage.getItem('capy-avatar') || '';
      setProfilePic(nextPfp);
      setSelectedFrame(localStorage.getItem('capy-selected-frame') || '');
      setSelectedEffect(localStorage.getItem('capy-selected-effect') || '');
      try {
        const savedFavs = JSON.parse(localStorage.getItem('capy-favs') || '[]');
        if (Array.isArray(savedFavs)) setFavorites(savedFavs);
      } catch {}
    };

    window.addEventListener('capy-username-updated', syncIdentityFromStorage);
    window.addEventListener('capy-pfp-updated', syncIdentityFromStorage);
    window.addEventListener('capy-profile-updated', syncIdentityFromStorage);
    window.addEventListener('storage', syncIdentityFromStorage);

    return () => {
      window.removeEventListener('capy-username-updated', syncIdentityFromStorage);
      window.removeEventListener('capy-pfp-updated', syncIdentityFromStorage);
      window.removeEventListener('capy-profile-updated', syncIdentityFromStorage);
      window.removeEventListener('storage', syncIdentityFromStorage);
    };
  }, []);

  useEffect(() => {
    if (selectedFrame) {
      localStorage.setItem('capy-selected-frame', selectedFrame);
    } else {
      localStorage.removeItem('capy-selected-frame');
    }
  }, [selectedFrame]);

  useEffect(() => {
    if (selectedEffect) {
      localStorage.setItem('capy-selected-effect', selectedEffect);
    } else {
      localStorage.removeItem('capy-selected-effect');
    }
  }, [selectedEffect]);

  const activeIntervals = useRef([]);

  const handleToggleVoice = () => {
    setIsInVoice(prev => !prev);
  };

  useEffect(() => {
    localStorage.setItem('capy-cloak-type', activeCloak);
    if (customUrlCloak && (customUrlCloak.title || customUrlCloak.iconUrl)) {
      setDocumentTabIdentity(
        customUrlCloak.title || DEFAULT_TITLE,
        customUrlCloak.iconUrl || DEFAULT_ICON
      );
      return;
    }
    const config = DISGUISE_CONFIG[activeCloak] || DISGUISE_CONFIG.google;
    applyCloak(config);
  }, [activeCloak, customUrlCloak]);

  useEffect(() => {
    if (!isSoundboardOpen) {
      const audios = document.querySelectorAll('audio');
      audios.forEach(audio => {
        if (audio !== audioRef.current) {
          audio.pause();
          audio.currentTime = 0;
        }
      });
    }
  }, [isSoundboardOpen]);

  const gamesData = useMemo(() => {
    const main = Array.isArray(gamesDataRaw) ? gamesDataRaw : [];
    const gn = Array.isArray(gnMathDataRaw) ? gnMathDataRaw.map(game => ({
      ...game,
      urls: { "GN Math": game.url },
      url: ""
    })) : [];
    return [...main, ...gn];
  }, []);

  const activeGames = useMemo(() => {
    const sourceData = Array.isArray(gamesDataRaw) ? gamesDataRaw : [];
    return sourceData.filter(g => g && !removedGames.includes(String(g.id)));
  }, [removedGames]);

  const audioRef = useRef(null);
  const categoryScrollRef = useRef(null);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [showSettings, setShowSettings] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClearSettings, setConfirmClearSettings] = useState(false);
  const [notification, setNotification] = useState(null);

  const [time, setTime] = useState(new Date());
  const [battery, setBattery] = useState({ level: null, charging: false });

  const unlockAchievement = useCallback((achievementId, metaOrMessage) => {
    if (!achievementId) return;

    const alreadyStored = localStorage.getItem(`achievement_${achievementId}`) === 'true';
    localStorage.setItem(`achievement_${achievementId}`, 'true');

    setAchievements(prev => {
      const safePrev = Array.isArray(prev) ? prev : [];
      if (safePrev.includes(achievementId)) return safePrev;
      return [...safePrev, achievementId];
    });

    if (!alreadyStored) {
      if (typeof metaOrMessage === 'string') {
        setNotification(metaOrMessage);
      } else if (metaOrMessage && typeof metaOrMessage === 'object') {
        const icon = metaOrMessage.icon || (achievementId === 'unemployed_biggie' ? '🍔' : '🏆');
        const title = metaOrMessage.title || (achievementId === 'unemployed_biggie' ? 'Unemployed Biggie' : achievementId);
        setNotification(`${icon} Achievement Unlocked: ${title}`);
      } else if (achievementId === 'unemployed_biggie') {
        setNotification("🍔 Achievement Unlocked: Unemployed Biggie");
      }
    }
  }, []);

  useEffect(() => {
    if (localStorage.getItem('capy_unemployed_biggie_unlocked_v1') === 'true') {
      localStorage.setItem('achievement_unemployed_biggie', 'true');
      setAchievements(prev => (prev.includes('unemployed_biggie') ? prev : [...prev, 'unemployed_biggie']));
    }

    const handleAchievementUpdated = (event) => {
      const { achievementId, newlyUnlocked } = event.detail || {};
      if (achievementId === 'unemployed_biggie') {
        localStorage.setItem('achievement_unemployed_biggie', 'true');
        setAchievements(prev => (prev.includes('unemployed_biggie') ? prev : [...prev, 'unemployed_biggie']));
        if (newlyUnlocked) {
          setNotification("🍔 Achievement Unlocked: Unemployed Biggie");
        }
      }
    };

    window.addEventListener('capy-achievement-updated', handleAchievementUpdated);
    return () => window.removeEventListener('capy-achievement-updated', handleAchievementUpdated);
  }, []);

  const handleTogglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play().catch(err => console.log("Playback prevented:", err));
    }
    setIsPlaying(!isPlaying);
  };

  useEffect(() => {
    if ('getBattery' in navigator) {
      navigator.getBattery().then(bat => {
        const updateBattery = () => {
          setBattery({ level: Math.round(bat.level * 100), charging: bat.charging });
        };
        updateBattery();
        bat.addEventListener('levelchange', updateBattery);
        bat.addEventListener('chargingchange', updateBattery);
      });
    }
  }, []);

  const [disguise, setDisguise] = useState(() => localStorage.getItem('capy-stealth-type') || 'none');
  const [customTitle, setCustomTitle] = useState(() => localStorage.getItem('capy-custom-title') || '');
  const [customIcon, setCustomIcon] = useState(() => localStorage.getItem('capy-custom-icon') || '');

  const [bgEnabled, setBgEnabled] = useState(() => localStorage.getItem('capy-bg-enabled') === 'true');
  const [backgroundImage, setBackgroundImage] = useState(() => localStorage.getItem('capy-bg-image') || '');
  const [backgroundVideo, setBackgroundVideo] = useState(() => localStorage.getItem('capy-bg-video') || '');
  const [bgOpacity, setBgOpacity] = useState(() => Number(localStorage.getItem('capy-bg-opacity')) || 50);
  
  const isHeaderLight = useBackgroundContrast(backgroundImage, bgEnabled);
  
  const [bgMusic, setBgMusic] = useState(() => {
    const isEnabled = localStorage.getItem('capy-bg-enabled') === 'true';
    const savedMusic = localStorage.getItem('capy-bg-music');
    return (isEnabled && savedMusic) ? savedMusic : '';
  });

  const [volume, setVolume] = useState(() => {
    const saved = localStorage.getItem('capy-volume');
    return saved !== null ? Number(saved) : 0.5;
  });

  const [panicUrl, setPanicUrl] = useState(() => localStorage.getItem('capy-panic-url') || 'https://google.com');
  const [panicKey, setPanicKey] = useState(() => localStorage.getItem('capy-panic-key') || '');

  const [recentlyPlayed, setRecentlyPlayed] = useState(() => {
    try {
      const saved = localStorage.getItem('capy-recent');
      return (saved && saved !== "undefined") ? JSON.parse(saved) : [];
    } catch (e) {
      console.error("History error:", e);
      return [];
    }
  });
  
  const [performanceMode, setPerformanceMode] = useState(() => localStorage.getItem('capy-perf-mode') === 'true');
  const [isLightMode, setIsLightMode] = useState(() => localStorage.getItem('capy-light-mode') === 'true');

  const sessionId = useMemo(() => {
    return `${uniqueId}-${Math.random().toString(36).substring(2, 9)}`;
  }, [uniqueId]);

  const getLaunchUrl = useCallback((game) => {
    return game.url || `/stores/${game.id}.html`;
  }, []);

  const handleClearRecent = () => {
    localStorage.removeItem('capy-recent');
    setRecentlyPlayed([]);
    setNotification("Recently Played history cleared!");
  };

  const executeGameLaunch = useCallback((item) => {
    const matchedFood = matchFoodGame(item);
    if (matchedFood) {
      setFoodGamesPlayed(prev => {
        const updated = Array.from(new Set([...prev, matchedFood]));
        localStorage.setItem('capy-unemployed-biggie-games', JSON.stringify(updated));
        return updated;
      });
    }

    const finalUrl = getLaunchUrl(item); 
    if (!finalUrl) return;

    setRecentlyPlayed(prev => {
      const safePrev = Array.isArray(prev) ? prev : [];
      const filtered = safePrev.filter(id => id !== item.id);
      const updated = [item.id, ...filtered].slice(0, 8);
      localStorage.setItem('capy-recent', JSON.stringify(updated));
      return updated;
    });

    const gameUrl = finalUrl;
    const win = window.open('about:blank', '_blank');

    if (win) {
      win.document.write(`
        <html>
          <head>
            <title>DO NOT REFRESH</title>
          </head>
          <body style="margin:0;padding:0;overflow:hidden;background:#000;">
            <iframe 
              src="${gameUrl}" 
              style="width:100vw;height:100vh;border:none;display:block;" 
              allow="fullscreen">
            </iframe>
          </body>
        </html>
      `);
      win.document.close();

      const intervalId = setInterval(() => {
        if (win.closed) {
          clearInterval(intervalId);
        } else {
          setPlaytimes(prev => {
            const id = item.id;
            const updated = { ...prev, [id]: (prev[id] || 0) + 1 };
            localStorage.setItem('capy-playtimes', JSON.stringify(updated));
            return updated;
          });
        }
      }, 1000);
      activeIntervals.current.push(intervalId);
    }
  }, [getLaunchUrl]);

  const launchContent = useCallback((item) => {
    if (!item) return;

    const identifier = `${item.id || ''} ${item.title || ''} ${item.name || ''}`
      .toLowerCase()
      .replace(/[-_]+/g, ' ');
    const compact = identifier.replace(/[^a-z0-9]/g, '');

    const isGta3 =
      /\bgta\s*(3|iii)\b/i.test(identifier) ||
      /\bgrand\s*theft\s*auto\s*(3|iii)\b/i.test(identifier) ||
      compact.includes('gta3') ||
      compact.includes('gtaiii') ||
      compact.includes('grandtheftauto3') ||
      compact.includes('grandtheftautoiii');

    const isGta2 =
      !isGta3 &&
      (/\bgta\s*(2|ii)\b/i.test(identifier) ||
        /\bgrand\s*theft\s*auto\s*(2|ii)\b/i.test(identifier) ||
        /\bgta2\b/i.test(identifier) ||
        /\bgtaii\b/i.test(identifier) ||
        /\bgrandtheftauto2\b/i.test(identifier) ||
        /\bgrandtheftautoii\b/i.test(identifier));

    const isGta =
      !isGta2 &&
      !isGta3 &&
      (/\bgta\b/i.test(identifier) ||
        identifier.includes('grand theft auto') ||
        compact.includes('grandtheftauto'));

    if (isGta2) {
      const accepted = localStorage.getItem('gta2_disclaimer_accepted') === 'true';
      if (!accepted) {
        setPendingGame(item);
        setGta2ModalOpen(true);
        return;
      }
    } else if (isGta3) {
      const accepted = localStorage.getItem('gta3_disclaimer_accepted') === 'true';
      if (!accepted) {
        setPendingGame(item);
        setGta3ModalOpen(true);
        return;
      }
    } else if (isGta) {
      const accepted = localStorage.getItem('gta_disclaimer_accepted') === 'true';
      if (!accepted) {
        setPendingGame(item);
        setGtaModalOpen(true);
        return;
      }
    }

    executeGameLaunch(item);
  }, [executeGameLaunch]);
  
  useEffect(() => {
    return () => {
      activeIntervals.current.forEach(clearInterval);
    };
  }, []);

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  const checkScroll = useCallback(() => {
    if (categoryScrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = categoryScrollRef.current;
      setCanScrollLeft(scrollLeft > 5);
      setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 5);
    }
  }, []);

  const scrollCategories = (direction) => {
    if (categoryScrollRef.current) {
      const scrollAmount = 250;
      categoryScrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth'
      });
      setTimeout(checkScroll, 350);
    }
  };

  const categoriesWithCounts = useMemo(() => {
    const uniqueCats = [...new Set(activeGames.map(g => g?.category).filter(Boolean))];
    const final = [{ name: 'All', count: activeGames.length }];
    
    const activeFavCount = activeGames.filter(g => (favorites || []).includes(String(g?.id))).length;
    if (activeFavCount > 0) {
      final.push({ name: 'Favorites', count: activeFavCount });
    }
    
    uniqueCats.forEach(cat => {
      const count = activeGames.filter(g => g?.category === cat).length;
      final.push({ name: cat, count });
    });
    
    return final;
  }, [activeGames, favorites]);

  useEffect(() => {
    const categoryExists = categoriesWithCounts.some(c => c.name === activeCategory);
    if (!categoryExists) {
      setActiveCategory('All');
    }
  }, [categoriesWithCounts, activeCategory]);

  useEffect(() => {
    checkScroll();
    window.addEventListener('resize', checkScroll);
    return () => window.removeEventListener('resize', checkScroll);
  }, [checkScroll]);

  const effectiveThemeColor = christmasTheme ? CHRISTMAS_RED : theme;

  useEffect(() => {
    const savedTheme = localStorage.getItem('capy-theme') || DEFAULT_COLOR;
    document.documentElement.style.setProperty(
      '--theme',
      readChristmasTheme() ? CHRISTMAS_RED : savedTheme
    );
  }, []);

  useEffect(() => {
    if (isLightMode) {
      document.documentElement.classList.add('light-mode');
    } else {
      document.documentElement.classList.remove('light-mode');
    }
    localStorage.setItem('capy-light-mode', isLightMode);
  }, [isLightMode]);

  useEffect(() => {
    localStorage.setItem('capy-volume', volume.toString());
  }, [volume]);

  useEffect(() => {
    localStorage.setItem('capy-bg-opacity', bgOpacity.toString());
  }, [bgOpacity]);

  useEffect(() => {
    const root = document.documentElement;
    
    if (performanceMode) {
      root.style.setProperty('--glow', '0px');
      if (audioRef.current) {
        audioRef.current.pause();
      }
    } else {
      root.style.setProperty('--glow', `${glowIntensity}px`);
      if (bgMusic && isPlaying && audioRef.current) {
        audioRef.current.play().catch(() => {});
      }
    }
    
    localStorage.setItem('capy-perf-mode', performanceMode);
  }, [performanceMode, glowIntensity, bgMusic, isPlaying]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
      localStorage.setItem('capy-volume', volume.toString());
    }
  }, [volume]);

  useEffect(() => {
    if (audioRef.current && bgMusic) {
      audioRef.current.pause();
      audioRef.current.load();
      
      if (!performanceMode && isPlaying) {
        const playPromise = audioRef.current.play();
        if (playPromise !== undefined) {
          playPromise.catch((err) => console.log("Autoplay check:", err));
        }
      }
    }
  }, [bgMusic, performanceMode, isPlaying]);

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [notification]);
  
  useEffect(() => {
    const startMusic = () => {
      if (audioRef.current && bgMusic && !performanceMode && isPlaying) {
        audioRef.current.play().catch(() => {});
      }
    };
    window.addEventListener('click', startMusic, { once: true });
    return () => window.removeEventListener('click', startMusic);
  }, [bgMusic, performanceMode, isPlaying]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (audioRef.current && bgMusic) {
        if (document.hidden || performanceMode || !isPlaying) {
          audioRef.current.pause();
        } else {
          audioRef.current.play().catch(() => {});
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [bgMusic, performanceMode, isPlaying]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') {
        return;
      }
      if (panicKey && e.key === panicKey) {
        window.location.href = panicUrl.startsWith('http') ? panicUrl : `https://${panicUrl}`;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [panicUrl, panicKey]);

  useEffect(() => {
    let rafId;
    let intervalId;
    let lastPaint = 0;

    setTime(new Date());

    if (performanceMode) {
      intervalId = setInterval(() => setTime(new Date()), 1000);
    } else {
      const tick = (now) => {
        if (now - lastPaint >= 33) {
          lastPaint = now;
          setTime(new Date());
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    if ('getBattery' in navigator) {
      navigator.getBattery().then(bat => {
        const updateBat = () => setBattery({ level: Math.round(bat.level * 100), charging: bat.charging });
        bat.addEventListener('levelchange', updateBat);
        bat.addEventListener('chargingchange', updateBat);
        updateBat();
      });
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (intervalId) clearInterval(intervalId);
    };
  }, [performanceMode]);

  useEffect(() => {
    if (confirmReset) {
      const timeout = setTimeout(() => setConfirmReset(false), 3000);
      return () => clearTimeout(timeout);
    }
  }, [confirmReset]);

  useEffect(() => {
    if (confirmClearSettings) {
      const timeout = setTimeout(() => setConfirmClearSettings(false), 3000);
      return () => clearTimeout(timeout);
    }
  }, [confirmClearSettings]);

  useEffect(() => {
    if (localStorage.getItem('capy_unemployed_biggie_unlocked_v1') === 'true') {
      localStorage.setItem('achievement_unemployed_biggie', 'true');
    }
    const ids = ['first_game', 'marathon', 'collector', 'loyal', 'styler', 'unemployed_biggie'];
    const alreadyEarned = ids.filter(id => localStorage.getItem(`achievement_${id}`) === 'true');
    if (alreadyEarned.length > 0) {
      setAchievements(alreadyEarned);
    }
  }, []);
  
  useEffect(() => {
    const newAchievements = [...(achievements || [])];
    let earnedNew = false;

    const checkAndAdd = (id) => {
      if (!newAchievements.includes(id)) {
        newAchievements.push(id);
        earnedNew = true;
      }
    };

    if (Object.keys(playtimes || {}).length > 0) {
      if (!localStorage.getItem('achievement_first_game')) {
        localStorage.setItem('achievement_first_game', 'true');
        checkAndAdd('first_game');
        setNotification("👑 Achievement Unlocked: The GOAT");
      }
    }

    const totalTime = Object.values(playtimes || {}).reduce((a, b) => a + b, 0);
    if (totalTime >= 3600 && !localStorage.getItem('achievement_marathon')) {
      localStorage.setItem('achievement_marathon', 'true');
      checkAndAdd('marathon');
      setNotification("🫡 Achievement Unlocked: F Student");
    }

    if (favorites.length >= 10 && !localStorage.getItem('achievement_collector')) {
      localStorage.setItem('achievement_collector', 'true');
      checkAndAdd('collector');
      setNotification("⭐ Achievement Unlocked: The Collector!");
    }

    if (themeChangeCount >= 5 && !localStorage.getItem('achievement_styler')) {
      localStorage.setItem('achievement_styler', 'true');
      checkAndAdd('styler');
      setNotification("🎨 Achievement Unlocked: The Artist");
    }

    const hasLoyal = Object.values(playtimes || {}).some(time => time >= 1800);
    if (hasLoyal && !localStorage.getItem('achievement_loyal')) {
      localStorage.setItem('achievement_loyal', 'true');
      checkAndAdd('loyal');
      setNotification("🎮 Achievement Unlocked: D Student");
    }

    const playedSet = new Set(foodGamesPlayed);
    const hasPlayedAllFoodGames = UNEMPLOYED_BIGGIE_GAMES.every(game => playedSet.has(game));
    if ((hasPlayedAllFoodGames || localStorage.getItem('capy_unemployed_biggie_unlocked_v1') === 'true') && !localStorage.getItem('achievement_unemployed_biggie')) {
      localStorage.setItem('achievement_unemployed_biggie', 'true');
      checkAndAdd('unemployed_biggie');
      setNotification("🍔 Achievement Unlocked: Unemployed Biggie");
    }

    if (earnedNew || newAchievements.length !== (achievements?.length || 0)) {
      setAchievements(newAchievements);
    }
  }, [playtimes, favorites, themeChangeCount, foodGamesPlayed, achievements]);

  const earnedAchievementIds = useMemo(() => {
    const ids = ['first_game', 'marathon', 'collector', 'loyal', 'styler', 'unemployed_biggie'];
    const fromStorage = ids.filter(id => localStorage.getItem(`achievement_${id}`) === 'true');
    return Array.from(new Set([...(achievements || []), ...fromStorage]));
  }, [achievements]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void syncProfileToBackend({
        username: displayName,
        avatarUrl: profilePic || null,
        frameUrl: selectedFrame || null,
        effectUrl: selectedEffect || null,
        favoritesList: favorites,
        friendsList: friends,
        achievementsList: earnedAchievementIds,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [earnedAchievementIds, displayName, profilePic, selectedFrame, selectedEffect, favorites, friends, syncProfileToBackend]);

  const handleBackgroundUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result;
        setBgEnabled(true);
        localStorage.setItem('capy-bg-enabled', 'true');
        if (file.type.startsWith('video/')) {
          setBackgroundVideo(base64String);
          setBackgroundImage('');
          localStorage.setItem('capy-bg-video', base64String);
          localStorage.removeItem('capy-bg-image');
        } else {
          setBackgroundImage(base64String);
          setBackgroundVideo('');
          localStorage.setItem('capy-bg-image', base64String);
          localStorage.removeItem('capy-bg-video');
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleResetBackground = () => {
    setBackgroundImage('');
    setBackgroundVideo('');
    setBgEnabled(false);
    localStorage.removeItem('capy-bg-image');
    localStorage.removeItem('capy-bg-video');
    localStorage.setItem('capy-bg-enabled', 'false');
  };

  const handleAudioUpload = (e) => {
    if (e && e.presetUrl) {
      setBgMusic(e.presetUrl);
      setBgEnabled(true); 
      setIsPlaying(true);
      localStorage.setItem('capy-bg-music', e.presetUrl);
      if (audioRef.current && !performanceMode) {
        audioRef.current.load();
        audioRef.current.play().catch(err => console.log("Playback prevented:", err));
      }
      return;
    }

    if (e.target && e.target.files) {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
          const audioData = event.target.result;
          setBgMusic(audioData);
          setBgEnabled(true);
          setIsPlaying(true);
          localStorage.setItem('capy-bg-music', audioData);
          if (audioRef.current && !performanceMode) {
            audioRef.current.load();
            audioRef.current.play().catch(err => console.log("Playback prevented:", err));
          }
        };
        reader.readAsDataURL(file);
      }
    }
  };

  const handleResetMusic = () => {
    setBgMusic('');
    setBgEnabled(false); 
    setIsPlaying(false);
    localStorage.removeItem('capy-bg-music');
    localStorage.setItem('capy-bg-enabled', 'false');
    
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const handlePfpUpload = (e) => {
    const file = e?.target?.files?.[0] || e?.file;
    if (!file) return;

    const applyAvatar = async (newPfp) => {
      setProfilePic(newPfp);
      localStorage.setItem('capy-pfp', newPfp);
      localStorage.setItem('capy-avatar', newPfp);

      const myId = localStorage.getItem('capy-uid') || uniqueId;
      if (myId) {
        await supabase
          .from('messages')
          .update({ avatar_url: newPfp })
          .eq('user_id', myId);
      }

      await syncProfileToBackend({
        username: displayName,
        avatarUrl: newPfp,
        frameUrl: selectedFrame || null,
        effectUrl: selectedEffect || null,
        favoritesList: favorites,
        friendsList: friends,
      });

      window.dispatchEvent(new Event('capy-pfp-updated'));
      window.dispatchEvent(new Event('capy-profile-updated'));
    };

    if (typeof file === 'string') {
      void applyAvatar(file);
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        void applyAvatar(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleResetPfp = async () => {
    setProfilePic('');
    localStorage.removeItem('capy-pfp');
    localStorage.removeItem('capy-avatar');

    const myId = localStorage.getItem('capy-uid') || uniqueId;
    if (myId) {
      await supabase
        .from('messages')
        .update({ avatar_url: null })
        .eq('user_id', myId);
    }

    await syncProfileToBackend({
      username: displayName,
      avatarUrl: null,
      frameUrl: selectedFrame || null,
      effectUrl: selectedEffect || null,
      favoritesList: favorites,
      friendsList: friends,
    });

    window.dispatchEvent(new Event('capy-pfp-updated'));
    window.dispatchEvent(new Event('capy-profile-updated'));
  };
  
  const toggleFavorite = useCallback((id) => {
    const stringId = String(id);
    setFavorites((prev) => {
      const isRemoving = prev.includes(stringId);
      const newFavs = isRemoving
        ? prev.filter((favId) => favId !== stringId)
        : [...prev, stringId];

      localStorage.setItem('capy-favs', JSON.stringify(newFavs));
      void syncProfileToBackend({
        username: displayName,
        avatarUrl: profilePic || null,
        frameUrl: selectedFrame || null,
        effectUrl: selectedEffect || null,
        favoritesList: newFavs,
        friendsList: friends,
      });
      return newFavs;
    });
  }, [displayName, profilePic, selectedFrame, selectedEffect, friends, syncProfileToBackend]);

  const handleRemoveGame = (id) => {
    const stringId = String(id);
    setRemovedGames(prev => {
      const updated = [...prev, stringId];
      localStorage.setItem('capy-removed-games', JSON.stringify(updated));
      return updated;
    });
    setNotification("Game removed!");
  };

  const applyTheme = (t) => {
    const activeColor = christmasTheme ? CHRISTMAS_RED : t.color;
    document.documentElement.style.setProperty('--theme', activeColor);
    setTheme(t.color);
    setGlowIntensity(t.glow);
    localStorage.setItem('capy-theme', t.color);
    localStorage.setItem('capy-glow', t.glow);

    setThemeChangeCount(prev => {
      const next = prev + 1;
      localStorage.setItem('capy-theme-changes', next);
      return next;
    });
    
    if (!performanceMode) {
      updateThemeVariables(activeColor, t.glow);
    }
  };

  const handleReset = () => {
    if (confirmReset) {
      localStorage.clear();
      window.location.reload();
    } else {
      setConfirmReset(true);
      setNotification("Warning: This will delete ALL customization, favorites, friends, and stats!");
    }
  };

  const handleClearSettings = () => {
    if (confirmClearSettings) {
      const settingsKeys = [
        'capy-theme', 'capy-glow', 'capy-stealth-type', 
        'capy-custom-title', 'capy-custom-icon', 'capy-bg-image', 
        'capy-bg-video', 'capy-bg-opacity', 'capy-bg-music', 
        'capy-volume', 'capy-panic-url', 'capy-panic-key', 'capy-perf-mode',
        'capy-bg-enabled', 'capy-recent', 'capy-pfp', 'capy-light-mode', 'capy-achievements', 'capy-theme-changes', 'capy-removed-games',
        'capy-selected-frame', 'capy-selected-effect', 'capy-unemployed-biggie-games',
        CARD_DENSITY_STORAGE_KEY,
        CHRISTMAS_SNOW_STORAGE_KEY,
        SOUNDBOARD_BOOST_STORAGE_KEY,
        PERF_HUD_STORAGE_KEY,
        CUSTOM_CLOAK_STORAGE_KEY
      ];
      settingsKeys.forEach(key => localStorage.removeItem(key));
      window.location.reload();
    } else {
      setConfirmClearSettings(true);
      setNotification("Warning: This will reset all your settings to default!");
    }
  };

  const currentIdentity = useMemo(() => {
    if (customUrlCloak && (customUrlCloak.title || customUrlCloak.iconUrl)) {
      return {
        title: customUrlCloak.title || DEFAULT_TITLE,
        icon: customUrlCloak.iconUrl || DEFAULT_ICON,
      };
    }
    if (disguise !== 'none') return DISGUISE_CONFIG[disguise] || DISGUISE_CONFIG.none;
    return { title: customTitle || DEFAULT_TITLE, icon: customIcon || DEFAULT_ICON };
  }, [customUrlCloak, disguise, customTitle, customIcon]);

  useEffect(() => {
    setDocumentTabIdentity(currentIdentity.title, currentIdentity.icon);
  }, [currentIdentity]);

  const filteredGames = useMemo(() => {
    const q = (searchQuery || "").toLowerCase();

    return activeGames.filter(g => {
      const matchesSearch = g?.title?.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (activeCategory === 'Favorites') {
        return (favorites || []).includes(String(g?.id));
      }
      return activeCategory === 'All' || g?.category === activeCategory;
    });
  }, [searchQuery, activeCategory, favorites, activeGames]);

  const recentLimit = cardDensity === 'compact' ? 8 : 4;
  
  const recentGamesData = useMemo(() => {
    if (!recentlyPlayed || !Array.isArray(recentlyPlayed)) return [];
    return recentlyPlayed
      .map(id => {
        const allPossibleGames = [...(gamesDataRaw || []), ...(gnMathDataRaw || [])];
        return allPossibleGames.find(g => String(g.id) === String(id));
      })
      .filter(g => {
        if (!g) return false;
        return !removedGames.includes(String(g.id));
      })
      .slice(0, recentLimit); 
  }, [recentlyPlayed, removedGames, recentLimit]);

  const currentFriend = useMemo(() => {
    if (!selectedFriendId || selectedFriendId === 'me') return null;
    const friend = friends.find(f => f.code === selectedFriendId || f.id === selectedFriendId);
    if (!friend) return null;

    const remoteByCode = friend.code ? remoteFriendProfiles[friend.code] : null;
    const remoteById = friend.id ? remoteFriendProfiles[friend.id] : null;
    const remote = {
      ...(remoteById || {}),
      ...(remoteByCode || {}),
      favorites:
        (Array.isArray(remoteByCode?.favorites) && remoteByCode.favorites.length > 0)
          ? remoteByCode.favorites
          : (remoteById?.favorites || []),
      achievements:
        (Array.isArray(remoteByCode?.achievements) && remoteByCode.achievements.length > 0)
          ? remoteByCode.achievements
          : (remoteById?.achievements || []),
      playtimes:
        (remoteByCode?.playtimes && Object.keys(remoteByCode.playtimes).length > 0)
          ? remoteByCode.playtimes
          : (remoteById?.playtimes || {}),
    };
    const decoded = String(friend.code || '').startsWith('CAPY1-')
      ? null
      : safeDecode(friend.code);

    const remoteFavs = Array.isArray(remote?.favorites) ? remote.favorites.map(String) : null;
    const remoteFriends = Array.isArray(remote?.friends)
      ? dedupeFriendsList(remote.friends, safeDecode)
      : null;

    return {
      ...friend,
      friends: dedupeFriendsList(remoteFriends ?? friend.friends ?? [], safeDecode),
      decoded: {
        n: remote?.username || friend.name || decoded?.n || 'Capy Friend',
        id: remote?.user_id || friend.id || decoded?.id || friend.code,
        f: remoteFavs ?? decoded?.f ?? [],
        t: remote?.playtimes || decoded?.t || {},
        p: remote?.avatar_url ?? friend.avatar ?? decoded?.p ?? '',
        a: remote?.achievements || decoded?.a || [],
        frame: remote?.frame_url || '',
        effect: remote?.effect_url || '',
      },
    };
  }, [friends, selectedFriendId, remoteFriendProfiles, safeDecode]);

  const gamesGridClass =
    cardDensity === 'compact'
      ? 'grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3'
      : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 lg:gap-8';

  const dedupedFriends = useMemo(() => dedupeFriendsList(friends, safeDecode), [friends, safeDecode]);

  return (
    <div
      data-disclaimer-sync={disclaimerTick}
      className={`min-h-screen pb-20 antialiased relative ${performanceMode ? '' : 'transition-all'} ${isLightMode ? 'light-mode text-zinc-900' : 'text-zinc-100'}`} 
      style={{ 
        '--theme': effectiveThemeColor, 
        '--glow': `${performanceMode ? 0 : glowIntensity}px`
      }}
    >
      {/* Intro Overlay iframe */}
      {showIntro && (
        <div className="fixed inset-0 z-[99999] bg-[#050608]">
          <iframe 
            src="/intro.html" 
            title="Capybara Science Intro"
            className="w-full h-full border-none"
          />
        </div>
      )}

      {notification && (
        <div className="fixed bottom-24 md:bottom-40 left-1/2 -translate-x-1/2 z-[300] w-[calc(100vw-2rem)] max-w-md md:w-auto md:max-w-none animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="bg-zinc-900 border border-[var(--theme)]/50 px-6 py-3 rounded-2xl shadow-[0_0_30px_rgba(0,0,0,0.5)] flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-[var(--theme)]" />
            <span className="text-xs font-black uppercase tracking-tight text-white">{notification}</span>
          </div>
        </div>
      )}

      {bgEnabled && !performanceMode && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden" style={{ opacity: bgOpacity / 100 }}>
          {backgroundVideo ? (
            <video key={backgroundVideo} autoPlay muted loop playsInline className="w-full h-full object-cover">
              <source src={backgroundVideo} />
            </video>
          ) : backgroundImage ? (
            <div className="w-full h-full bg-cover bg-center" style={{ backgroundImage: `url(${backgroundImage})` }} />
          ) : null}
        </div>
      )}

      <ChristmasSnow active={christmasTheme && christmasSnowEnabled} performanceMode={performanceMode} />

      {bgMusic && (
        <audio 
          key={bgMusic} 
          ref={audioRef}
          src={bgMusic} 
          loop 
          autoPlay={isPlaying && !performanceMode}
          onLoadedData={(e) => {
            e.target.volume = volume; 
            if (!isPlaying || performanceMode) {
              e.target.pause();
            }
          }}
        />
      )}

      {/* Voice Call Room Full Screen Overlay */}
      {isInVoice && (
        <div className="fixed inset-0 z-[99999] bg-[#0b0e14] flex flex-col animate-in fade-in duration-300">
          <VoiceRoom 
            channelName="Voice Room" 
            currentUser={{
              id: sessionId,       
              userId: uniqueId,    
              name: displayName,
              avatar: profilePic
            }}
            onLeave={() => setIsInVoice(false)} 
          />
        </div>
      )}

      {isChatOpen ? (
        <div className="fixed inset-0 z-[9999] bg-[#0a0a0a] flex flex-col p-2 md:p-4 animate-in fade-in duration-300" style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))', paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
          <button 
            onClick={() => setIsChatOpen(false)}
            className="absolute top-3 right-3 md:top-6 md:right-6 p-2 bg-white/15 hover:bg-white/25 rounded-full z-[10000] transition-transform active:scale-95 text-white touch-manipulation"
          >
            <X className="w-6 h-6 md:w-8 md:h-8" />
          </button>
          <div className="flex-1 w-full max-w-5xl mx-auto flex items-center justify-center min-h-0">
            <div className="w-full h-[calc(100dvh-4.5rem)] md:h-[85vh]">
               <ChatCard 
                 isLightMode={isLightMode} 
                 gamesData={gamesData}
                 ownPfp={profilePic}
                 myAchievements={earnedAchievementIds}
                 userFavs={favorites}
                 userTimes={playtimes}
                 isInVoice={isInVoice}
                 onToggleVoice={handleToggleVoice}
                 displayName={displayName}
               />
            </div>
          </div>
        </div>
      ) : (
        <>
          <Header 
            searchQuery={searchQuery} 
            setSearchQuery={setSearchQuery}
            time={time}
            battery={battery}
            profilePic={profilePic}
            setShowSettings={setShowSettings}
            DEFAULT_ICON={CAPY_LOGO}
            theme={effectiveThemeColor} 
            onViewProfile={() => setSelectedFriendId('me')} 
            onRandomGame={() => {
              const playable = (filteredGames || []).filter(g => !['request', 'report', 'blooket-cheats', 'html-viewer'].includes(g?.id));
              if (playable.length > 0) {
                launchContent(playable[Math.floor(Math.random() * playable.length)]);
              }
            }}
            isChatOpen={isChatOpen}
            setIsChatOpen={setIsChatOpen}
            setShowSoundboard={setIsSoundboardOpen}
            isSoundboardOpen={isSoundboardOpen}
            isMusicOpen={isMusicOpen}
            setShowMusic={setIsMusicOpen}
            isHeaderLight={isHeaderLight}
            isLightMode={isLightMode}
            currentUserId={uniqueId}
            activeChannel="global"
          />

          <div className="px-4 pt-3 pb-1 overflow-hidden sticky top-16 z-40 bg-transparent transition-colors group relative">
            <div className="max-w-7xl mx-auto relative flex items-center">
              {canScrollLeft && (
                <div className="absolute left-0 z-50 flex items-center pr-12 h-full bg-transparent pointer-events-none">
                  <button
                    onClick={() => scrollCategories('left')}
                    aria-label="Scroll categories left"
                    className="p-1.5 bg-[var(--theme)] rounded-full shadow-lg transition-all hover:scale-110 active:scale-95 border border-white/20 pointer-events-auto"
                  >
                    <ChevronLeft className="w-4 h-4 text-black" />
                  </button>
                </div>
              )}

              <div
                ref={categoryScrollRef}
                onScroll={checkScroll}
                className="flex gap-2 overflow-x-auto pb-2 pr-10 md:pr-2 no-scrollbar scroll-smooth px-2 w-full"
              >
                {categoriesWithCounts.map(cat => (
                  <button
                    key={cat.name}
                    onClick={() => setActiveCategory(cat.name)}
                    aria-current={activeCategory === cat.name ? 'page' : undefined}
                    className={`px-4 py-2 rounded-full text-xs font-black uppercase border shrink-0 transition-all ${
                      activeCategory === cat.name
                        ? 'bg-[var(--theme)] border-[var(--theme)] text-black'
                        : isLightMode || isHeaderLight
                          ? 'bg-zinc-100/90 border-zinc-200 text-zinc-800 hover:bg-zinc-200'
                          : 'bg-zinc-900/90 border-white/20 text-white hover:bg-zinc-800'
                    }`}
                  >
                    {cat.name} <span className={`ml-1 ${activeCategory === cat.name ? 'opacity-90' : 'opacity-70'}`}>{cat.count}</span>
                  </button>
                ))}
              </div>

              {canScrollRight && (
                <div className="absolute right-0 md:-right-9 z-50 flex items-center pl-8 md:pl-12 h-full bg-transparent pointer-events-none">
                  <button 
                    onClick={() => scrollCategories('right')}
                    aria-label="Scroll categories right"
                    className="p-1.5 bg-[var(--theme)] rounded-full shadow-lg transition-all hover:scale-110 active:scale-95 border border-white/20 pointer-events-auto"
                  >
                    <ChevronRight className="w-4 h-4 text-black" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <main className="max-w-7xl mx-auto px-4 mt-8 space-y-12 relative z-10">
            <h1 className="sr-only text-black bg-white">Capybara Science</h1>
            
            {recentGamesData.length > 0 && activeCategory === 'All' && !searchQuery && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className={`flex items-center gap-2 text-xs font-black uppercase tracking-widest drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] ${isHeaderLight && !isLightMode ? 'text-zinc-900' : 'text-white'}`}>
                    <History className="w-3.5 h-3.5 text-[var(--theme)]" />
                    Recently On
                  </div>
                  <button 
                    onClick={handleClearRecent}
                    className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 hover:text-white bg-white/5 hover:bg-white/10 px-2.5 py-1 rounded-md transition-all border border-white/10 active:scale-95"
                  >
                    Clear History
                  </button>
                </div>
                 <div className={gamesGridClass}>
                  {recentGamesData.map(game => (
                    <GameCard 
                      key={`recent-${game.id}`} 
                      game={game} 
                      onLaunch={launchContent} 
                      onAchievementUnlock={unlockAchievement}
                      playtime={formatPlaytime(playtimes[game.id])}
                      isFavorite={favorites.includes(String(game.id))}
                      onToggleFavorite={() => toggleFavorite(game.id)}
                      onRemoveGame={() => handleRemoveGame(game.id)}
                      performanceMode={performanceMode}
                      cardDensity={cardDensity}
                    />
                  ))}
                </div>
              </section>
            )}

            <section className={gamesGridClass}>
              {filteredGames.map(game => (
                <GameCard 
                  key={game.id} 
                  game={game} 
                  onLaunch={launchContent} 
                  onAchievementUnlock={unlockAchievement}
                  playtime={formatPlaytime(playtimes[game.id])}
                  isFavorite={favorites.includes(String(game.id))} 
                  onToggleFavorite={() => toggleFavorite(game.id)}
                  onRemoveGame={() => handleRemoveGame(game.id)}
                  performanceMode={performanceMode}
                  cardDensity={cardDensity}
                />
              ))}
            </section>
          </main>
        </>
      )}

      {isSoundboardOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <SoundboardCard 
            isLightMode={isLightMode} 
            onClose={() => setIsSoundboardOpen(false)} 
            currentUserId={uniqueId}
          />
        </div>
      )}

      <MusicModal
        isOpen={isMusicOpen}
        onClose={() => setIsMusicOpen(false)}
        isLightMode={isLightMode}
      />

      <FriendViewModal
        friend={selectedFriendId === 'me' ? {
          id: localStorage.getItem('capy-uid') || uniqueId,
          code: friendCode,
          name: displayName,
          favs: favorites,
          times: playtimes,
          achievements: earnedAchievementIds,
          friends,
        } : currentFriend}
        gamesData={gamesData}
        ownPfp={profilePic}
        isOwnProfile={selectedFriendId === 'me'}
        onClose={() => setSelectedFriendId(null)}
        myAchievements={earnedAchievementIds}
      />

      <GTADisclaimerModal
        isOpen={gtaModalOpen}
        onClose={() => {
          setGtaModalOpen(false);
          setPendingGame(null);
        }}
        onConfirm={() => {
          const gameToLaunch = pendingGame;
          setGtaModalOpen(false);
          setPendingGame(null);
          if (gameToLaunch) executeGameLaunch(gameToLaunch);
        }}
      />

      <GTA2DisclaimerModal
        isOpen={gta2ModalOpen}
        onClose={() => {
          setGta2ModalOpen(false);
          setPendingGame(null);
        }}
        onConfirm={() => {
          const gameToLaunch = pendingGame;
          setGta2ModalOpen(false);
          setPendingGame(null);
          if (gameToLaunch) executeGameLaunch(gameToLaunch);
        }}
      />

      <GTA3DisclaimerModal
        isOpen={gta3ModalOpen}
        onClose={() => {
          setGta3ModalOpen(false);
          setPendingGame(null);
        }}
        onConfirm={() => {
          const gameToLaunch = pendingGame;
          setGta3ModalOpen(false);
          setPendingGame(null);
          if (gameToLaunch) executeGameLaunch(gameToLaunch);
        }}
      />
      
      <SettingsModal 
        show={showSettings} 
        onClose={() => setShowSettings(false)}
        christmasTheme={christmasTheme}
        onToggleChristmasTheme={onToggleChristmasTheme}
        christmasSnowEnabled={christmasSnowEnabled}
        onToggleChristmasSnow={onToggleChristmasSnow}
        cardDensity={cardDensity}
        setCardDensity={updateCardDensity}
        tracklist={tracklist} 
        performanceMode={performanceMode}
        setPerformanceMode={(val) => { 
          setPerformanceMode(val); 
          localStorage.setItem('capy-perf-mode', val);
        }}
        onViewOwnProfile={() => {
          setShowSettings(false);
          setSelectedFriendId('me');
        }}
        themes={THEMES}
        applyTheme={applyTheme}
        panicKey={panicKey}
        setPanicKey={(val) => { setPanicKey(val); localStorage.setItem('capy-panic-key', val); }}
        panicUrl={panicUrl}
        setPanicUrl={(val) => { setPanicUrl(val); localStorage.setItem('capy-panic-url', val); }}
        handleBackgroundUpload={handleBackgroundUpload}
        handleResetBackground={handleResetBackground}
        handleAudioUpload={handleAudioUpload}
        handleResetMusic={handleResetMusic}
        profilePic={profilePic}
        handlePfpUpload={handlePfpUpload}
        handleResetPfp={handleResetPfp}
        handleClearSettings={handleClearSettings}
        handleReset={handleReset}
        confirmReset={confirmReset}
        confirmClearSettings={confirmClearSettings}
        bgMusic={bgMusic}
        bgEnabled={bgEnabled}
        volume={volume}
        setVolume={setVolume}
        bgOpacity={bgOpacity}
        setBgOpacity={setBgOpacity}
        displayName={displayName}
        setDisplayName={(val) => {
          const nameExists = friends.some(f => f.name.toLowerCase() === val.trim().toLowerCase());
          if (nameExists) {
            alert("Name is already taken by a friend!");
            return;
          }
          setDisplayName(val);
        }}
        friendCode={friendCode}
        fullSyncCode={fullSyncCode}
        onImportSync={(code) => {
          const decoded = safeDecode(code);
          if (decoded && decoded.n) {
            setDisplayName(decoded.n);
            if (decoded.p) {
              setProfilePic(decoded.p);
              localStorage.setItem('capy-pfp', decoded.p);
            }
            if (decoded.t) {
              setTheme(decoded.t);
              localStorage.setItem('capy-theme', decoded.t);
            }
            if (decoded.g) {
              setGlowIntensity(decoded.g);
              localStorage.setItem('capy-glow', decoded.g);
            }
            setNotification("Profile Synced Successfully!");
            setTimeout(() => window.location.reload(), 1000);
          } else {
            alert("Invalid Sync Code!");
          }
        }}
        friends={dedupedFriends}
        isSyncing={isSyncing}
        onSyncFriends={async () => {
          setIsSyncing(true);
          await pullMyServerFriends({ notify: true });
          setIsSyncing(false);
        }}
        disguise={disguise}
        setDisguise={(val) => { setDisguise(val); localStorage.setItem('capy-stealth-type', val); }}
        customTitle={customTitle}
        setCustomTitle={(val) => { setCustomTitle(val); localStorage.setItem('capy-custom-title', val); }}
        customIcon={customIcon}
        setCustomIcon={(val) => { setCustomIcon(val); localStorage.setItem('capy-custom-icon', val); }}
        isLightMode={isLightMode}
        setIsLightMode={setIsLightMode}
        onAddFriend={async (input) => {
          const isObj = input && typeof input === 'object';
          const code = String(isObj ? input.code : input || '').trim();

          if (!code) {
            alert("Invalid Friend Code!");
            return;
          }

          let name = '';
          let friendId = '';

          if (code.startsWith('CAPY1-')) {
            name = String(isObj ? input.name : '').trim() || 'Capy Friend';
            friendId = String(isObj ? input.id : '').trim() || code;
          } else {
            const decodedData = safeDecode(code);
            if (!decodedData || !decodedData.id) {
              alert("Invalid Friend Code!");
              return;
            }
            name = String(decodedData.n || '').trim() || 'Capy Friend';
            friendId = decodedData.id;
          }

          if (name.toLowerCase() === displayName.toLowerCase()) {
            alert("You cannot add yourself!");
            return;
          }

          const removedSet = readRemovedFriendsSet();
          removedSet.delete(String(code));
          if (friendId) removedSet.delete(String(friendId));
          writeRemovedFriendsSet(removedSet);

          const norm = (v) => String(v || '').trim().toLowerCase();
          const targetKeys = new Set([norm(code), norm(friendId)].filter(Boolean));
          const existingMatch = friends.find((f) => {
            const existingData = !String(f.code || '').startsWith('CAPY1-') ? safeDecode(f.code) : null;
            return (
              targetKeys.has(norm(f.code)) ||
              targetKeys.has(norm(f.id)) ||
              (existingData?.id && targetKeys.has(norm(existingData.id)))
            );
          });

          const otherFriends = friends.filter((f) => {
            const existingData = !String(f.code || '').startsWith('CAPY1-') ? safeDecode(f.code) : null;
            return !(
              targetKeys.has(norm(f.code)) ||
              targetKeys.has(norm(f.id)) ||
              (existingData?.id && targetKeys.has(norm(existingData.id)))
            );
          });

          const mergedFriend = {
            name: name || existingMatch?.name || 'Capy Friend',
            code: code || existingMatch?.code || friendId,
            id: friendId || existingMatch?.id || code,
            avatar: existingMatch?.avatar || '',
          };
          const updatedFriends = dedupeFriendsList([...otherFriends, mergedFriend], safeDecode);
          setFriends(updatedFriends);
          localStorage.setItem('capy-friends', JSON.stringify(updatedFriends));
          setNotification(`Added ${mergedFriend.name}!`);

          const actorUid = localStorage.getItem('capy-uid') || uniqueId;

          try {
            const res = await fetch(FRIENDS_ADD_API_URL, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                actor_code: friendCode,
                actor_user_id: actorUid,
                actor_unique_id: uniqueId,
                actor_name: displayName,
                target_code: code,
                target_user_id: friendId,
                target_unique_id: friendId,
                target_name: name,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data?.error) {
              console.error('[App] friends/add failed:', res.status, data);
              setNotification(`Friend sync failed (${res.status})`);
              return;
            }
            const resolvedActorId = String(data?.actor_user_id || '').trim();
            const resolvedTargetId = String(data?.target_user_id || '').trim();
            if (resolvedActorId && !localStorage.getItem('capy-uid')) {
              localStorage.setItem('capy-uid', resolvedActorId);
            }
            const friendsWithResolvedTarget = resolvedTargetId
              ? dedupeFriendsList(
                  updatedFriends.map((f) =>
                    f.code === mergedFriend.code || f.id === mergedFriend.id
                      ? { ...f, id: resolvedTargetId }
                      : f
                  ),
                  safeDecode
                )
              : updatedFriends;
            setFriends(friendsWithResolvedTarget);
            localStorage.setItem('capy-friends', JSON.stringify(friendsWithResolvedTarget));
            await syncProfileToBackend({
              username: displayName,
              avatarUrl: profilePic || null,
              frameUrl: selectedFrame || null,
              effectUrl: selectedEffect || null,
              favoritesList: favorites,
              friendsList: friendsWithResolvedTarget,
            });
            await pullMyServerFriends();
          } catch (err) {
            console.error('[App] friends/add network error:', err);
            setNotification('Friend sync failed (network error)');
          }
        }}
        onRemoveFriend={async (code) => {
          const target = friends.find((f) => f.code === code || f.id === code);
          const newFriends = friends.filter((f) => f.code !== code && f.id !== code);

          setFriends(newFriends);
          localStorage.setItem('capy-friends', JSON.stringify(newFriends));

          const removedSet = readRemovedFriendsSet();
          // Only tombstone the specific clicked identifier, NOT both id & code of a friend,
          // so removing one duplicate/entry doesn't wipe out re-adds or other entries.
          if (code) removedSet.add(String(code));
          writeRemovedFriendsSet(removedSet);

          await syncProfileToBackend({
            username: displayName,
            avatarUrl: profilePic || null,
            frameUrl: selectedFrame || null,
            effectUrl: selectedEffect || null,
            favoritesList: favorites,
            friendsList: newFriends,
          });

          const myUserId = localStorage.getItem('capy-uid') || uniqueId || '';
          try {
            await fetch(FRIENDS_REMOVE_API_URL, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                actor_user_id: myUserId,
                actor_code: friendCode,
                target_code: code,
                target_user_id: target?.id || code,
              }),
            });
          } catch {}
        }}
        onViewFriend={(friend) => {
          void fetchFriendProfile(friend);
          setSelectedFriendId(null);
          setTimeout(() => setSelectedFriendId(friend.code || friend.id), 10);
        }}
        onRefreshFriend={async (code) => {
          setIsSyncing(true);
          const friend = friends.find((f) => f.code === code || f.id === code);
          if (friend) {
            await fetchFriendProfile(friend);
          }
          if (selectedFriendId === code) {
            setSelectedFriendId(null);
            setTimeout(() => setSelectedFriendId(code), 50);
          }
          setIsSyncing(false);
          setNotification("Friend view refreshed!");
        }}
        myAchievements={earnedAchievementIds}
        activeCloak={activeCloak}
        setActiveCloak={setActiveCloak}
        isPlaying={isPlaying}
        onTogglePlay={handleTogglePlay}
        selectedFrame={selectedFrame}
        setSelectedFrame={setSelectedFrame}
        selectedEffect={selectedEffect}
        setSelectedEffect={setSelectedEffect}
        selectedFont={selectedFont}
        setSelectedFont={setSelectedFont}
      />

      <footer className={`mt-10 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:pb-6 text-center text-xs border-t border-white/5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] ${isHeaderLight && !isLightMode ? 'text-zinc-700' : 'text-zinc-300'}`}>
        <p>&copy; 2026 Capybara Science. All rights reserved.</p>
      </footer>
    </div>
  );
}

// --- 404 NOT FOUND COMPONENT ---
function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 text-center bg-zinc-950 text-white font-sans">
      <h1 className="text-6xl font-black text-[var(--theme,#38bdf8)] mb-2">404</h1>
      <h2 className="text-xl font-bold uppercase tracking-wide mb-2">Page Not Found</h2>
      <p className="text-zinc-400 text-sm max-w-sm mb-6">
        you prob changed the url, and now you are here lol
      </p>
      <Link 
        to="/" 
        className="px-6 py-3 bg-[var(--theme,#38bdf8)] text-black font-black uppercase text-xs rounded-full shadow-lg hover:opacity-90 transition-all active:scale-95"
      >
        Return to Dashboard
      </Link>
    </div>
  );
}

// --- APP ENTRY ROUTER ---
export default function App() {
  const [christmasTheme, setChristmasThemeState] = useState(() => readChristmasTheme());
  const [christmasSnowEnabled, setChristmasSnowEnabledState] = useState(() => readSavedChristmasSnow());
  const [showPerfHud, setShowPerfHud] = useState(() => {
    try {
      return localStorage.getItem(PERF_HUD_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const syncCursor = () => {
      applyCustomCursor(readCustomCursor(), readCustomCursorHotspot());
    };
    syncCursor();
    window.addEventListener('capy-cursor-updated', syncCursor);
    window.addEventListener('storage', syncCursor);
    return () => {
      window.removeEventListener('capy-cursor-updated', syncCursor);
      window.removeEventListener('storage', syncCursor);
    };
  }, []);

  useEffect(() => {
    applyChristmasThemeDom(christmasTheme);
  }, [christmasTheme]);

  useEffect(() => {
    const checkCutoff = () => {
      if (isPastChristmasCutoff() && christmasTheme) {
        const savedColor = localStorage.getItem('capy-theme') || DEFAULT_COLOR;
        const nextState = setChristmasTheme(false, savedColor);
        setChristmasThemeState(nextState);
      }
    };

    checkCutoff();
    const interval = setInterval(checkCutoff, 60 * 1000);
    return () => clearInterval(interval);
  }, [christmasTheme]);

  useEffect(() => {
    const syncChristmas = (e) => {
      if (typeof e.detail?.enabled === 'boolean') {
        setChristmasThemeState(e.detail.enabled);
      } else {
        setChristmasThemeState(readChristmasTheme());
      }
    };
    window.addEventListener(CHRISTMAS_THEME_EVENT, syncChristmas);
    window.addEventListener('storage', syncChristmas);
    return () => {
      window.removeEventListener(CHRISTMAS_THEME_EVENT, syncChristmas);
      window.removeEventListener('storage', syncChristmas);
    };
  }, []);

  useEffect(() => {
    const syncSnow = () => {
      setChristmasSnowEnabledState(readSavedChristmasSnow());
    };
    window.addEventListener(SETTINGS_UPDATED_EVENT, syncSnow);
    window.addEventListener('storage', syncSnow);
    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, syncSnow);
      window.removeEventListener('storage', syncSnow);
    };
  }, []);

  const handleToggleChristmasTheme = useCallback(() => {
    setChristmasThemeState((prev) => {
      const next = !prev;
      const savedColor = localStorage.getItem('capy-theme') || DEFAULT_COLOR;
      setChristmasTheme(next, savedColor);
      return next;
    });
  }, []);

  const handleToggleChristmasSnow = useCallback(() => {
    setChristmasSnowEnabledState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CHRISTMAS_SNOW_STORAGE_KEY, String(next));
      } catch {}
      window.dispatchEvent(new Event(SETTINGS_UPDATED_EVENT));
      return next;
    });
  }, []);

  useEffect(() => {
    const syncPerfHud = () => {
      try {
        setShowPerfHud(localStorage.getItem(PERF_HUD_STORAGE_KEY) === 'true');
      } catch {}
    };
    window.addEventListener(SETTINGS_UPDATED_EVENT, syncPerfHud);
    window.addEventListener('storage', syncPerfHud);
    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, syncPerfHud);
      window.removeEventListener('storage', syncPerfHud);
    };
  }, []);

  return (
    <>
      <FpsPingHud enabled={showPerfHud} />
      <Routes>
        <Route
          path="/"
          element={
            <MainDashboard
              christmasTheme={christmasTheme}
              onToggleChristmasTheme={handleToggleChristmasTheme}
              christmasSnowEnabled={christmasSnowEnabled}
              onToggleChristmasSnow={handleToggleChristmasSnow}
            />
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}
