import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Send, RefreshCcw, Pencil, Trash2, Check, X, Headphones, CornerDownRight, Image as ImageIcon, Loader2, ArrowDown, Volume2 } from 'lucide-react'; 
import { ChatPrivacyModal } from './ChatPrivacyModal';
import { FriendViewModal } from './FriendViewModal';
import { ProfileAvatar } from './SettingsModal';
import { resolveDisplayName } from '../utils/chatIdentity';

const IS_CHAT_MAINTENANCE = false; 

const API_BASE_URL = 'https://capybara-science-backend.ljkl.workers.dev/api/messages';
const API_TYPING_URL = 'https://capybara-science-backend.ljkl.workers.dev/api/typing';
const LOCAL_CACHE_KEY = 'capy-chat-messages-cache';
const MAX_DATA_URL_LENGTH = 900_000;

let activeTtsAudio = null;

function stopActiveSpeech() {
  if (activeTtsAudio) {
    try {
      activeTtsAudio.pause();
      activeTtsAudio.src = '';
    } catch {}
    activeTtsAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

function splitTextForTts(input, maxLen = 180) {
  const clean = String(input || '').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks = [];
  let remaining = clean;

  while (remaining.length > maxLen) {
    let splitAt = remaining.lastIndexOf(' ', maxLen);
    if (splitAt <= 20) splitAt = maxLen;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function speakWithBrowserFallback(text, lang = 'en') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    const voices = window.speechSynthesis.getVoices();
    const matched = voices.find((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase()));
    if (matched) utterance.voice = matched;
    window.speechSynthesis.speak(utterance);
  } catch {}
}

function playGoogleTranslateVoice(rawText, lang = 'en') {
  const clean = String(rawText || '').trim();
  if (!clean) return;

  stopActiveSpeech();
  const chunks = splitTextForTts(clean, 180);
  if (chunks.length === 0) return;

  let index = 0;

  const playNextChunk = () => {
    if (index >= chunks.length) {
      activeTtsAudio = null;
      return;
    }

    const chunk = chunks[index];
    index += 1;

    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(lang)}&client=tw-ob&q=${encodeURIComponent(chunk)}`;
    const audio = new Audio(url);
    activeTtsAudio = audio;

    audio.onended = () => {
      playNextChunk();
    };

    audio.onerror = () => {
      activeTtsAudio = null;
      speakWithBrowserFallback(clean, lang);
    };

    audio.play().catch(() => {
      activeTtsAudio = null;
      speakWithBrowserFallback(clean, lang);
    });
  };

  playNextChunk();
}

function formatTimestamp(value) {
  if (!value) return '';

  let normalized = value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(trimmed)) {
      normalized = trimmed.replace(' ', 'T') + 'Z';
    } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(trimmed)) {
      normalized = trimmed + 'Z';
    }
  }

  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '';

  return date.toLocaleString('en-US', {
    month: 'numeric',
    day: 'numeric',
    year: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

function isImageUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:image/')) return true;
  if (!/^https?:\/\//i.test(trimmed)) return false;

  return (
    /\.(jpeg|jpg|gif|png|webp|svg|avif)(\?.*)?$/i.test(trimmed) ||
    /\/(image|images|gif|gifs|media|photo|photos)\b/i.test(trimmed) ||
    trimmed.includes('supabase.co/storage/v1/object/public/') ||
    trimmed.includes('i.imgur.com/') ||
    trimmed.includes('media.giphy.com/') ||
    trimmed.includes('i.giphy.com/') ||
    trimmed.includes('media.tenor.com/') ||
    trimmed.includes('c.tenor.com/') ||
    trimmed.includes('media.discordapp.net/') ||
    trimmed.includes('cdn.discordapp.com/')
  );
}

function getMessageImage(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const candidates = [
    msg.image_url,
    msg.gif_url,
    msg.media_url,
    msg.image,
    msg.attachment_url,
    isImageUrl(msg.content) ? msg.content : null
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}

function compressImageToDataUrl(file, maxDimension = 960, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (file.type === 'image/gif' || rawDataUrl.length <= MAX_DATA_URL_LENGTH) {
        resolve(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        try {
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const getPersistentId = () => {
  let id = localStorage.getItem('capy-uid');
  if (!id) {
    id = 'user_' + Math.random().toString(36).substring(2, 11);
    localStorage.setItem('capy-uid', id);
  }
  return id;
};

const getStoredAvatar = () => {
  return localStorage.getItem('capy-pfp') || 
         localStorage.getItem('capy-avatar') || 
         localStorage.getItem('user-avatar') || 
         localStorage.getItem('pfp') || '';
};

const getStoredFrame = () => {
  const f = localStorage.getItem('capy-selected-frame') || 
            localStorage.getItem('capy-frame') || 
            localStorage.getItem('frame');
  return (!f || f === 'null' || f === 'undefined' || f === 'none' || f === '') ? '' : f;
};

const getStoredEffect = () => {
  const e = localStorage.getItem('capy-selected-effect') || 
            localStorage.getItem('capy-effect') || 
            localStorage.getItem('effect');
  return (!e || e === 'null' || e === 'undefined' || e === 'none' || e === '') ? '' : e;
};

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

export function ChatCard({ 
  isLightMode, 
  gamesData = [], 
  ownPfp, 
  myAchievements = [], 
  userFavs = [], 
  userTimes = {},
  isInVoice = false,
  onToggleVoice,
  displayName
}) {
  const [username, setUsername] = useState(() => {
    return displayName || resolveDisplayName();
  });

  const [isJoined, setIsJoined] = useState(true);
  
  const [messages, setMessages] = useState(() => {
    try {
      const cached = localStorage.getItem(LOCAL_CACHE_KEY);
      const parsed = cached ? JSON.parse(cached) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  });

  const [liveProfiles, setLiveProfiles] = useState({});
  const [text, setText] = useState('');
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [selectedUserProfile, setSelectedUserProfile] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');

  const [replyingTo, setReplyingTo] = useState(null);
  const [typingUsers, setTypingUsers] = useState({});
  const [uploadingImage, setUploadingImage] = useState(false);
  const [pendingImageUrl, setPendingImageUrl] = useState('');
  const [lightboxImage, setLightboxImage] = useState(null);
  const [failedImages, setFailedImages] = useState({});
  const [profileVersion, setProfileVersion] = useState(0);

  const [isAtBottom, setIsAtBottom] = useState(true);
  const [hasNewMessagesBelow, setHasNewMessagesBelow] = useState(false);

  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const chatContainerRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const lastTypingPingRef = useRef(0);
  const isPollingRef = useRef(false);
  const prevMessageCountRef = useRef(messages.length);
  const myId = getPersistentId();

  useEffect(() => {
    return () => {
      stopActiveSpeech();
    };
  }, []);

  const scrollToBottom = useCallback((behavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
    setHasNewMessagesBelow(false);
    setIsAtBottom(true);
  }, []);

  const handleScroll = () => {
    const container = chatContainerRef.current;
    if (!container) return;
    const threshold = 80;
    const isBottom = container.scrollHeight - container.scrollTop - container.clientHeight <= threshold;
    setIsAtBottom(isBottom);
    if (isBottom) {
      setHasNewMessagesBelow(false);
    }
  };

  useEffect(() => {
    const handleProfileStorageChange = () => {
      setProfileVersion(v => v + 1);
      setLiveProfiles(prev => ({
        ...prev,
        [myId]: {
          avatar_url: ownPfp || getStoredAvatar(),
          frame_url: getStoredFrame(),
          effect_url: getStoredEffect(),
          username: resolveDisplayName()
        }
      }));
    };

    window.addEventListener('storage', handleProfileStorageChange);
    window.addEventListener('capy-profile-updated', handleProfileStorageChange);
    window.addEventListener('capy-pfp-updated', handleProfileStorageChange);
    window.addEventListener('capy-username-updated', handleProfileStorageChange);

    return () => {
      window.removeEventListener('storage', handleProfileStorageChange);
      window.removeEventListener('capy-profile-updated', handleProfileStorageChange);
      window.removeEventListener('capy-pfp-updated', handleProfileStorageChange);
      window.removeEventListener('capy-username-updated', handleProfileStorageChange);
    };
  }, [myId, ownPfp, username]);

  useEffect(() => {
    let lastKnownFrame = getStoredFrame();
    let lastKnownEffect = getStoredEffect();
    let lastKnownPfp = getStoredAvatar();
    let lastKnownName = username;

    const interval = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;

      const currentPfp = ownPfp || getStoredAvatar();
      const currentFrame = getStoredFrame();
      const currentEffect = getStoredEffect();
      const currentName = displayName || resolveDisplayName() || username;

      if (
        lastKnownPfp !== currentPfp ||
        lastKnownFrame !== currentFrame ||
        lastKnownEffect !== currentEffect ||
        lastKnownName !== currentName
      ) {
        lastKnownPfp = currentPfp;
        lastKnownFrame = currentFrame;
        lastKnownEffect = currentEffect;
        lastKnownName = currentName;

        setProfileVersion(v => v + 1);
        setLiveProfiles(prev => ({
          ...prev,
          [myId]: {
            avatar_url: currentPfp || null,
            frame_url: currentFrame,
            effect_url: currentEffect,
            username: currentName
          }
        }));

        try {
          await fetch(`${API_BASE_URL.replace('/messages', '')}/profile`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              user_id: myId,
              username: currentName,
              avatar_url: currentPfp || null,
              frame_url: currentFrame,
              effect_url: currentEffect
            })
          });
        } catch (err) {
          console.error('[ChatCard] DB Sync Error:', err);
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [myId, username, ownPfp, displayName]);
  
  useEffect(() => {
    if (displayName) {
      setUsername(displayName);
    }
  }, [displayName]);

  useEffect(() => {
    const handleNameUpdate = () => {
      const freshName = resolveDisplayName();
      if (freshName) {
        setUsername(freshName);
      }
    };

    window.addEventListener('capy-username-updated', handleNameUpdate);
    return () => window.removeEventListener('capy-username-updated', handleNameUpdate);
  }, []);

  const fetchMessages = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}?_t=${Date.now()}`, { cache: 'no-store' });
      const contentType = res.headers.get("content-type") || "";
      if (res.ok && contentType.includes("application/json")) {
        const rawData = await res.json();
        const data = Array.isArray(rawData)
          ? rawData
          : Array.isArray(rawData?.messages)
            ? rawData.messages
            : [];

        setMessages(prev => {
          const safePrev = Array.isArray(prev) ? prev : [];
          const pendingTemps = safePrev.filter(
            m => typeof m?.id === 'string' && m.id.startsWith('temp_')
          );
          const merged = pendingTemps.length > 0 ? [...data, ...pendingTemps] : data;

          if (JSON.stringify(safePrev) === JSON.stringify(merged)) return safePrev;
          try {
            localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(data));
          } catch (e) {}
          return merged;
        });

        const profilesMap = {};
        data.forEach(m => {
          if (m.user_id) {
            profilesMap[m.user_id] = {
              avatar_url: m.avatar_url,
              frame_url: m.frame_url,
              effect_url: m.effect_url,
              username: m.username
            };
          }
        });
        setLiveProfiles(prev => ({ ...profilesMap, ...prev }));
      }
    } catch (err) {
      // Ignore transient network errors
    }
  }, []);

  const fetchTypingStatus = useCallback(async () => {
    try {
      const typingRes = await fetch(`${API_TYPING_URL}?_t=${Date.now()}`, { cache: 'no-store' });
      const contentType = typingRes.headers.get("content-type") || "";
      if (typingRes.ok && contentType.includes("application/json")) {
        const typingList = await typingRes.json();
        const activeTyping = {};
        if (Array.isArray(typingList)) {
          typingList.forEach(t => {
            if (t.user_id && t.user_id !== myId) {
              activeTyping[t.user_id] = t.username || 'Someone';
            }
          });
        }
        setTypingUsers(prev => {
          if (JSON.stringify(prev) === JSON.stringify(activeTyping)) return prev;
          return activeTyping;
        });
      }
    } catch (err) {
      // Ignore transient network errors
    }
  }, [myId]);

  const pollData = useCallback(async () => {
    if (isPollingRef.current) return;
    isPollingRef.current = true;
    try {
      await Promise.all([fetchMessages(), fetchTypingStatus()]);
    } finally {
      isPollingRef.current = false;
    }
  }, [fetchMessages, fetchTypingStatus]);

  useEffect(() => {
    pollData();

    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        pollData();
      }
    }, 300);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        pollData();
      }
    };

    const handlePfpUpdated = () => {
      pollData();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('capy-pfp-updated', handlePfpUpdated);
    window.addEventListener('focus', pollData);

    return () => {
      clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('capy-pfp-updated', handlePfpUpdated);
      window.removeEventListener('focus', pollData);
    };
  }, [pollData]);

  useEffect(() => {
    const countIncreased = messages.length > prevMessageCountRef.current;
    prevMessageCountRef.current = messages.length;

    if (isAtBottom) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      setHasNewMessagesBelow(false);
    } else if (countIncreased) {
      setHasNewMessagesBelow(true);
    }
  }, [messages, typingUsers, pendingImageUrl, isAtBottom]);

  const handleTypingInput = (e) => {
    const val = e.target.value;
    setText(val);
    const isTypingNow = val.trim().length > 0;
    const now = Date.now();

    if (!isTypingNow) {
      lastTypingPingRef.current = 0;
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      fetch(API_TYPING_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: myId, username: username, is_typing: false })
      }).catch(() => {});
      return;
    }

    if (now - lastTypingPingRef.current > 800) {
      lastTypingPingRef.current = now;
      fetch(API_TYPING_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: myId, username: username, is_typing: true })
      }).catch(() => {});
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    typingTimeoutRef.current = setTimeout(() => {
      lastTypingPingRef.current = 0;
      fetch(API_TYPING_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: myId, username: username, is_typing: false })
      }).catch(() => {});
    }, 1800);
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please select a valid image or GIF file.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > 12 * 1024 * 1024) {
      alert('Image/GIF is too large (max 12MB). Try a smaller file or paste an image/GIF link.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadingImage(true);

    try {
      const processedUrl = await compressImageToDataUrl(file);
      if (processedUrl.length > 2_500_000) {
        alert('That GIF/image is too large to sync across devices. Try a smaller GIF or paste a direct image/GIF URL.');
      } else {
        setPendingImageUrl(processedUrl);
      }
    } catch (err) {
      console.error('Image upload failed:', err);
      alert('Could not read that image/GIF file.');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleJoinOrUpdate = async (e) => {
    e.preventDefault();
    const newName = e.target.username?.value.trim() || username;
    if (!newName) return;

    localStorage.setItem('capy-username', newName);
    localStorage.setItem('capy-display-name', newName);
    localStorage.setItem('username', newName);
    window.dispatchEvent(new Event('capy-username-updated'));
    window.dispatchEvent(new Event('capy-profile-updated'));
    setUsername(newName);
    setIsJoined(true);
    pollData();
  };

  const handleSpeakDraft = () => {
    const trimmed = text.trim();
    if (trimmed && !isImageUrl(trimmed)) {
      playGoogleTranslateVoice(trimmed, 'en');
    } else if (pendingImageUrl) {
      playGoogleTranslateVoice('Image attached', 'en');
    }
  };

  const handleSend = async () => {
    if (!text.trim() && !pendingImageUrl) return;

    const currentAvatar = ownPfp || getStoredAvatar();
    const currentFrame = getStoredFrame();
    const currentEffect = getStoredEffect();

    const messageText = text.trim();
    const attachedImage = pendingImageUrl || (isImageUrl(messageText) ? messageText : null);
    
    const currentReply = replyingTo ? {
      username: replyingTo.username || replyingTo.name || 'User',
      content: replyingTo.content || replyingTo.text || replyingTo.message || (getMessageImage(replyingTo) ? '[Image/GIF Attachment]' : ''),
      user_id: replyingTo.user_id,
      avatar_url: replyingTo.avatar_url || replyingTo.pfp || (liveProfiles[replyingTo.user_id]?.avatar_url) || ''
    } : null;

    setText(''); 
    setPendingImageUrl('');
    setReplyingTo(null);
    lastTypingPingRef.current = 0;

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    fetch(API_TYPING_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: myId, username: username, is_typing: false })
    }).catch(() => {});

    const tempId = 'temp_' + Date.now();
    const tempMessage = {
      id: tempId,
      username,
      content: messageText,
      image_url: attachedImage,
      user_id: myId,
      avatar_url: currentAvatar || null,
      frame_url: currentFrame || null,
      effect_url: currentEffect || null,
      created_at: new Date().toISOString(),
      reply_to: currentReply
    };
    
    setMessages(prev => {
      const next = [...prev, tempMessage];
      try { localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(next)); } catch (e) {}
      return next;
    });
    setIsAtBottom(true);
    setHasNewMessagesBelow(false);

    try {
      const res = await fetch(API_BASE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          content: messageText,
          image_url: attachedImage,
          user_id: myId,
          avatar_url: currentAvatar || null,
          frame_url: currentFrame || null,
          effect_url: currentEffect || null,
          reply_to: currentReply
        })
      });

      if (res.ok) {
        const savedMessage = await res.json().catch(() => null);
        if (savedMessage && typeof savedMessage === 'object') {
          const normalizedSaved = {
            ...tempMessage,
            ...savedMessage,
            image_url: savedMessage.image_url || attachedImage
          };
          setMessages(prev => prev.map(m => m.id === tempId ? normalizedSaved : m));
        }
        await fetchMessages();
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(`Server Error (${res.status}): ${errData.error || 'Failed to save message'}`);
        setMessages(prev => prev.filter(m => m.id !== tempId));
      }
    } catch (err) {
      alert(`Network/Fetch Error: ${err.message}.`);
      setMessages(prev => prev.filter(m => m.id !== tempId));
    }
  };

  const handleSaveEdit = async (id) => {
    if (!editText.trim()) return;

    const updatedText = editText.trim();
    setMessages(prev => prev.map(m => m.id === id ? { ...m, content: updatedText, is_edited: true } : m));
    setEditingId(null);
    setEditText('');

    try {
      await fetch(`${API_BASE_URL}/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: updatedText, user_id: myId })
      });
    } catch (err) {
      console.error('Failed to update message:', err);
    }

    pollData();
  };

  const handleDeleteMessage = async (id) => {
    setMessages(prev => prev.filter(m => m.id !== id));
    if (editingId === id) setEditingId(null);

    try {
      await fetch(`${API_BASE_URL}/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: myId })
      });
    } catch (err) {
      console.error('Failed to delete message:', err);
    }

    pollData();
  };

  const handleOpenProfile = (m) => {
    const isSelf = Boolean(m.user_id && m.user_id === myId);

    const liveFavs = isSelf ? userFavs : (m.favs || []);
    const liveAchievements = isSelf ? myAchievements : (m.achievements || []);
    const liveTimes = isSelf ? userTimes : (m.times || {});

    const isValidImg = (url) => url && typeof url === 'string' && !url.includes('i.imgur.com/7gK1QvK.png') && url.trim() !== '';

    const livePfp = isValidImg(m.avatar_url) 
      ? m.avatar_url 
      : (isSelf ? (ownPfp || getStoredAvatar()) : (liveProfiles[m.user_id]?.avatar_url || ''));

    const liveFrame = isSelf ? getStoredFrame() : (liveProfiles[m.user_id]?.frame_url || m.frame_url || '');
    const liveEffect = isSelf ? getStoredEffect() : (liveProfiles[m.user_id]?.effect_url || m.effect_url || '');

    setSelectedUserProfile({
      isOwnProfile: isSelf,
      friend: {
        name: m.username,
        displayName: m.username,
        favs: liveFavs,
        f: liveFavs,
        times: liveTimes,
        t: liveTimes,
        achievements: liveAchievements,
        a: liveAchievements,
        pfp: livePfp,
        frameUrl: liveFrame,
        effectUrl: liveEffect,
        code: generateFriendCode(m.username, livePfp, liveFavs, liveTimes, liveAchievements),
        decoded: {
          n: m.username,
          p: livePfp,
          f: liveFavs,
          a: liveAchievements,
          t: liveTimes
        }
      }
    });
  };
  
  return (
    <div className={`group relative overflow-hidden rounded-2xl border transition-all duration-300 ${
      isLightMode ? 'bg-white border-black/5 shadow-sm' : 'bg-[#0f0f11] border-white/5 hover:border-[var(--theme)]/50'
    } p-5 h-full flex flex-col gap-4`}>
      
      <div className="flex items-center justify-between pb-1 border-b border-white/5">
        <div className="flex items-center gap-2">
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-[var(--theme)]">
            Chat
          </h3>
          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[9px] font-bold uppercase tracking-wider">
            Online
          </span>
        </div>
        
        <div className="flex items-center gap-2">
          {isJoined && onToggleVoice && (
            <button
              type="button"
              onClick={onToggleVoice}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 border transition-all ${
                isInVoice
                  ? 'bg-emerald-500 text-black border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                  : 'bg-white/5 border-white/10 hover:bg-white/10 text-zinc-300'
              }`}
              title={isInVoice ? "Leave Voice Channel" : "Join Voice Channel"}
            >
              <Headphones className="w-3 h-3"/>
              {isInVoice ? 'In Voice' : 'Join Voice'}
            </button>
          )}

          {isJoined && (
            <button 
              onClick={() => setIsJoined(false)} 
              className="text-zinc-200 hover:text-[var(--theme)] p-1 hover:bg-white/5 rounded-md transition-all outline-none"
              title="Change Identity"
            >
              <RefreshCcw className="w-3.5 h-3.5"/>
            </button>
          )}
        </div>
      </div>

      {!isJoined ? (
        <form onSubmit={handleJoinOrUpdate} className="flex flex-col gap-3 my-auto">
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-zinc-200">Change Name</p>
            <input 
              name="username"
              type="text"
              defaultValue={username}
              placeholder="Enter Custom Handle..."
              className={`w-full text-xs p-3 rounded-xl border outline-none ${
                isLightMode ? 'bg-black/5 border-black/10 text-black' : 'bg-white/5 border-white/10 text-zinc-100'
              }`}
            />
          </div>
          <button type="submit" className="w-full py-3 bg-[var(--theme)] text-black font-bold text-[10px] rounded-xl hover:scale-[1.02] active:scale-95 transition-all">
            {username ? "Update Name" : "AUTHORIZE ACCESS"}
          </button>
        </form>
      ) : (
        <div className="flex flex-col h-full gap-3 overflow-hidden relative">
          <div 
            ref={chatContainerRef}
            onScroll={handleScroll}
            className={`flex-1 overflow-y-auto rounded-xl p-3 text-[11px] font-sans space-y-3 ${isLightMode ? 'bg-black/5' : 'bg-black/45'}`}
          >
            {messages.length === 0 ? (
              <div className="text-zinc-400 italic text-[10px] font-mono text-center py-4">Waiting for Messages...</div>
            ) : (
              messages.map((m, i) => {
                const _v = profileVersion; 

                const isOwner = Boolean(m.user_id && m.user_id === myId);
                const isEditingThis = editingId === m.id;

                const resolvedProfile = liveProfiles[m.user_id] || {};
                const avatarUrlToUse = isOwner 
                  ? (ownPfp || getStoredAvatar() || m.avatar_url || '') 
                  : (resolvedProfile.avatar_url || m.avatar_url || '');

                const frameUrlToUse = isOwner 
                  ? getStoredFrame() 
                  : (resolvedProfile.frame_url || m.frame_url || '');

                const effectUrlToUse = isOwner 
                  ? getStoredEffect() 
                  : (resolvedProfile.effect_url || m.effect_url || '');

                const displayNameToUse = isOwner
                  ? username
                  : (resolvedProfile.username || m.username);

                const rawInlineImage = getMessageImage(m);
                const msgKey = m.id ?? `${i}-${m.created_at ?? ''}`;
                const hasInlineImage = rawInlineImage && !failedImages[msgKey] ? rawInlineImage : null;
                const spokenText = m.content && !isImageUrl(m.content) ? m.content : '';

                const replyObj = m.reply_to || (m.reply_to_username ? {
                  username: m.reply_to_username,
                  content: m.reply_to_content || '',
                  avatar_url: m.reply_to_avatar || ''
                } : null);

                return (
                  <div key={msgKey} className="group/msg flex flex-col text-left relative pt-3 pb-1">
                    <div className="flex items-start gap-2 relative">
                      {replyObj && (
                        <svg className="absolute -left-5 -top-3 w-4 h-5 text-zinc-500 overflow-visible pointer-events-none z-10" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 16 16">
                          <path d="M 16 16 V 6 C 16 2.5 13.5 0 10 0 H 0" />
                        </svg>
                      )}

                      <button 
                        onClick={() => handleOpenProfile(m)}
                        className="cursor-pointer hover:opacity-80 transition-opacity focus:outline-none flex-shrink-0"
                      >
                        <div className="w-8 h-8 flex items-center justify-center flex-shrink-0">
                          <ProfileAvatar effectUrl={effectUrlToUse} frameUrl={frameUrlToUse} pfpUrl={avatarUrlToUse} size="w-8 h-8"/>
                        </div>
                      </button>

                      <div className="flex-1 min-w-0">
                        {replyObj && (
                          <div className="flex items-center gap-1.5 mb-1 text-[11px] text-zinc-400">
                            {replyObj.avatar_url && (
                              <img src={replyObj.avatar_url} alt="" className="w-3.5 h-3.5 rounded-full object-cover shrink-0" />
                            )}
                            <span className="font-bold text-zinc-300 hover:underline cursor-pointer shrink-0">
                              {replyObj.username}
                            </span>
                            <span className="truncate opacity-80 font-normal">
                              {replyObj.content || replyObj.text}
                            </span>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              onClick={() => handleOpenProfile(m)}
                              className="text-[var(--theme)] font-bold text-xs hover:underline cursor-pointer focus:outline-none"
                            >
                              {displayNameToUse}
                            </button>
                            <span className="text-[9px] text-zinc-400 font-sans">
                              {formatTimestamp(m.created_at)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            {spokenText && (
                              <button
                                type="button"
                                onClick={() => playGoogleTranslateVoice(spokenText, 'en')}
                                className="opacity-0 group-hover/msg:opacity-100 p-1 hover:bg-white/10 rounded text-zinc-400 hover:text-[var(--theme)] transition-all"
                                title="Speak message"
                              >
                                <Volume2 className="w-3 h-3"/>
                              </button>
                            )}

                            <button
                              onClick={() => setReplyingTo(m)}
                              className="opacity-0 group-hover/msg:opacity-100 p-1 hover:bg-white/10 rounded text-zinc-400 hover:text-[var(--theme)] transition-all"
                              title="Reply to message"
                            >
                              <CornerDownRight className="w-3 h-3"/>
                            </button>

                            {isOwner && !isEditingThis && (
                              <div className="flex items-center gap-1 opacity-0 group-hover/msg:opacity-100 transition-opacity">
                                <button
                                  onClick={() => {
                                    setEditingId(m.id);
                                    setEditText(m.content);
                                  }}
                                  className="p-1 hover:bg-white/10 rounded text-zinc-400 hover:text-white transition-all"
                                  title="Edit message"
                                >
                                  <Pencil className="w-3 h-3"/>
                                </button>
                                <button
                                  onClick={() => handleDeleteMessage(m.id)}
                                  className="p-1 hover:bg-white/10 rounded text-zinc-400 hover:text-red-400 transition-all"
                                  title="Delete message"
                                >
                                  <Trash2 className="w-3 h-3"/>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {isEditingThis ? (
                          <div className="mt-1 flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveEdit(m.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className={isLightMode ? 'bg-white border-black/20 text-black px-2 py-1 rounded text-xs outline-none' : 'bg-white/10 border-white/20 text-white px-2 py-1 rounded text-xs outline-none'}
                              autoFocus
                            />
                            <button onClick={() => handleSaveEdit(m.id)} className="p-1 hover:bg-white/10 rounded text-emerald-400">
                              <Check className="w-3.5 h-3.5"/>
                            </button>
                            <button onClick={() => setEditingId(null)} className="p-1 hover:bg-white/10 rounded text-zinc-400">
                              <X className="w-3.5 h-3.5"/>
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {m.content && (!hasInlineImage || m.content.trim() !== hasInlineImage) && (
                              <p className={`mt-0.5 text-xs break-words leading-relaxed ${isLightMode ? 'text-black' : 'text-zinc-100'}`}>
                                {m.content}
                                {m.is_edited && (
                                  <span className="text-[10px] text-zinc-500 font-normal ml-1 select-none">
                                    (edited)
                                  </span>
                                )}
                              </p>
                            )}

                            {hasInlineImage && (
                              <div className="mt-1.5 max-w-[220px] rounded-xl overflow-hidden border border-white/10 bg-black/40 group/img relative">
                                <img 
                                  src={hasInlineImage} 
                                  alt="Chat attachment"
                                  loading="eager"
                                  onError={() => setFailedImages(prev => ({ ...prev, [msgKey]: true }))}
                                  className="w-full h-auto object-cover max-h-48 rounded-xl hover:scale-105 transition-transform cursor-pointer"
                                  onClick={() => setLightboxImage(hasInlineImage)}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {hasNewMessagesBelow && (
            <button
              type="button"
              onClick={() => scrollToBottom('smooth')}
              className="self-center flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--theme)] text-black text-[10px] font-black uppercase shadow-lg hover:opacity-90 transition-opacity"
            >
              <ArrowDown className="w-3 h-3" /> New Messages
            </button>
          )}

          {Object.keys(typingUsers).length > 0 && (
            <div className="text-[10px] text-[var(--theme)] italic px-1 animate-pulse">
              {Object.values(typingUsers).join(', ')} {Object.values(typingUsers).length === 1 ? 'is' : 'are'} typing...
            </div>
          )}

          {pendingImageUrl && (
            <div className="flex items-center justify-between bg-white/5 border border-white/10 p-2 rounded-xl text-xs">
              <div className="flex items-center gap-2 truncate text-zinc-300">
                <img src={pendingImageUrl} alt="Attachment Preview" className="w-8 h-8 object-cover rounded-lg border border-white/10" />
                <span className="text-[10px] font-bold text-[var(--theme)]">Image/GIF Attached</span>
              </div>
              <button 
                onClick={() => setPendingImageUrl('')}
                className="text-zinc-500 hover:text-red-400 font-bold p-1"
              >
                ✕
              </button>
            </div>
          )}

          {replyingTo && (
            <div className="flex items-center justify-between bg-white/5 border border-white/10 px-3 py-1.5 rounded-xl text-xs">
              <div className="flex items-center gap-2 truncate text-zinc-300">
                <CornerDownRight className="w-3 h-3 text-[var(--theme)] shrink-0" />
                <span className="font-bold text-[var(--theme)]">Replying to {replyingTo.username}:</span>
                <span className="truncate opacity-75">{replyingTo.content}</span>
              </div>
              <button 
                onClick={() => setReplyingTo(null)}
                className="text-zinc-500 hover:text-white ml-2 font-bold"
              >
                ✕
              </button>
            </div>
          )}
          
          <div className="relative flex items-center gap-1.5">
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleFileSelect} 
              accept="image/*" 
              className="hidden" 
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingImage}
              className="p-2.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-[var(--theme)] transition-all flex items-center justify-center shrink-0"
              title="Attach Image"
            >
              {uploadingImage ? (
                <Loader2 className="w-4 h-4 animate-spin text-[var(--theme)]" />
              ) : (
                <ImageIcon className="w-4 h-4" />
              )}
            </button>

            <div className="relative flex-1 flex items-center">
              <input 
                value={text}
                onChange={handleTypingInput}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                placeholder="Message..."
                className={`w-full text-xs p-2.5 pr-16 rounded-lg border outline-none ${
                  isLightMode ? 'bg-black/5 border-black/10 text-black' : 'bg-white/5 border-white/10 text-zinc-100'
                }`}
              />
              <button
                type="button"
                onClick={handleSpeakDraft}
                className="absolute right-8 top-1/2 -translate-y-1/2 p-1.5 hover:bg-white/10 rounded-md transition-all text-zinc-400 hover:text-[var(--theme)]"
                title="Speak typed message"
              >
                <Volume2 className="w-4 h-4"/>
              </button>
              <button
                type="button"
                onClick={handleSend}
                className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 hover:bg-white/10 rounded-md transition-all text-[var(--theme)]"
              >
                <Send className="w-4 h-4"/>
              </button>
            </div>
          </div>
        </div>
      )}

      {lightboxImage && (
        <div 
          className="fixed inset-0 z-[700] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div className="relative max-w-3xl max-h-[90vh] flex flex-col items-center" onClick={e => e.stopPropagation()}>
            <button 
              onClick={() => setLightboxImage(null)}
              className="absolute -top-10 right-0 text-white/70 hover:text-white transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
            <img 
              src={lightboxImage} 
              alt="Full Preview" 
              className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl border border-white/10"
            />
          </div>
        </div>
      )}

      <div className="text-center mt-1">
        <button 
          type="button"
          onClick={() => setShowPrivacy(true)}
          className="text-[9px] text-zinc-400 hover:text-zinc-200 underline tracking-wide transition-colors uppercase font-mono rounded px-1"
        >
          Privacy & Data Notice
        </button>
      </div>

      <ChatPrivacyModal isOpen={showPrivacy} onClose={() => setShowPrivacy(false)} />

      {selectedUserProfile && (
        <FriendViewModal 
          friend={selectedUserProfile.friend} 
          gamesData={gamesData} 
          isOwnProfile={selectedUserProfile.isOwnProfile} 
          myAchievements={myAchievements} 
          ownPfp={selectedUserProfile.isOwnProfile ? (ownPfp || getStoredAvatar()) : selectedUserProfile.friend?.decoded?.p}
          onClose={() => setSelectedUserProfile(null)}
        />
      )}
    </div>
  );
}

export default ChatCard;
