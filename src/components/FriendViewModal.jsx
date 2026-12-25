import React, { useMemo, useState } from 'react';
import { X, Heart, Trophy, Users } from 'lucide-react';
import { ProfileAvatar } from './SettingsModal';
import { getUnemployedBiggieProgress } from '../utils/unemployedBiggieAchievement';

const TROPHIES = [
  { id: 'first_game', name: 'THE GOAT', desc: 'Play your first game', icon: '👑' },
  { id: 'marathon', name: 'F Student', desc: 'Play for over 1 hour total', icon: '🫡' },
  { id: 'collector', name: 'The Collector', desc: 'Favorite 10 different games', icon: '⭐' },
  { id: 'loyal', name: 'D Student', desc: 'Play one game for 30 mins', icon: '🎮' },
  { id: 'styler', name: 'The Artist', desc: 'Change your theme 5 times', icon: '🎨' },
  { id: 'unemployed_biggie', name: 'Unemployed Biggie', desc: 'Play 20 games about food, or stuff you can eat you unemployed fattie', icon: '🍔' }
];

const TROPHY_ID_ALIASES = {
  goat: 'first_game',
  firstgame: 'first_game',
  first_game: 'first_game',
  f_student: 'marathon',
  marathon: 'marathon',
  collector: 'collector',
  d_student: 'loyal',
  loyal: 'loyal',
  artist: 'styler',
  styler: 'styler',
  unemployed_biggie: 'unemployed_biggie',
  biggie: 'unemployed_biggie',
};

function normalizeTrophyId(id) {
  const key = String(id || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return TROPHY_ID_ALIASES[key] || key;
}

// Helper to validate and clean up avatar image URLs (filters out broken Imgur links)
function getValidAvatar(url) {
  if (
    !url ||
    typeof url !== 'string' ||
    url.trim() === '' ||
    url.includes('i.imgur.com/7gK1QvK.png') ||
    url.includes('imgur.com/a/')
  ) {
    return '';
  }
  return url;
}

function DefaultProfileIcon() {
  return (
    <div className="w-full h-full rounded-full bg-[#111923] border border-[#1e3a5f] flex items-center justify-center overflow-hidden">
      <svg className="w-12 h-12 text-[#22d3ee]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="9" r="3" />
        <path d="M6.5 17.5c1.2-2 3.3-3 5.5-3s4.3 1 5.5 3" />
      </svg>
    </div>
  );
}

// Preserves original titles like "Snowball.io (fake)" while cleanly formatting slugs
function formatGameTitle(gameId, gamesData = []) {
  if (!gameId) return '';

  const game = gamesData.find(g =>
    String(g.id).toLowerCase() === String(gameId).toLowerCase() ||
    String(g.title || g.name || '').toLowerCase() === String(gameId).toLowerCase()
  );

  if (game?.title) return game.title;
  if (game?.name) return game.name;

  if (typeof gameId === 'string') {
    if (gameId.includes(' ') || /[A-Z]/.test(gameId)) {
      return gameId;
    }
    return gameId
      .replace(/[-_]/g, ' ')
      .trim()
      .replace(/\b\w/g, c => c.toUpperCase());
  }
  return String(gameId);
}

function getPlaySeconds(timesObj, gameId) {
  if (!timesObj || typeof timesObj !== 'object') return 0;
  if (timesObj[gameId] !== undefined) return Number(timesObj[gameId]) || 0;
  const target = String(gameId).toLowerCase();
  for (const [k, v] of Object.entries(timesObj)) {
    if (String(k).toLowerCase() === target) return Number(v) || 0;
  }
  return 0;
}

// UTF-8 safe Base64 Friend Code generator
function generateFriendCode(name, pfp, favs, times, achievements) {
  try {
    const payload = {
      n: name || 'User',
      p: pfp || '',
      f: Array.isArray(favs) ? favs : [],
      t: times || {},
      a: Array.isArray(achievements) ? achievements : []
    };
    const jsonStr = JSON.stringify(payload);
    return btoa(encodeURIComponent(jsonStr).replace(/%([0-9A-F]{2})/g, (match, p1) =>
      String.fromCharCode('0x' + p1)
    ));
  } catch (e) {
    return '';
  }
}

function parseArray(val) {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseObject(val) {
  if (val && typeof val === 'object' && !Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function FriendViewModal({
  friend,
  gamesData = [],
  onClose,
  onSelectFriend,
  ownPfp,
  isOwnProfile,
  myAchievements = [],
  userFavs = [],
  userTimes = {},
}) {
  const [showRemainingBiggie, setShowRemainingBiggie] = useState(false);

  const biggieProgress = useMemo(() => {
    return getUnemployedBiggieProgress();
  }, [myAchievements, friend, isOwnProfile]);

  if (!isOwnProfile && (!friend || (!friend.decoded && !friend.f && !friend.favs && !friend.favorites))) {
    return null;
  }

  const decoded = friend?.decoded || {};

  const rawPfp = isOwnProfile
    ? (ownPfp || friend?.pfp || friend?.p || decoded?.p || decoded?.avatar_url)
    : (decoded?.p || decoded?.avatar_url || friend?.avatar_url || friend?.pfp || friend?.p);
  const displayPfp = getValidAvatar(rawPfp);

  const displayName = isOwnProfile
    ? 'You'
    : (decoded?.n || decoded?.username || friend?.displayName || friend?.name || 'User');

  const rawFavs = isOwnProfile
    ? (userFavs.length > 0 ? userFavs : (friend?.favs || friend?.favorites || friend?.f || []))
    : (decoded?.f || decoded?.favorites || friend?.favorites || friend?.favs || friend?.f || []);
  const displayFavs = Array.from(new Set(parseArray(rawFavs).map(String).filter(Boolean)));

  const rawTimes = isOwnProfile
    ? (Object.keys(userTimes).length > 0 ? userTimes : (friend?.times || friend?.playtimes || friend?.t || {}))
    : (decoded?.t || decoded?.playtimes || friend?.playtimes || friend?.times || friend?.t || {});
  const displayTimes = parseObject(rawTimes);

  const rawAchievements = isOwnProfile
    ? (myAchievements.length > 0 ? myAchievements : (friend?.achievements || friend?.a || []))
    : (decoded?.a || decoded?.achievements || friend?.achievements || friend?.a || []);
  const displayAchievements = Array.from(
    new Set(parseArray(rawAchievements).map(normalizeTrophyId).filter(Boolean))
  );

  const rawFriends = isOwnProfile
    ? (friend?.friends || decoded?.friends || [])
    : (friend?.friends || decoded?.friends || []);
  const displayFriends = parseArray(rawFriends).filter(Boolean);

  const friendCodeDisplay = isOwnProfile
    ? (localStorage.getItem('capy-friend-code') ||
       localStorage.getItem('capy-code') ||
       generateFriendCode(displayName, displayPfp, displayFavs, displayTimes, displayAchievements))
    : '';

  const activeFrame = isOwnProfile
    ? (localStorage.getItem('capy-selected-frame') || decoded?.frame || friend?.frame_url || friend?.frameUrl || '')
    : (decoded?.frame || decoded?.frame_url || friend?.frame_url || friend?.frameUrl || '');

  const activeEffect = isOwnProfile
    ? (localStorage.getItem('capy-selected-effect') || decoded?.effect || friend?.effect_url || friend?.effectUrl || '')
    : (decoded?.effect || decoded?.effect_url || friend?.effect_url || friend?.effectUrl || '');

  return (
    <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
      <div className="bg-zinc-900 border border-[var(--theme)]/30 p-8 rounded-3xl max-w-sm w-full relative shadow-[0_0_50px_rgba(0,0,0,0.5)] space-y-6 flex flex-col max-h-[90vh] overflow-hidden">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-zinc-500 hover:text-white transition-colors z-30"
        >
          <X />
        </button>

        <div className="overflow-y-auto overflow-x-visible space-y-6 pr-1 custom-scrollbar">
          {/* Profile Header */}
          <div className="text-center space-y-2 pt-2">
            <div className="w-28 h-28 mx-auto flex items-center justify-center relative overflow-visible p-3">
              {displayPfp ? (
                <ProfileAvatar
                  pfpUrl={displayPfp}
                  frameUrl={activeFrame}
                  effectUrl={activeEffect}
                  size="w-24 h-24"
                />
              ) : (
                <div className="relative w-24 h-24 flex items-center justify-center overflow-visible">
                  <DefaultProfileIcon />
                  {activeFrame && (
                    <img
                      src={activeFrame}
                      alt="Frame"
                      className="absolute inset-0 w-full h-full pointer-events-none object-contain scale-125 z-20"
                    />
                  )}
                </div>
              )}
            </div>

            <h3 className="text-2xl font-black tracking-tighter text-white">{displayName}</h3>
            <p className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">
              {isOwnProfile ? 'Your Profile' : 'Friend Profile'}
            </p>
          </div>

          {/* Achievement Section */}
          <div className="space-y-3">
            <label className="text-[10px] font-black text-yellow-500 uppercase tracking-widest flex items-center gap-2">
              <Trophy className="w-3 h-3" /> Trophies ({displayAchievements.length} / {TROPHIES.length})
            </label>
            <div className="grid grid-cols-2 gap-2">
              {TROPHIES.map(trophy => {
                const isEarned = displayAchievements.includes(trophy.id);
                const isBiggie = trophy.id === 'unemployed_biggie';
                const remainingList = biggieProgress?.remainingItems || [];

                return (
                  <div
                    key={trophy.id}
                    className={`p-2 rounded-xl border transition-all duration-300 ${
                      isBiggie && showRemainingBiggie
                        ? 'col-span-2 border-yellow-500/30 bg-zinc-800/70 opacity-100 grayscale-0'
                        : isEarned
                          ? 'border-yellow-500/30 bg-yellow-500/5 opacity-100 grayscale-0'
                          : 'border-white/5 opacity-20 grayscale'
                    }`}
                  >
                    <div className="text-xl">{trophy.icon}</div>
                    <div className="text-[9px] font-black uppercase mt-1 leading-tight text-white">{trophy.name}</div>
                    <div className="text-[7px] text-zinc-400 opacity-60 leading-tight">{trophy.desc}</div>

                    {isBiggie && isOwnProfile && (
                      <div className="mt-2 pt-1.5 border-t border-white/10 space-y-1.5 opacity-100">
                        <div className="flex items-center justify-between gap-1 text-[8px] font-bold text-zinc-300">
                          <span>{biggieProgress.completedCount}/{biggieProgress.totalCount}</span>
                          {remainingList.length > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowRemainingBiggie(prev => !prev);
                              }}
                              className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white text-[8px] font-bold transition-colors cursor-pointer"
                            >
                              {showRemainingBiggie ? 'Hide' : 'Show Remaining'}
                            </button>
                          )}
                        </div>

                        {showRemainingBiggie && remainingList.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {remainingList.map(item => (
                              <span
                                key={item.id}
                                className="text-[8px] px-1.5 py-0.5 rounded-full bg-zinc-900/90 text-zinc-200 border border-white/10"
                              >
                                {item.label}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Favorites Section */}
          <div className="space-y-4">
            <label className="text-[10px] font-black text-[var(--theme)] uppercase tracking-widest flex items-center gap-2">
              <Heart className="w-3 h-3" /> Favorite Games ({displayFavs.length})
            </label>
            <div className="grid gap-2 max-h-[150px] overflow-y-auto pr-1 custom-scrollbar">
              {displayFavs.length > 0 ? (
                displayFavs.map((gameId) => {
                  const title = formatGameTitle(gameId, gamesData);
                  const playSeconds = getPlaySeconds(displayTimes, gameId);
                  const playMins = Math.floor(playSeconds / 60);

                  return (
                    <div key={gameId} className="flex items-center justify-between bg-white/5 p-3 rounded-xl border border-white/5">
                      <span className="text-xs font-bold text-white">{title}</span>
                      <span className="text-[10px] font-mono text-zinc-500">
                        {playMins}m played
                      </span>
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-zinc-600 text-center py-4 italic">No favorites yet...</p>
              )}
            </div>
          </div>

          {/* Friends Section */}
          <div className="space-y-3">
            <label className="text-[10px] font-black text-sky-400 uppercase tracking-widest flex items-center gap-2">
              <Users className="w-3 h-3" /> Friends ({displayFriends.length})
            </label>
            <div className="grid gap-2 max-h-[140px] overflow-y-auto pr-1 custom-scrollbar">
              {displayFriends.length > 0 ? (
                displayFriends.map((f, idx) => {
                  const item = typeof f === 'string' ? { code: f, name: f } : f;
                  const fName = item?.name || item?.username || 'Capy Friend';
                  const fCode = item?.code || item?.id || String(idx);
                  const canOpen = typeof onSelectFriend === 'function' && !isOwnProfile;

                  return (
                    <button
                      key={`${fCode}-${idx}`}
                      type="button"
                      disabled={!canOpen}
                      onClick={() => canOpen && onSelectFriend(item)}
                      className={`flex items-center justify-between bg-white/5 p-2.5 rounded-xl border border-white/5 text-left ${
                        canOpen ? 'hover:bg-white/10 cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <span className="text-xs font-bold text-white truncate">{fName}</span>
                      <span className="text-[10px] font-mono text-zinc-500 ml-2 shrink-0">Friend</span>
                    </button>
                  );
                })
              ) : (
                <p className="text-xs text-zinc-600 text-center py-3 italic">No friends yet...</p>
              )}
            </div>
          </div>

          {/* Friend Code Section */}
          {isOwnProfile && friendCodeDisplay && (
            <div className="space-y-2 pt-4 border-t border-white/5">
              <label className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">
                Your Friend Code
              </label>
              <div className="bg-black/40 border border-white/10 rounded-xl p-3 max-h-28 overflow-y-auto">
                <p className="text-[9px] font-mono text-blue-400 break-all whitespace-pre-wrap leading-tight select-all cursor-pointer">
                  {friendCodeDisplay}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
