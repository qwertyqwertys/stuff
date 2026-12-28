const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function safeParseJson(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function isCapyToken(value) {
  return String(value || "").trim().startsWith("CAPY1-");
}

function decodeFriendCodeId(code) {
  const clean = String(code || "").trim();
  if (!clean) return "";
  try {
    let payload = clean;
    if (isCapyToken(clean)) {
      payload = clean.slice("CAPY1-".length).split(".")[0] || "";
    }
    let base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    while (base64.length % 4 !== 0) base64 += "=";
    const jsonStr = decodeURIComponent(escape(atob(base64)));
    const parsed = JSON.parse(jsonStr);
    return String(parsed?.user_id || parsed?.id || "").trim();
  } catch {
    return "";
  }
}

function canonicalUserId(rawId, code) {
  const cleanId = String(rawId || "").trim();
  const decodedId = decodeFriendCodeId(code);
  if (decodedId) return decodedId;
  if (cleanId && !isCapyToken(cleanId)) return cleanId;
  return cleanId || String(code || "").trim();
}

async function ensureSchema(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS profiles (
      user_id TEXT PRIMARY KEY,
      friend_code TEXT,
      username TEXT DEFAULT 'Anonymous',
      avatar_url TEXT,
      frame_url TEXT,
      effect_url TEXT,
      favorites_json TEXT DEFAULT '[]',
      playtimes_json TEXT DEFAULT '{}',
      achievements_json TEXT DEFAULT '[]',
      is_typing INTEGER DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now'))
    )`
  ).run();

  await db.prepare(
    `CREATE TABLE IF NOT EXISTS friends (
      owner_user_id TEXT NOT NULL,
      friend_user_id TEXT NOT NULL,
      friend_code TEXT,
      friend_name TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (owner_user_id, friend_user_id)
    )`
  ).run();

  const cols = await db.prepare(`PRAGMA table_info(profiles)`).all();
  const names = new Set((cols?.results || []).map((c) => c.name));

  const alters = [
    ["friend_code", "ALTER TABLE profiles ADD COLUMN friend_code TEXT"],
    ["favorites_json", "ALTER TABLE profiles ADD COLUMN favorites_json TEXT DEFAULT '[]'"],
    ["playtimes_json", "ALTER TABLE profiles ADD COLUMN playtimes_json TEXT DEFAULT '{}'"],
    ["achievements_json", "ALTER TABLE profiles ADD COLUMN achievements_json TEXT DEFAULT '[]'"],
    ["is_typing", "ALTER TABLE profiles ADD COLUMN is_typing INTEGER DEFAULT 0"],
    ["updated_at", "ALTER TABLE profiles ADD COLUMN updated_at TEXT"],
  ];

  for (const [col, sql] of alters) {
    if (!names.has(col)) {
      try {
        await db.prepare(sql).run();
      } catch (err) {
        if (!String(err?.message || "").toLowerCase().includes("duplicate column")) {
          console.warn(`[worker] Failed adding column ${col}:`, err);
        }
      }
    }
  }
}

async function resolveProfileUserId(db, { userId, code }) {
  const cleanId = String(userId || "").trim();
  const cleanCode = String(code || "").trim();
  const decodedId = decodeFriendCodeId(cleanCode);
  const candidateIds = [decodedId, cleanId].filter((v) => v && !isCapyToken(v));

  for (const id of candidateIds) {
    const byId = await db
      .prepare(`SELECT user_id FROM profiles WHERE user_id = ?`)
      .bind(id)
      .first();
    if (byId?.user_id) return byId.user_id;
  }

  if (cleanCode) {
    const byCode = await db
      .prepare(`SELECT user_id FROM profiles WHERE friend_code = ? OR user_id = ?`)
      .bind(cleanCode, cleanCode)
      .first();
    if (byCode?.user_id) return byCode.user_id;
  }

  return candidateIds[0] || cleanId || cleanCode || "";
}

async function getFriendsForUser(db, userId) {
  if (!userId) return [];
  const { results } = await db.prepare(
    `SELECT f.friend_user_id AS id,
            COALESCE(p.friend_code, f.friend_code, f.friend_user_id) AS code,
            COALESCE(NULLIF(p.username, ''), NULLIF(f.friend_name, ''), 'Capy Friend') AS name,
            p.avatar_url AS avatar
     FROM friends f
     LEFT JOIN profiles p ON p.user_id = f.friend_user_id
     WHERE f.owner_user_id = ?
     ORDER BY f.created_at DESC`
  ).bind(userId).all();

  const byKey = new Map();
  for (const row of results || []) {
    const decodedFromCode = decodeFriendCodeId(row.code);
    const decodedFromId = decodeFriendCodeId(row.id);
    const canonId = decodedFromCode || decodedFromId || canonicalUserId(row.id, row.code);
    const nameKey = String(row.name || "").trim().toLowerCase();
    const key = canonId && !isCapyToken(canonId)
      ? `id:${canonId.toLowerCase()}`
      : (nameKey && nameKey !== "capy friend" ? `name:${nameKey}` : `code:${String(row.code || row.id).toLowerCase()}`);

    const prev = byKey.get(key);
    const bestId =
      (row.id && !isCapyToken(row.id) ? row.id : "") ||
      (prev?.id && !isCapyToken(prev.id) ? prev.id : "") ||
      row.id ||
      prev?.id;

    const bestCode =
      (isCapyToken(row.code) ? row.code : "") ||
      (isCapyToken(prev?.code) ? prev.code : "") ||
      row.code ||
      prev?.code;

    byKey.set(key, {
      id: bestId,
      code: bestCode,
      name: (row.name && row.name !== "Capy Friend" ? row.name : prev?.name) || "Capy Friend",
      avatar: row.avatar || prev?.avatar || "",
    });
  }

  return Array.from(byKey.values());
}

async function buildProfilePayload(db, { userId, code }) {
  const resolvedId = await resolveProfileUserId(db, { userId, code });
  const row = resolvedId
    ? await db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).bind(resolvedId).first()
    : null;

  const friendsList = await getFriendsForUser(db, resolvedId);
  const achievements = safeParseJson(row?.achievements_json, []);

  return {
    user_id: row?.user_id || resolvedId || "",
    friend_code: row?.friend_code || code || "",
    username: row?.username || "Capy Friend",
    avatar_url: row?.avatar_url || null,
    frame_url: row?.frame_url || null,
    effect_url: row?.effect_url || null,
    favorites: safeParseJson(row?.favorites_json, []),
    playtimes: safeParseJson(row?.playtimes_json, {}),
    achievements,
    trophies: achievements,
    friends: friendsList,
  };
}

async function upsertFriendEdge(db, ownerUserId, friendUserId, friendCode, friendName) {
  const ownerId = canonicalUserId(ownerUserId, "");
  const friendId = canonicalUserId(friendUserId, friendCode);
  if (!ownerId || !friendId || ownerId === friendId) return;

  const cleanName = String(friendName || "").trim();
  await db.prepare(
    `INSERT INTO friends (owner_user_id, friend_user_id, friend_code, friend_name)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(owner_user_id, friend_user_id) DO UPDATE SET
       friend_code = COALESCE(NULLIF(excluded.friend_code, ''), friends.friend_code),
       friend_name = COALESCE(NULLIF(excluded.friend_name, ''), friends.friend_name)`
  ).bind(
    ownerId,
    friendId,
    String(friendCode || "").trim() || friendId,
    cleanName || "Capy Friend"
  ).run();
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    if (!env || !env.DB) {
      return jsonResponse({ error: "Database binding DB is missing." }, 500);
    }

    try {
      await ensureSchema(env.DB);
      const url = new URL(request.url);

      if (url.pathname === "/api/messages" && request.method === "GET") {
        const { results } = await env.DB.prepare(
          `SELECT m.*,
                  COALESCE(p.username, m.username) as username,
                  COALESCE(p.avatar_url, m.avatar_url) as avatar_url,
                  COALESCE(p.frame_url, m.frame_url) as frame_url,
                  COALESCE(p.effect_url, m.effect_url) as effect_url
           FROM messages m
           LEFT JOIN profiles p ON m.user_id = p.user_id
           ORDER BY datetime(m.created_at) ASC`
        ).all();

        return jsonResponse(results || []);
      }

      if (url.pathname === "/api/messages" && request.method === "POST") {
        const body = await request.json();
        const id = Date.now().toString();
        const {
          username,
          content,
          image_url,
          user_id,
          avatar_url,
          frame_url,
          effect_url,
          reply_to,
        } = body;

        await env.DB.prepare(
          `INSERT INTO messages (id, username, content, image_url, user_id, avatar_url, frame_url, effect_url, reply_to)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          id,
          username || "Anonymous",
          content || "",
          image_url || null,
          user_id || null,
          avatar_url || null,
          frame_url || null,
          effect_url || null,
          reply_to ? JSON.stringify(reply_to) : null
        ).run();

        if (user_id) {
          await env.DB.prepare(`UPDATE profiles SET is_typing = 0 WHERE user_id = ?`).bind(user_id).run();
        }

        const { results } = await env.DB.prepare("SELECT * FROM messages WHERE id = ?").bind(id).all();
        return jsonResponse(results[0] || { success: true }, 201);
      }

      if (url.pathname === "/api/profile" && request.method === "GET") {
        const code = url.searchParams.get("code") || "";
        const userId = url.searchParams.get("user_id") || "";
        if (!code && !userId) {
          return jsonResponse({ error: "code or user_id is required" }, 400);
        }

        const profile = await buildProfilePayload(env.DB, { userId, code });
        return jsonResponse({ profile });
      }

      if (url.pathname === "/api/profile" && request.method === "PUT") {
        const body = await request.json();
        const {
          user_id,
          friend_code,
          username,
          avatar_url,
          frame_url,
          effect_url,
          favorites,
          playtimes,
          achievements,
          trophies,
          friends: bodyFriends,
        } = body;

        const targetUserId = canonicalUserId(user_id, friend_code);
        if (!targetUserId) {
          return jsonResponse({ error: "user_id is required" }, 400);
        }

        const existing = await env.DB
          .prepare("SELECT * FROM profiles WHERE user_id = ?")
          .bind(targetUserId)
          .first();

        const incomingAchievements = Array.isArray(achievements)
          ? achievements
          : Array.isArray(trophies)
            ? trophies
            : null;

        const nextFavoritesJson = Array.isArray(favorites)
          ? JSON.stringify(favorites.map(String))
          : (existing?.favorites_json || "[]");

        const nextPlaytimesJson = playtimes && typeof playtimes === "object"
          ? JSON.stringify(playtimes)
          : (existing?.playtimes_json || "{}");

        const nextAchievementsJson = incomingAchievements
          ? JSON.stringify(incomingAchievements)
          : (existing?.achievements_json || "[]");

        const nextFriendCode = String(friend_code || "").trim() || existing?.friend_code || targetUserId;
        const nextUsername = username !== undefined
          ? (String(username || "").trim() || "Anonymous")
          : (existing?.username || "Anonymous");
        const nextAvatar = avatar_url !== undefined ? avatar_url : (existing?.avatar_url || null);
        const nextFrame = frame_url !== undefined ? frame_url : (existing?.frame_url || null);
        const nextEffect = effect_url !== undefined ? effect_url : (existing?.effect_url || null);

        if (existing) {
          await env.DB.prepare(
            `UPDATE profiles
             SET username = ?,
                 avatar_url = ?,
                 frame_url = ?,
                 effect_url = ?,
                 friend_code = ?,
                 favorites_json = ?,
                 playtimes_json = ?,
                 achievements_json = ?,
                 updated_at = datetime('now')
             WHERE user_id = ?`
          ).bind(
            nextUsername,
            nextAvatar,
            nextFrame,
            nextEffect,
            nextFriendCode,
            nextFavoritesJson,
            nextPlaytimesJson,
            nextAchievementsJson,
            targetUserId
          ).run();
        } else {
          await env.DB.prepare(
            `INSERT INTO profiles (
               user_id, friend_code, username, avatar_url, frame_url, effect_url,
               favorites_json, playtimes_json, achievements_json, is_typing, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, datetime('now'))`
          ).bind(
            targetUserId,
            nextFriendCode,
            nextUsername,
            nextAvatar,
            nextFrame,
            nextEffect,
            nextFavoritesJson,
            nextPlaytimesJson,
            nextAchievementsJson
          ).run();
        }

        if (Array.isArray(bodyFriends)) {
          for (const f of bodyFriends) {
            if (!f) continue;
            const fid = canonicalUserId(f.id, f.code);
            if (!fid || fid === targetUserId) continue;
            await upsertFriendEdge(env.DB, targetUserId, fid, f.code, f.name);
          }
        }

        const profile = await buildProfilePayload(env.DB, { userId: targetUserId, code: nextFriendCode });
        return jsonResponse({ success: true, message: "Profile updated successfully", profile });
      }

      if (url.pathname === "/api/friends/add" && request.method === "POST") {
        const body = await request.json();
        const actorCode = String(body.actor_code || "").trim();
        const actorUserId = canonicalUserId(body.actor_user_id || body.actor_unique_id, actorCode);
        const actorName = String(body.actor_name || "").trim();

        const targetRawId = String(body.target_user_id || "").trim();
        const targetCode = String(body.target_code || "").trim();
        const targetName = String(body.target_name || "").trim();
        const resolvedTargetId = await resolveProfileUserId(env.DB, {
          userId: canonicalUserId(targetRawId, targetCode),
          code: targetCode,
        }) || canonicalUserId(targetRawId, targetCode);

        if (!actorUserId || !resolvedTargetId) {
          return jsonResponse({ error: "actor and target are required" }, 400);
        }

        await env.DB.prepare(
          `INSERT OR IGNORE INTO profiles (user_id, friend_code, username, is_typing, updated_at)
           VALUES (?, ?, ?, 0, datetime('now'))`
        ).bind(actorUserId, actorCode || actorUserId, actorName || "Capy Friend").run();

        await env.DB.prepare(
          `INSERT OR IGNORE INTO profiles (user_id, friend_code, username, is_typing, updated_at)
           VALUES (?, ?, ?, 0, datetime('now'))`
        ).bind(resolvedTargetId, targetCode || resolvedTargetId, targetName || "Capy Friend").run();

        const actorProfile = await env.DB
          .prepare(`SELECT username, friend_code FROM profiles WHERE user_id = ?`)
          .bind(actorUserId)
          .first();
        const targetProfile = await env.DB
          .prepare(`SELECT username, friend_code FROM profiles WHERE user_id = ?`)
          .bind(resolvedTargetId)
          .first();

        const effectiveActorName = actorName || actorProfile?.username || "Capy Friend";
        const effectiveTargetName = targetName || targetProfile?.username || "Capy Friend";

        await upsertFriendEdge(
          env.DB,
          resolvedTargetId,
          actorUserId,
          actorCode || actorProfile?.friend_code || actorUserId,
          effectiveActorName
        );

        await upsertFriendEdge(
          env.DB,
          actorUserId,
          resolvedTargetId,
          targetCode || targetProfile?.friend_code || resolvedTargetId,
          effectiveTargetName
        );

        return jsonResponse({
          success: true,
          actor_user_id: actorUserId,
          target_user_id: resolvedTargetId,
        });
      }

      if (url.pathname === "/api/friends/remove" && request.method === "POST") {
        const body = await request.json();
        const actorCode = String(body.actor_code || "").trim();
        const actorUserId = canonicalUserId(body.actor_user_id, actorCode);
        const targetCode = String(body.target_code || "").trim();
        const targetUserId = await resolveProfileUserId(env.DB, {
          userId: canonicalUserId(body.target_user_id, targetCode),
          code: targetCode,
        });

        if (actorUserId && targetUserId) {
          await env.DB.prepare(
            `DELETE FROM friends WHERE owner_user_id = ? AND friend_user_id = ?`
          ).bind(actorUserId, targetUserId).run();
        }

        return jsonResponse({ success: true });
      }

      if (url.pathname === "/api/typing" && request.method === "POST") {
        const body = await request.json();
        const { user_id, username, is_typing } = body;

        if (user_id) {
          const existing = await env.DB.prepare("SELECT user_id FROM profiles WHERE user_id = ?").bind(user_id).first();
          if (existing) {
            await env.DB.prepare(
              `UPDATE profiles SET is_typing = ?, username = ?, updated_at = datetime('now') WHERE user_id = ?`
            ).bind(is_typing ? 1 : 0, username || "Anonymous", user_id).run();
          } else {
            await env.DB.prepare(
              `INSERT INTO profiles (user_id, username, is_typing, updated_at) VALUES (?, ?, ?, datetime('now'))`
            ).bind(user_id, username || "Anonymous", is_typing ? 1 : 0).run();
          }
        }

        return jsonResponse({ success: true });
      }

      if (url.pathname === "/api/typing" && request.method === "GET") {
        const { results } = await env.DB.prepare(
          `SELECT user_id, username FROM profiles WHERE is_typing = 1`
        ).all();

        return jsonResponse(results || []);
      }

      if (url.pathname.startsWith("/api/messages/") && request.method === "DELETE") {
        const id = url.pathname.split("/").pop();
        await env.DB.prepare("DELETE FROM messages WHERE id = ?").bind(id).run();
        return jsonResponse({ message: "Deleted successfully" });
      }

      return new Response("Capybara Worker is online!", {
        headers: { ...CORS_HEADERS, "Content-Type": "text/plain" },
      });
    } catch (err) {
      return jsonResponse({ error: err.message }, 500);
    }
  },
};
