import React, { useState, useEffect } from 'react';
import { Heart, Play } from 'lucide-react';
import { recordGamePlayedForUnemployedBiggie } from '../utils/unemployedBiggieAchievement';

const CARD_DENSITY_STORAGE_KEY = 'capy-card-density';
const SETTINGS_UPDATED_EVENT = 'capy-settings-updated';
const FALLBACK_THUMBNAIL = '/broken-link.png';

const readCardDensity = () => {
  try {
    return localStorage.getItem(CARD_DENSITY_STORAGE_KEY) === 'compact' ? 'compact' : 'wide';
  } catch {
    return 'wide';
  }
};

export function GameCard({
  game,
  onLaunch,
  onAchievementUnlock,
  playtime,
  isFavorite,
  onToggleFavorite,
  performanceMode,
  cardDensity: cardDensityProp,
}) {
  const [showFNAEModal, setShowFNAEModal] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [internalDensity, setInternalDensity] = useState(readCardDensity);
  const [imgSrc, setImgSrc] = useState(game.thumbnail || FALLBACK_THUMBNAIL);
  const [usingFallback, setUsingFallback] = useState(!game.thumbnail);

  useEffect(() => {
    const syncDensity = () => setInternalDensity(readCardDensity());
    window.addEventListener(SETTINGS_UPDATED_EVENT, syncDensity);
    window.addEventListener('storage', syncDensity);
    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, syncDensity);
      window.removeEventListener('storage', syncDensity);
    };
  }, []);

  useEffect(() => {
    setImgSrc(game.thumbnail || FALLBACK_THUMBNAIL);
    setUsingFallback(!game.thumbnail);
  }, [game.thumbnail]);

  const activeDensity =
    cardDensityProp === 'compact' || cardDensityProp === 'wide'
      ? cardDensityProp
      : internalDensity;
  const isCompact = activeDensity === 'compact';

  const isUtility = ['request', 'report'].includes(game.id);

  const launchTrackedGame = (targetGame) => {
    const result = recordGamePlayedForUnemployedBiggie(
      targetGame?.id || targetGame?.title || targetGame?.name
    );

    if (result.newlyUnlocked) {
      const payload = {
        id: 'unemployed_biggie',
        title: 'Unemployed Biggie',
        icon: '🍔',
        progress: result.progress,
        matchedGame: result.matchedGame,
      };

      if (typeof onAchievementUnlock === 'function') {
        onAchievementUnlock('unemployed_biggie', payload);
      }
    }

    onLaunch(targetGame);
  };

  const handleCardClick = () => {
    const normalizedId = String(game.id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const normalizedTitle = String(game.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    const isFNAE =
      normalizedId.includes('fnae') ||
      normalizedId.includes('epstein') ||
      normalizedTitle.includes('fnae') ||
      normalizedTitle.includes('epstein') ||
      normalizedTitle.includes('fivenightsatepsteins');

    if (isFNAE) {
      const hasAccepted = localStorage.getItem('fnae_disclaimer_accepted');
      if (hasAccepted === 'true') {
        launchTrackedGame(game);
      } else {
        setDontShowAgain(false);
        setShowFNAEModal(true);
      }
    } else {
      launchTrackedGame(game);
    }
  };

  const handleAcceptFNAE = (e) => {
    e.stopPropagation();
    if (dontShowAgain) {
      localStorage.setItem('fnae_disclaimer_accepted', 'true');
    }
    setShowFNAEModal(false);
    setDontShowAgain(false);
    launchTrackedGame(game);
  };

  const handleCancelFNAE = (e) => {
    e.stopPropagation();
    setShowFNAEModal(false);
    setDontShowAgain(false);
  };

  return (
    <>
      <div
        className={`group bg-zinc-900/40 ${
          isCompact ? 'rounded-2xl' : 'rounded-[2rem]'
        } overflow-hidden border border-white/5 hover:border-[var(--theme)]/30 transition-all flex flex-col cursor-pointer ${
          performanceMode ? '' : 'shadow-lg'
        }`}
        onClick={handleCardClick}
      >
        <div
          className={`relative w-full ${
            isCompact ? 'aspect-square' : 'aspect-[4/3]'
          } bg-black/20 overflow-hidden transition-all duration-500 ${
            performanceMode ? '' : 'group-hover:shadow-[inset_0_0_var(--glow)_var(--theme)]'
          }`}
        >
          <img
            src={imgSrc}
            loading="lazy"
            onError={() => {
              if (!usingFallback) {
                setUsingFallback(true);
                setImgSrc(FALLBACK_THUMBNAIL);
              }
            }}
            className={`absolute inset-0 m-auto transition-transform duration-500 group-hover:scale-110 ${
              isUtility
                ? isCompact
                  ? 'w-14 h-14 object-contain'
                  : 'w-24 h-24 object-contain'
                : usingFallback
                  ? 'w-full h-full object-contain bg-zinc-950/70'
                  : 'w-full h-full object-cover'
            }`}
            alt={usingFallback ? `${game.title} — broken link fallback` : `${game.title} thumbnail`}
          />
          {!isUtility && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite();
              }}
              aria-label={isFavorite ? `Remove ${game.title} from favorites` : `Favorite ${game.title}`}
              className={`absolute ${
                isCompact ? 'top-2 right-2 p-1.5' : 'top-4 right-4 p-2'
              } z-10 bg-zinc-900/80 rounded-full border border-white/10 transition-transform ${
                performanceMode ? '' : 'backdrop-blur-sm hover:scale-110 shadow-lg'
              }`}
            >
              <Heart
                className={`${isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} transition-colors`}
                stroke={isFavorite ? 'var(--theme)' : '#a1a1aa'}
                strokeWidth={2.5}
                fill={isFavorite ? 'var(--theme)' : 'none'}
              />
            </button>
          )}
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <div
              className={`${
                isCompact ? 'w-9 h-9' : 'w-12 h-12'
              } bg-[var(--theme)] rounded-full flex items-center justify-center ${
                performanceMode ? '' : 'shadow-[0_0_20px_var(--theme)]'
              }`}
            >
              <Play
                className={`${
                  isCompact ? 'w-4 h-4' : 'w-6 h-6'
                } text-black fill-current ml-0.5`}
              />
            </div>
          </div>
        </div>
        <div className={isCompact ? 'p-2.5' : 'p-5'}>
          <div className="flex justify-between items-start gap-1.5">
            <div
              className={`font-bold ${
                isCompact ? 'text-xs' : 'text-sm'
              } truncate group-hover:text-[var(--theme)] transition-colors`}
            >
              {game.title}
            </div>
            {!isUtility && (
              <span
                className={`${
                  isCompact ? 'text-[7px] px-1 py-0.5' : 'text-[8px] px-1.5 py-0.5'
                } text-zinc-100 font-bold bg-white/15 rounded shrink-0`}
              >
                {playtime || '0m'}
              </span>
            )}
          </div>
          {!isCompact && (
            <p className="text-[9px] text-zinc-200 uppercase font-black tracking-widest mt-1">
              {game.category}
            </p>
          )}
        </div>
      </div>

      {/* Five Nights at Epstein's Disclaimer Modal */}
      {showFNAEModal && (
        <div
          onClick={handleCancelFNAE}
          className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/85 p-4 font-sans"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-zinc-900 border border-white/10 rounded-2xl p-6 shadow-2xl text-white"
          >
            <h2 className="text-xl font-bold text-red-500 flex items-center gap-2 m-0">
              ⚠️ Disclaimer & Warning
            </h2>

            <p className="text-zinc-300 text-sm leading-relaxed my-4">
              Capybara Science is not responsible for you getting in trouble for playing Five Nights at Epstein's in or outside of school.
            </p>

            <label className="flex items-center gap-2 my-5 cursor-pointer text-sm text-zinc-400 select-none">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
                className="w-4 h-4 rounded cursor-pointer accent-red-500"
              />
              Don't show this again
            </label>

            <div className="flex gap-3 justify-end">
              <button
                onClick={handleCancelFNAE}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white border-0 rounded-lg cursor-pointer text-sm font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleAcceptFNAE}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white border-0 rounded-lg font-bold cursor-pointer text-sm transition-colors"
              >
                I Understand & Launch Five Nights at Epstein's
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
