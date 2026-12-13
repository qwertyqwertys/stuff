import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Volume2, X, Upload, Trash2, Play, Pause, Loader2, Pencil, Check, Zap, Square, Heart, Search } from 'lucide-react';

// Initialize Supabase client
const supabaseUrl = 'https://nilgxfmcwljqhawdrsot.supabase.co';
const supabaseKey = 'sb_publishable_K4ZLk0KkXTe8upyl7KoTcg_wD31DQ4U';
const supabase = createClient(supabaseUrl, supabaseKey);

const DISCLAIMER_STORAGE_KEY = 'hide_connie_disclaimer';
const SOUNDBOARD_BOOST_STORAGE_KEY = 'capy-soundboard-boost';
const FAVORITES_STORAGE_KEY = 'capy-soundboard-favorites';
const SETTINGS_UPDATED_EVENT = 'capy-settings-updated';

const BUTTON_PALETTES = [
  {
    top: 'bg-red-600 border-red-400 group-hover:bg-red-500',
    pressed: 'bg-red-700',
    wall: 'bg-red-900 border-red-950',
    glow: 'border-[#38BDF8]/60 bg-[#38BDF8]/10 shadow-[0_0_16px_rgba(56,189,248,0.2)]',
    icon: 'text-white fill-white',
  },
  {
    top: 'bg-green-700 border-green-500 group-hover:bg-green-600',
    pressed: 'bg-green-800',
    wall: 'bg-green-950 border-black',
    glow: 'border-[#38BDF8]/60 bg-[#38BDF8]/10 shadow-[0_0_16px_rgba(56,189,248,0.2)]',
    icon: 'text-white fill-white',
  },
];

const readSoundboardBoost = () => {
  try {
    const saved = localStorage.getItem(SOUNDBOARD_BOOST_STORAGE_KEY);
    return saved === '100' ? 100 : 1000;
  } catch {
    return 1000;
  }
};

const readFavoriteSoundIds = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw.map(String) : [];
  } catch {
    return [];
  }
};

const resolveOwnerId = (propId) => {
  if (propId && String(propId).trim()) return String(propId).trim();
  try {
    const fromStorage =
      localStorage.getItem('capy-unique-id') ||
      localStorage.getItem('capy-uid') ||
      '';
    if (fromStorage.trim()) return fromStorage.trim();

    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().substring(0, 8)
        : Math.random().toString(36).substring(2, 10);
    localStorage.setItem('capy-unique-id', generated);
    return generated;
  } catch {
    return '';
  }
};

function normalizeTextForSpeech(raw) {
  let text = String(raw || '').trim();
  if (!text) return '';

  text = text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, ', ');

  text = text
    .replace(/&/g, ' and ')
    .replace(/@/g, ' at ')
    .replace(/%/g, ' percent ')
    .replace(/\+/g, ' plus ')
    .replace(/\$/g, ' dollars ')
    .replace(/\b(u)\b/gi, 'you')
    .replace(/\b(ur)\b/gi, 'your')
    .replace(/\b(r)\b/gi, 'are')
    .replace(/\b(rn)\b/gi, 'right now')
    .replace(/\b(idk)\b/gi, "I don't know")
    .replace(/\b(idc)\b/gi, "I don't care")
    .replace(/\b(btw)\b/gi, 'by the way')
    .replace(/\b(omg)\b/gi, 'oh my god')
    .replace(/\b(tbh)\b/gi, 'to be honest')
    .replace(/\b(ngl)\b/gi, 'not gonna lie')
    .replace(/\b(fr)\b/gi, 'for real')
    .replace(/\b(pls|plz)\b/gi, 'please')
    .replace(/\b(thx|ty)\b/gi, 'thanks')
    .replace(/\b(lol)\b/gi, 'haha')
    .replace(/\b(lmao)\b/gi, 'lmao');

  text = text
    .replace(/([a-zA-Z])\1{3,}/g, '$1$1$1')
    .replace(/([!?.])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  if (!/[.!?]$/.test(text)) {
    text = `${text}.`;
  }

  return text;
}

function splitTextForTts(input, maxLen = 175) {
  const clean = normalizeTextForSpeech(input);
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const rawSegments = clean.match(/[^.!?,;:]+[.!?,;:]*/g) || [clean];
  const chunks = [];
  let current = '';

  for (const seg of rawSegments) {
    const piece = seg.trim();
    if (!piece) continue;

    if ((current + ' ' + piece).trim().length <= maxLen) {
      current = (current + ' ' + piece).trim();
    } else {
      if (current) {
        chunks.push(current);
        current = '';
      }

      if (piece.length <= maxLen) {
        current = piece;
      } else {
        let remaining = piece;
        while (remaining.length > maxLen) {
          let splitAt = remaining.lastIndexOf(' ', maxLen);
          if (splitAt <= 20) splitAt = maxLen;
          chunks.push(remaining.slice(0, splitAt).trim());
          remaining = remaining.slice(splitAt).trim();
        }
        if (remaining) current = remaining;
      }
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

function speakWithBrowserFallback(text) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 0.98;
    const voices = window.speechSynthesis.getVoices();
    const matched = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (matched) utterance.voice = matched;
    window.speechSynthesis.speak(utterance);
  } catch {}
}

export function SoundboardCard({ isLightMode, onClose, soundboardMultiplier, currentUserId }) {
  const [sounds, setSounds] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [favoriteIds, setFavoriteIds] = useState(readFavoriteSoundIds);
  const [uploading, setUploading] = useState(false);
  const [file, setFile] = useState(null);
  const [soundName, setSoundName] = useState('');
  const [myUploads, setMyUploads] = useState([]);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [activeTab, setActiveTab] = useState('library');
  const [internalBoost, setInternalBoost] = useState(readSoundboardBoost);

  const currentOwnerId = useMemo(() => resolveOwnerId(currentUserId), [currentUserId]);

  const favoriteSet = useMemo(() => new Set(favoriteIds.map(String)), [favoriteIds]);

  const favoriteSounds = useMemo(
    () => sounds.filter((sound) => favoriteSet.has(String(sound.id))),
    [sounds, favoriteSet]
  );

  const filterBySearch = useCallback(
    (list) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return list;
      return list.filter((sound) =>
        String(sound?.name || '').toLowerCase().includes(q)
      );
    },
    [searchQuery]
  );

  const filteredLibrarySounds = useMemo(
    () => filterBySearch(sounds),
    [filterBySearch, sounds]
  );

  const filteredFavoriteSounds = useMemo(
    () => filterBySearch(favoriteSounds),
    [filterBySearch, favoriteSounds]
  );

  const toggleFavoriteSound = useCallback((soundId) => {
    const key = String(soundId);
    setFavoriteIds((prev) => {
      const next = prev.includes(key)
        ? prev.filter((id) => id !== key)
        : [...prev, key];
      try {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  // Google Translate TTS state
  const [ttsText, setTtsText] = useState('');
  const [isSpeakingTts, setIsSpeakingTts] = useState(false);
  const ttsAudioRef = useRef(null);
  const ttsSessionRef = useRef(0);

  // Audio Playback & Pause/Unpause State
  const [currentSoundId, setCurrentSoundId] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef(null);

  // Boost (100x / 1000x) pause/resume state
  const [boostingSoundId, setBoostingSoundId] = useState(null);
  const [isBoostPaused, setIsBoostPaused] = useState(false);
  const boostIntervalRef = useRef(null);
  const boostAudiosRef = useRef(new Set());
  const boostRemainingRef = useRef(0);
  const boostStepMsRef = useRef(15);
  const boostSoundRef = useRef(null);
  const boostPausedRef = useRef(false);
  const boostCooldownUntilRef = useRef(0);

  const clearBoostInterval = useCallback(() => {
    if (boostIntervalRef.current) {
      clearInterval(boostIntervalRef.current);
      boostIntervalRef.current = null;
    }
  }, []);

  const stopBoostAudiosOnly = useCallback(() => {
    boostAudiosRef.current.forEach((aud) => {
      try {
        aud.onended = null;
        aud.onerror = null;
        aud.pause();
        aud.src = '';
      } catch {}
    });
    boostAudiosRef.current.clear();
  }, []);

  const resetBoostState = useCallback((withCooldown = false) => {
    clearBoostInterval();
    stopBoostAudiosOnly();
    boostSoundRef.current = null;
    boostRemainingRef.current = 0;
    boostPausedRef.current = false;
    if (withCooldown) {
      boostCooldownUntilRef.current = Date.now() + 400;
    }
    setBoostingSoundId(null);
    setIsBoostPaused(false);
  }, [clearBoostInterval, stopBoostAudiosOnly]);

  const stopBoostPlayback = useCallback(() => {
    resetBoostState(false);
  }, [resetBoostState]);

  const triggerNextBoostHit = useCallback((sound) => {
    if (!sound || boostPausedRef.current || boostRemainingRef.current <= 0) return;

    boostRemainingRef.current -= 1;
    const rapidAudio = new Audio(sound.file_url);
    boostAudiosRef.current.add(rapidAudio);

    const cleanup = () => {
      boostAudiosRef.current.delete(rapidAudio);
      if (
        !boostPausedRef.current &&
        boostRemainingRef.current <= 0 &&
        boostAudiosRef.current.size === 0
      ) {
        resetBoostState(true);
      }
    };

    rapidAudio.onended = cleanup;
    rapidAudio.onerror = cleanup;
    rapidAudio.play().catch(cleanup);
  }, [resetBoostState]);

  const startBoostLoop = useCallback((sound, stepMs) => {
    clearBoostInterval();
    if (!sound || boostPausedRef.current || boostRemainingRef.current <= 0) return;

    boostIntervalRef.current = setInterval(() => {
      if (boostPausedRef.current) return;

      if (boostRemainingRef.current > 0) {
        triggerNextBoostHit(sound);
      }

      if (boostRemainingRef.current <= 0) {
        clearBoostInterval();
        if (boostAudiosRef.current.size === 0) {
          resetBoostState(true);
        }
      }
    }, stepMs);
  }, [clearBoostInterval, triggerNextBoostHit, resetBoostState]);

  const pauseBoostPlayback = useCallback(() => {
    if (!boostSoundRef.current || boostPausedRef.current) return;
    boostPausedRef.current = true;
    clearBoostInterval();
    boostAudiosRef.current.forEach((aud) => {
      try {
        if (!aud.paused && !aud.ended) {
          aud.pause();
        }
      } catch {}
    });
    setIsBoostPaused(true);
  }, [clearBoostInterval]);

  const resumeBoostPlayback = useCallback(() => {
    const sound = boostSoundRef.current;
    if (!sound || !boostPausedRef.current) return;

    boostPausedRef.current = false;
    setIsBoostPaused(false);
    setBoostingSoundId(sound.id);

    Array.from(boostAudiosRef.current).forEach((aud) => {
      if (aud.ended) {
        boostAudiosRef.current.delete(aud);
        return;
      }
      if (aud.paused) {
        aud.play().catch(() => {
          boostAudiosRef.current.delete(aud);
        });
      }
    });

    if (boostRemainingRef.current > 0) {
      triggerNextBoostHit(sound);
      startBoostLoop(sound, boostStepMsRef.current);
    } else if (boostAudiosRef.current.size === 0) {
      resetBoostState(true);
    }
  }, [triggerNextBoostHit, startBoostLoop, resetBoostState]);

  // Disclaimer confirmation state for flagged sound
  const [pendingAction, setPendingAction] = useState(null);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [skipDisclaimer, setSkipDisclaimer] = useState(false);

  // Editing state
  const [editingId, setEditingId] = useState(null);
  const [editedName, setEditedName] = useState('');

  const canManageSound = useCallback(
    (sound) => {
      if (!sound) return false;
      const matchesOwnerId =
        Boolean(currentOwnerId) &&
        Boolean(sound.owner_id) &&
        String(sound.owner_id).trim() === currentOwnerId;
      const matchesLocalUpload = myUploads.includes(sound.id);
      return matchesOwnerId || matchesLocalUpload;
    },
    [currentOwnerId, myUploads]
  );

  const stopTtsSpeech = useCallback(() => {
    ttsSessionRef.current += 1;
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.onended = null;
        ttsAudioRef.current.onerror = null;
        ttsAudioRef.current.pause();
        ttsAudioRef.current.src = '';
      } catch {}
      ttsAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    setIsSpeakingTts(false);
  }, []);

  const playTtsMessage = useCallback(
    (rawMessage) => {
      const clean = String(rawMessage || '').trim();
      if (!clean) {
        setErrorMsg('Type a message first to play it in voice.');
        return;
      }

      setErrorMsg(null);
      stopTtsSpeech();
      stopBoostPlayback();

      if (audioRef.current) {
        audioRef.current.pause();
        setIsPlaying(false);
      }

      const chunks = splitTextForTts(clean, 175);
      if (chunks.length === 0) return;

      const sessionId = ttsSessionRef.current;
      setIsSpeakingTts(true);
      let index = 0;

      const playNextChunk = () => {
        if (ttsSessionRef.current !== sessionId) return;

        if (index >= chunks.length) {
          ttsAudioRef.current = null;
          setIsSpeakingTts(false);
          return;
        }

        const chunk = chunks[index];
        index += 1;

        const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=en&client=tw-ob&q=${encodeURIComponent(chunk)}`;
        const ttsAudio = new Audio(url);
        ttsAudioRef.current = ttsAudio;

        let settled = false;
        const finishOnce = (shouldFallback = false) => {
          if (settled || ttsSessionRef.current !== sessionId) return;
          settled = true;
          ttsAudio.onended = null;
          ttsAudio.onerror = null;
          ttsAudioRef.current = null;

          if (shouldFallback) {
            speakWithBrowserFallback(chunks.slice(index - 1).join(' '));
            setIsSpeakingTts(false);
            return;
          }

          playNextChunk();
        };

        ttsAudio.onended = () => finishOnce(false);
        ttsAudio.onerror = () => finishOnce(true);

        ttsAudio.play().catch(() => {
          finishOnce(true);
        });
      };

      playNextChunk();
    },
    [stopTtsSpeech, stopBoostPlayback]
  );

  useEffect(() => {
    const syncBoost = () => setInternalBoost(readSoundboardBoost());
    window.addEventListener(SETTINGS_UPDATED_EVENT, syncBoost);
    window.addEventListener('storage', syncBoost);
    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, syncBoost);
      window.removeEventListener('storage', syncBoost);
    };
  }, []);

  const activeMultiplier =
    soundboardMultiplier === 100 || soundboardMultiplier === 1000
      ? soundboardMultiplier
      : internalBoost;

  useEffect(() => {
    const savedUploads = JSON.parse(localStorage.getItem('my_soundboard_uploads') || '[]');
    setMyUploads(savedUploads);

    const savedSkipPref = localStorage.getItem(DISCLAIMER_STORAGE_KEY) === 'true';
    setSkipDisclaimer(savedSkipPref);

    fetchSounds();

    return () => {
      stopTtsSpeech();
      stopBoostPlayback();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [stopTtsSpeech, stopBoostPlayback]);

  const fetchSounds = async () => {
    try {
      const { data, error } = await supabase
        .from('community_sounds')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setSounds(data || []);
    } catch (error) {
      console.error('Error fetching sounds:', error.message);
      setErrorMsg('Failed to load soundboard sounds.');
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file || !soundName.trim()) {
      setErrorMsg('Please select an audio file and enter a sound name.');
      return;
    }

    setUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('sounds')
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage
        .from('sounds')
        .getPublicUrl(fileName);

      const audioUrl = publicUrlData.publicUrl;

      const { data: insertedData, error: dbError } = await supabase
        .from('community_sounds')
        .insert([
          {
            name: soundName.trim(),
            file_url: audioUrl,
            owner_id: currentOwnerId || null,
          },
        ])
        .select();

      if (dbError) throw dbError;

      if (insertedData && insertedData[0]) {
        const newId = insertedData[0].id;
        const updatedUploads = [...myUploads, newId];
        setMyUploads(updatedUploads);
        localStorage.setItem('my_soundboard_uploads', JSON.stringify(updatedUploads));
      }

      setSuccessMsg('Sound uploaded successfully!');
      setFile(null);
      setSoundName('');
      setActiveTab('library');
      fetchSounds();
    } catch (error) {
      console.error('Upload error:', error.message);
      setErrorMsg(`Error uploading sound: ${error.message}`);
    } finally {
      setUploading(false);
    }
  };

  const handleUpdateName = async (sound) => {
    if (!canManageSound(sound)) {
      setErrorMsg('Only the uploader can rename this sound.');
      setEditingId(null);
      setEditedName('');
      return;
    }

    if (!editedName.trim()) {
      setErrorMsg('Sound name cannot be empty.');
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const updates = { name: editedName.trim() };
      if (!sound.owner_id && currentOwnerId) {
        updates.owner_id = currentOwnerId;
      }

      const { error } = await supabase
        .from('community_sounds')
        .update(updates)
        .eq('id', sound.id);

      if (error) throw error;

      setSuccessMsg('Sound name updated successfully!');
      setEditingId(null);
      setEditedName('');
      fetchSounds();
    } catch (error) {
      console.error('Update error:', error.message);
      setErrorMsg(`Error updating sound name: ${error.message}`);
    }
  };

  const needsDisclaimer = (sound) =>
    !skipDisclaimer && sound?.name?.trim().toLowerCase() === 'connie you evil bitch';

  const closeDisclaimerModal = () => {
    setPendingAction(null);
    setDontShowAgain(false);
  };

  const executeSoundToggle = (sound) => {
    stopTtsSpeech();

    if (currentSoundId === sound.id && audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        audioRef.current.play().catch((err) => console.error('Playback error:', err));
        setIsPlaying(true);
      }
      return;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    const newAudio = new Audio(sound.file_url);
    audioRef.current = newAudio;
    setCurrentSoundId(sound.id);
    setIsPlaying(true);

    newAudio.play().catch((error) => {
      console.error('Error playing audio:', error);
      setIsPlaying(false);
    });

    newAudio.onended = () => {
      setIsPlaying(false);
      setCurrentSoundId(null);
      audioRef.current = null;
    };
  };

  const executePlayBoost = useCallback(
    (sound) => {
      if (boostSoundRef.current && boostSoundRef.current.id === sound.id) {
        if (boostPausedRef.current) {
          resumeBoostPlayback();
        } else {
          pauseBoostPlayback();
        }
        return;
      }

      if (Date.now() < boostCooldownUntilRef.current) {
        return;
      }

      stopTtsSpeech();
      resetBoostState(false);

      const count = activeMultiplier === 100 ? 100 : 1000;
      const stepMs = count >= 1000 ? 15 : 25;

      boostSoundRef.current = sound;
      boostRemainingRef.current = count;
      boostStepMsRef.current = stepMs;
      boostPausedRef.current = false;
      setBoostingSoundId(sound.id);
      setIsBoostPaused(false);

      triggerNextBoostHit(sound);
      startBoostLoop(sound, stepMs);
    },
    [
      activeMultiplier,
      pauseBoostPlayback,
      resumeBoostPlayback,
      resetBoostState,
      stopTtsSpeech,
      triggerNextBoostHit,
      startBoostLoop,
    ]
  );

  const handleSoundToggle = (sound) => {
    if (needsDisclaimer(sound)) {
      setDontShowAgain(false);
      setPendingAction({ type: 'toggle', sound });
      return;
    }
    executeSoundToggle(sound);
  };

  const handlePlayBoost = (sound) => {
    if (boostSoundRef.current && boostSoundRef.current.id === sound.id) {
      if (boostPausedRef.current) {
        resumeBoostPlayback();
      } else {
        pauseBoostPlayback();
      }
      return;
    }
    if (needsDisclaimer(sound)) {
      setDontShowAgain(false);
      setPendingAction({ type: 'boost', sound });
      return;
    }
    executePlayBoost(sound);
  };

  const handleDelete = async (sound) => {
    if (!canManageSound(sound)) {
      setErrorMsg('Only the uploader can delete this sound.');
      return;
    }

    if (!window.confirm('Are you sure you want to delete this sound for everyone?')) return;

    if (boostingSoundId === sound.id) {
      stopBoostPlayback();
    }

    if (currentSoundId === sound.id && audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
      setCurrentSoundId(null);
      setIsPlaying(false);
    }

    setErrorMsg(null);
    try {
      const fileName = sound.file_url.split('/').pop();

      const { error: storageError } = await supabase.storage
        .from('sounds')
        .remove([fileName]);

      if (storageError) throw storageError;

      const { error: dbError } = await supabase
        .from('community_sounds')
        .delete()
        .eq('id', sound.id);

      if (dbError) throw dbError;

      const updatedUploads = myUploads.filter(id => id !== sound.id);
      setMyUploads(updatedUploads);
      localStorage.setItem('my_soundboard_uploads', JSON.stringify(updatedUploads));

      setFavoriteIds((prev) => {
        const next = prev.filter((id) => String(id) !== String(sound.id));
        try {
          localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });

      setSuccessMsg('Sound deleted successfully.');
      fetchSounds();
    } catch (error) {
      console.error('Delete error:', error.message);
      setErrorMsg(`Error deleting sound: ${error.message}`);
    }
  };

  const renderSearchBar = () => (
    <div className="relative mb-3">
      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50 pointer-events-none" />
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder="Search sounds..."
        className={`w-full pl-9 pr-8 py-2.5 rounded-xl border text-xs font-bold outline-none transition-all ${
          isLightMode
            ? 'bg-zinc-100 border-zinc-200 focus:border-[var(--theme)] text-zinc-900 placeholder:text-zinc-400'
            : 'bg-white/5 border-white/10 focus:border-[var(--theme)] text-white placeholder:text-zinc-500'
        }`}
      />
      {searchQuery && (
        <button
          type="button"
          onClick={() => setSearchQuery('')}
          aria-label="Clear search"
          className="p-1 rounded-lg hover:bg-white/10 opacity-70 hover:opacity-100 absolute right-2 top-1/2 -translate-y-1/2 transition-all cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );

  const renderSoundGrid = (items, emptyMessage, noMatchMessage) => {
    if (items.length === 0) {
      return (
        <div className="text-center py-14 text-xs uppercase tracking-widest opacity-50">
          {searchQuery.trim() ? noMatchMessage : emptyMessage}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {items.map((sound, index) => {
          const isOwner = canManageSound(sound);
          const isFavorite = favoriteSet.has(String(sound.id));
          const isThisSelected = currentSoundId === sound.id;
          const isThisPlaying = isThisSelected && isPlaying;
          const isThisBoosting = boostingSoundId === sound.id;
          const isThisBoostPaused = isThisBoosting && isBoostPaused;
          const palette = BUTTON_PALETTES[index % BUTTON_PALETTES.length];

          return (
            <div
              key={sound.id}
              className={`relative p-3 rounded-2xl border flex flex-col justify-between items-center gap-2.5 transition-all ${
                isThisSelected || isThisBoosting
                  ? palette.glow
                  : isLightMode
                    ? 'bg-zinc-50 border-zinc-200 hover:bg-zinc-100'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
              }`}
            >
              {/* Top-Right Heart Favorite Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFavoriteSound(sound.id);
                }}
                aria-label={isFavorite ? `Remove ${sound.name} from favorites` : `Add ${sound.name} to favorites`}
                title={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-white/15 flex items-center justify-center shadow-md transition-transform active:scale-90 cursor-pointer"
              >
                <Heart
                  className={`w-3.5 h-3.5 text-red-500 transition-all ${
                    isFavorite ? 'fill-red-500 scale-105' : 'fill-transparent opacity-90'
                  }`}
                />
              </button>

              {/* 3D Push Button Component */}
              <div className="relative mt-2 flex items-center justify-center w-full h-20">
                <div className="absolute bottom-0.5 w-24 h-8 bg-gradient-to-b from-zinc-300 to-zinc-500 border-2 border-zinc-500/80 rounded-[50%] shadow-[0_6px_12px_rgba(0,0,0,0.45)] pointer-events-none" />

                <button
                  onClick={() => handleSoundToggle(sound)}
                  className="relative group w-20 h-12 focus:outline-none cursor-pointer select-none"
                  title={isThisPlaying ? 'Pause Sound' : 'Play Sound'}
                >
                  <div
                    className={`absolute inset-x-0.5 top-2.5 bottom-0 rounded-[50%] border-b-2 shadow-md ${palette.wall}`}
                  />

                  <div
                    className={`absolute inset-x-0.5 top-0 h-9 rounded-[50%] border-t flex items-center justify-center transition-transform duration-100 ease-out ${
                      palette.top
                    } ${
                      isThisPlaying
                        ? `translate-y-2 ${palette.pressed}`
                        : 'group-active:translate-y-2'
                    }`}
                  >
                    {isThisPlaying && (
                      <Pause className={`w-4 h-4 drop-shadow ${palette.icon}`} />
                    )}
                  </div>
                </button>
              </div>

              {/* Sound Title / Rename Row */}
              {editingId === sound.id ? (
                <div className="w-full space-y-2">
                  <input
                    type="text"
                    value={editedName}
                    onChange={(e) => setEditedName(e.target.value)}
                    className={`w-full p-2 rounded-xl border text-xs font-bold outline-none ${
                      isLightMode ? 'bg-white border-zinc-300 text-zinc-900' : 'bg-black/40 border-white/20 text-white'
                    }`}
                  />
                  <div className="flex gap-1">
                    <button
                      onClick={() => handleUpdateName(sound)}
                      className="flex-1 py-1 px-2 rounded-lg bg-[#38BDF8] hover:bg-[#56C8FA] text-slate-950 font-black text-[10px] uppercase flex items-center justify-center gap-1"
                    >
                      <Check className="w-3 h-3" /> Save
                    </button>
                    <button
                      onClick={() => setEditingId(null)}
                      className={`flex-1 py-1 px-2 rounded-lg font-black text-[10px] uppercase ${
                        isLightMode ? 'bg-zinc-200 text-zinc-700' : 'bg-white/10 text-zinc-300'
                      }`}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="w-full flex items-center justify-center gap-1 min-h-[1.75rem]">
                  <span
                    className="font-bold text-xs tracking-tight underline underline-offset-4 decoration-white/35 line-clamp-2 text-center"
                    title={sound.name}
                  >
                    {sound.name}
                  </span>
                </div>
              )}

              {/* Action Buttons Row */}
              <div className="w-full flex items-center justify-between gap-1 pt-1.5 border-t border-white/10">
                <button
                  onClick={() => handlePlayBoost(sound)}
                  className={`flex-1 py-1 px-2 rounded-xl border font-black text-[10px] uppercase flex items-center justify-center gap-1 transition-all active:scale-95 ${
                    isThisBoosting && !isThisBoostPaused
                      ? 'bg-[#38BDF8] text-slate-950 border-sky-200 shadow-[0_0_14px_rgba(56,189,248,0.35)]'
                      : isThisBoostPaused
                        ? 'bg-[#38BDF8]/25 text-[#38BDF8] border-[#38BDF8]/60'
                        : 'bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 text-[#38BDF8] border-[#38BDF8]/35'
                  }`}
                  title={
                    isThisBoostPaused
                      ? `Unpause ${activeMultiplier}x burst`
                      : isThisBoosting
                        ? `Pause ${activeMultiplier}x burst`
                        : `Play sound ${activeMultiplier}x in rapid fire`
                  }
                >
                  {isThisBoostPaused ? (
                    <>
                      <Play className="w-3 h-3 fill-[#38BDF8]" /> Resume {activeMultiplier}X
                    </>
                  ) : isThisBoosting ? (
                    <>
                      <Pause className="w-3 h-3 fill-slate-950" /> Pause {activeMultiplier}X
                    </>
                  ) : (
                    <>
                      <Zap className="w-3 h-3 fill-[#38BDF8]" /> {activeMultiplier}X
                    </>
                  )}
                </button>

                {isOwner && (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setEditingId(sound.id);
                        setEditedName(sound.name);
                      }}
                      className="p-1.5 rounded-xl bg-white/5 hover:bg-[#38BDF8]/15 hover:text-[#38BDF8] opacity-75 hover:opacity-100 transition-all"
                      title="Edit Name"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(sound)}
                      className="p-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-400 transition-colors"
                      title="Delete Sound for Everyone"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className={`w-full max-w-xl p-6 rounded-3xl border shadow-2xl backdrop-blur-xl flex flex-col max-h-[85vh] ${isLightMode ? 'bg-white/95 border-zinc-200 text-zinc-900' : 'bg-zinc-900/95 border-white/10 text-zinc-100'}`}>
      {/* Header */}
      <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Volume2 className="w-5 h-5 text-[var(--theme)]" />
          <h2 className="text-lg font-black tracking-tight">Community Soundboard</h2>
        </div>
        {onClose && (
          <button
            onClick={() => {
              stopTtsSpeech();
              stopBoostPlayback();
              onClose();
            }}
            className="p-2 rounded-full hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          onClick={() => {
            stopTtsSpeech();
            stopBoostPlayback();
            setActiveTab('library');
          }}
          className={`flex-1 min-w-[110px] py-2 px-3 rounded-full text-xs font-black uppercase tracking-wider border transition-all ${
            activeTab === 'library'
              ? 'bg-[var(--theme)] text-black border-[var(--theme)]'
              : isLightMode ? 'bg-zinc-100 border-zinc-200 text-zinc-600' : 'bg-zinc-900/90 border-white/15 text-zinc-400 hover:bg-zinc-800'
          }`}
        >
          Library ({sounds.length})
        </button>

        <button
          onClick={() => {
            stopTtsSpeech();
            stopBoostPlayback();
            setActiveTab('favorites');
          }}
          className={`flex-1 min-w-[125px] py-2 px-4 rounded-full text-xs font-black uppercase tracking-wider border transition-all flex items-center justify-center gap-1.5 ${
            activeTab === 'favorites'
              ? isLightMode
                ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-700'
                : 'bg-[#171a19] border-white/20 text-[#22c55e]'
              : isLightMode
                ? 'bg-zinc-100 border-zinc-200 text-emerald-600 hover:bg-zinc-200'
                : 'bg-[#171a19]/90 border-white/15 text-[#22c55e] hover:bg-[#1e2220]'
          }`}
        >
          <span>FAVORITES</span>
          <span className={activeTab === 'favorites' ? 'text-[#22c55e]' : 'text-[#16a34a]'}>
            {favoriteSounds.length}
          </span>
        </button>

        <button
          onClick={() => {
            stopTtsSpeech();
            stopBoostPlayback();
            setActiveTab('upload');
          }}
          className={`flex-1 min-w-[125px] py-2 px-4 rounded-full text-xs font-black uppercase tracking-wider border transition-all ${
            activeTab === 'upload'
              ? 'bg-[var(--theme)] text-black border-[var(--theme)]'
              : isLightMode
                ? 'bg-zinc-100 border-zinc-200 text-emerald-600 hover:bg-zinc-200'
                : 'bg-[#171a19]/90 border-white/15 text-[#22c55e] hover:bg-[#1e2220]'
          }`}
        >
          UPLOAD SOUND
        </button>

        <button
          onClick={() => {
            stopBoostPlayback();
            setActiveTab('tts');
          }}
          className={`flex-1 min-w-[115px] py-2 px-3 rounded-full text-xs font-black uppercase tracking-wider border transition-all ${
            activeTab === 'tts'
              ? 'bg-[var(--theme)] text-black border-[var(--theme)]'
              : isLightMode ? 'bg-zinc-100 border-zinc-200 text-zinc-600' : 'bg-zinc-900/90 border-white/15 text-zinc-400 hover:bg-zinc-800'
          }`}
        >
          Text-to-Speech
        </button>
      </div>

      {/* Feedback Notifications */}
      {errorMsg && (
        <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-bold">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold">
          {successMsg}
        </div>
      )}

      {/* Main Content Body */}
      <div className="flex-1 overflow-y-auto pr-1">
        {activeTab === 'tts' ? (
          <div className="space-y-4">
            <label className="block text-xs font-black uppercase tracking-wider opacity-70">
              Type Message to Speak
            </label>

            <textarea
              rows={3}
              value={ttsText}
              onChange={(e) => setTtsText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  playTtsMessage(ttsText);
                }
              }}
              placeholder="Type anything here and press Play Voice..."
              className={`w-full p-3 rounded-xl border text-xs font-medium outline-none resize-none transition-all ${
                isLightMode
                  ? 'bg-zinc-100 border-zinc-200 focus:border-[var(--theme)] text-zinc-900'
                  : 'bg-white/5 border-white/10 focus:border-[var(--theme)] text-white'
              }`}
            />

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => playTtsMessage(ttsText)}
                className="flex-1 py-3 rounded-xl bg-[var(--theme)] text-black font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 transition-transform active:scale-95"
              >
                <Play className="w-4 h-4 fill-black" />
                {isSpeakingTts ? 'Replay Voice' : 'Play Voice'}
              </button>

              {isSpeakingTts && (
                <button
                  type="button"
                  onClick={stopTtsSpeech}
                  className="px-4 py-3 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all"
                >
                  <Square className="w-3.5 h-3.5 fill-red-400" />
                  Stop
                </button>
              )}
            </div>
          </div>
        ) : activeTab === 'upload' ? (
          <form onSubmit={handleUpload} className="space-y-4">
            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-2 opacity-70">Sound Name</label>
              <input
                type="text"
                placeholder="e.g. Epic Win, Airhorn..."
                value={soundName}
                onChange={(e) => setSoundName(e.target.value)}
                className={`w-full p-3 rounded-xl border text-xs font-bold outline-none transition-all ${
                  isLightMode 
                    ? 'bg-zinc-100 border-zinc-200 focus:border-[var(--theme)] text-zinc-900' 
                    : 'bg-white/5 border-white/10 focus:border-[var(--theme)] text-white'
                }`}
              />
            </div>
            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-2 opacity-70">Audio File (MP3)</label>
              <input
                type="file"
                accept="audio/mp3,audio/*"
                onChange={(e) => setFile(e.target.files[0])}
                className={`w-full p-3 rounded-xl border text-xs file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-black file:bg-[var(--theme)] file:text-black cursor-pointer ${
                  isLightMode ? 'bg-zinc-100 border-zinc-200 text-zinc-700' : 'bg-white/5 border-white/10 text-zinc-300'
                }`}
              />
            </div>
            <button
              type="submit"
              disabled={uploading}
              className="w-full py-3 rounded-xl bg-[var(--theme)] text-black font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 transition-transform active:scale-95 disabled:opacity-50"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {uploading ? 'Uploading...' : 'Upload to Community'}
            </button>
          </form>
        ) : activeTab === 'favorites' ? (
          <div>
            {renderSearchBar()}
            {renderSoundGrid(
              filteredFavoriteSounds,
              'No favorite sounds yet. Tap the heart on any sound card to save it here!',
              `No favorite sounds match "${searchQuery}".`
            )}
          </div>
        ) : (
          <div>
            {renderSearchBar()}
            {renderSoundGrid(
              filteredLibrarySounds,
              'No sounds available yet. Upload one using the upload tab!',
              `No sounds match "${searchQuery}".`
            )}
          </div>
        )}
      </div>

      {/* Language Disclaimer Modal */}
      {pendingAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div
            className={`w-full max-w-sm p-5 rounded-2xl border shadow-2xl space-y-4 ${
              isLightMode
                ? 'bg-white border-zinc-200 text-zinc-900'
                : 'bg-zinc-900 border-white/15 text-zinc-100'
            }`}
          >
            <h3 className="text-sm font-black uppercase tracking-wider text-amber-400">
              Language Disclaimer
            </h3>
            <p className="text-xs leading-relaxed opacity-90">
              Disclaimer: <strong>"{pendingAction.sound.name}"</strong> contains strong language (the B-word).
            </p>
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer select-none opacity-90">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
                className="rounded border-zinc-400 accent-[var(--theme)] cursor-pointer"
              />
              <span>Don't show again</span>
            </label>
            <div className="flex gap-2 justify-end">
              <button
                onClick={closeDisclaimerModal}
                className={`px-3 py-2 rounded-xl text-xs font-black uppercase ${
                  isLightMode
                    ? 'bg-zinc-200 text-zinc-800'
                    : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                }`}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const actionToRun = pendingAction;
                  if (dontShowAgain) {
                    localStorage.setItem(DISCLAIMER_STORAGE_KEY, 'true');
                    setSkipDisclaimer(true);
                  }
                  closeDisclaimerModal();
                  if (actionToRun.type === 'boost') {
                    executePlayBoost(actionToRun.sound);
                  } else {
                    executeSoundToggle(actionToRun.sound);
                  }
                }}
                className="px-3 py-2 rounded-xl text-xs font-black uppercase bg-[var(--theme)] text-black"
              >
                Play Anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SoundboardCard;
