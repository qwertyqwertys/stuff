import React, { useEffect } from 'react';
import { Search, Dices, Calendar, Clock, Battery, UserCircle, Settings, X, MessageSquare, Volume2, Music } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import useChatNotifications from '../hooks/useChatNotifications';

export function Header({
  searchQuery, setSearchQuery,
  time, battery,
  profilePic, setShowSettings,
  onRandomGame, DEFAULT_ICON,
  onViewProfile,
  isLightMode,
  isChatOpen, setIsChatOpen,
  setShowSoundboard,
  isSoundboardOpen,
  isMusicOpen,
  setShowMusic,
  isHeaderLight,
  currentUserId,
  activeChannel = 'global'
}) {
  const navigate = useNavigate();

  const { unreadCounts, markAsRead } = useChatNotifications({
    currentUserId,
    activeChannelId: isChatOpen ? activeChannel : null
  });

  useEffect(() => {
    if (isChatOpen) {
      markAsRead(activeChannel);
    }
  }, [isChatOpen, activeChannel, markAsRead]);

  const totalUnreads = Object.values(unreadCounts).reduce((acc, count) => acc + count, 0);

  const handleToggleChat = () => {
    setIsChatOpen(prev => {
      const nextState = !prev;
      if (nextState) {
        markAsRead(activeChannel);
      }
      return nextState;
    });
  };

  const textColorClass = isLightMode || isHeaderLight ? 'text-zinc-900' : 'text-zinc-100';
  const containerBgClass = isLightMode || isHeaderLight ? 'bg-black/5 border-black/10' : 'bg-white/5 border-white/10';
  const placeholderClass = isLightMode || isHeaderLight ? 'placeholder:text-zinc-500' : 'placeholder:text-zinc-400';

  const dateObj = time instanceof Date ? time : new Date(time);
  const hours24 = dateObj.getHours();
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  const minutes = String(dateObj.getMinutes()).padStart(2, '0');
  const seconds = String(dateObj.getSeconds()).padStart(2, '0');

  return (
    <header
      className={`bg-transparent h-16 flex items-center px-2 sm:px-4 sticky top-0 z-50 transition-colors overflow-x-clip ${textColorClass}`}
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
    >
      <div className="max-w-7xl mx-auto w-full flex items-center justify-between gap-1.5 sm:grid sm:grid-cols-3 sm:gap-0 min-w-0">

        {/* Left: Logo + Brand */}
        <div className="flex items-center gap-2 shrink-0 justify-self-start">
          <img src={DEFAULT_ICON} alt="Capybara Science Logo" className="w-7 h-7 object-contain shrink-0" />
          <span
            className="text-xl font-semibold hidden lg:block tracking-tighter whitespace-nowrap"
            style={{
              fontFamily: "'Fredoka', sans-serif",
              fontWeight: 600,
              color: isLightMode || isHeaderLight ? '#000000' : '#ffffff'
            }}
          >
            Capybara Science
          </span>
        </div>

        {/* Center: Search + Action Icons */}
        <div className="flex items-center justify-center gap-1 sm:gap-3 flex-1 min-w-0 sm:w-full sm:justify-self-center">
          <div className="relative flex-1 min-w-0 max-w-[110px] sm:max-w-[280px]">
            <Search className={`absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 sm:w-4 sm:h-4 pointer-events-none ${isLightMode || isHeaderLight ? 'text-zinc-600' : 'text-zinc-400'}`} />
            <input
              type="text"
              placeholder="Search..."
              aria-label="Search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full ${containerBgClass} ${textColorClass} ${placeholderClass} border rounded-full py-1.5 sm:py-2 pl-7 sm:pl-10 pr-6 sm:pr-10 text-[11px] sm:text-xs outline-none focus:border-[var(--theme)]/50 transition-colors`}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                aria-label="Clear search text"
                className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 p-0.5 hover:bg-white/10 rounded-full text-[var(--theme)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Random Game: hidden on narrow phones so all 3 tool icons + profile/settings fit */}
          <button
            onClick={onRandomGame}
            aria-label="Play a random game"
            className={`hidden md:inline-flex p-2 ${containerBgClass} border rounded-full text-[var(--theme)] hover:bg-[var(--theme)] hover:text-black transition-all shadow-[0_0_15px_rgba(var(--theme-rgb),0.1)] shrink-0`}
          >
            <Dices className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* CHAT BUTTON WITH UNREAD NOTIFICATION BADGE */}
            <button
              onClick={handleToggleChat}
              className={`relative w-8 h-8 sm:w-auto sm:h-auto sm:p-2 border rounded-lg flex items-center justify-center transition-all hover:scale-105 active:scale-95 touch-manipulation shrink-0 ${
                isChatOpen
                  ? 'bg-[var(--theme)] border-[var(--theme)] text-black shadow-[0_0_10px_var(--theme)]'
                  : `${containerBgClass} text-[var(--theme)]`
              }`}
              title="Toggle Chat"
              aria-label="Toggle chat sidebar"
            >
              <MessageSquare className="w-4 h-4" />

              {!isChatOpen && totalUnreads > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[9px] font-black w-4 h-4 rounded-full flex items-center justify-center animate-bounce shadow-md">
                  {totalUnreads > 9 ? '9+' : totalUnreads}
                </span>
              )}
            </button>

            {/* SOUNDBOARD BUTTON */}
            <button
              onClick={() => setShowSoundboard ? setShowSoundboard(prev => !prev) : null}
              className={`w-8 h-8 sm:w-auto sm:h-auto sm:p-2 border rounded-lg flex items-center justify-center transition-all hover:scale-105 active:scale-95 touch-manipulation shrink-0 ${
                isSoundboardOpen
                  ? 'bg-[var(--theme)] border-[var(--theme)] text-black shadow-[0_0_10px_var(--theme)]'
                  : `${containerBgClass} text-[var(--theme)]`
              }`}
              title="Toggle Soundboard"
              aria-label="Toggle custom soundboard"
            >
              <Volume2 className="w-4 h-4" />
            </button>

            {/* MUSIC BUTTON */}
            <button
              onClick={() => setShowMusic ? setShowMusic(prev => !prev) : null}
              className={`w-8 h-8 sm:w-auto sm:h-auto sm:p-2 border rounded-lg flex items-center justify-center transition-all hover:scale-105 active:scale-95 touch-manipulation shrink-0 ${
                isMusicOpen
                  ? 'bg-[var(--theme)] border-[var(--theme)] text-black shadow-[0_0_10px_var(--theme)]'
                  : `${containerBgClass} text-[var(--theme)]`
              }`}
              title="Open Spotify Music"
              aria-label="Toggle music player"
            >
              <Music className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right: Date/Time/Battery (desktop) + Profile & Settings */}
        <div className="flex items-center justify-end gap-1.5 sm:gap-4 shrink-0 sm:justify-self-end">
          <div
            className={`hidden sm:flex items-center gap-5 text-sm uppercase ${textColorClass} ${containerBgClass} px-5 py-2 rounded-full border whitespace-nowrap`}
          >
            <span className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--theme)]" />
              <span className="translate-y-[1px]" style={{ fontFamily: "'Fredoka', sans-serif", fontWeight: '600' }}>
                {dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--theme)]" />
              <span
                className="translate-y-[1px]"
                style={{ fontFamily: "'Fredoka', sans-serif", fontWeight: '600', fontVariantNumeric: 'tabular-nums' }}
              >
                {hours12}:{minutes}:{seconds} {period}
              </span>
            </span>

            {battery.level !== null && (
              <div className="flex items-center gap-2">
                <Battery className={`w-5 h-5 ${battery.charging ? 'text-green-500 animate-pulse' : ''}`} />
                <span className="translate-y-[1px]" style={{ fontFamily: "'Fredoka', sans-serif", fontWeight: '600' }}>
                  {battery.level}%
                </span>
              </div>
            )}
          </div>

          <div className={`flex items-center gap-1 sm:gap-1.5 ${containerBgClass} rounded-full p-0.5 sm:p-1 border shrink-0`}>
            <button
              onClick={() => onViewProfile?.()}
              aria-label="View user profile"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-transparent hover:border-[var(--theme)] overflow-hidden transition-all active:scale-90 flex items-center justify-center shrink-0"
            >
              {profilePic ? (
                <img src={profilePic} className="w-full h-full object-cover" alt="User avatar" />
              ) : (
                <UserCircle className="w-full h-full p-0.5 sm:p-1 text-[var(--theme)]" />
              )}
            </button>

            <button
              onClick={() => setShowSettings(true)}
              aria-label="Open global dashboard settings"
              className="w-7 h-7 sm:w-auto sm:h-auto sm:p-1.5 transition-all hover:scale-110 active:rotate-90 group flex items-center justify-center shrink-0"
            >
              <Settings
                className="w-4 h-4 sm:w-5 sm:h-5"
                style={{
                  color: 'var(--theme)',
                  filter: 'drop-shadow(0 0 8px var(--theme))'
                }}
              />
            </button>
          </div>
        </div>

      </div>
    </header>
  );
}

export default Header;
