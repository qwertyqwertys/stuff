const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Owner-Id',
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

function hasValidAdminToken(request, env) {
  if (!env.ADMIN_TOKEN) return false;
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : authHeader.trim();
  return token === String(env.ADMIN_TOKEN).trim();
}

function getRequestOwnerId(request, body = null) {
  const headerOwner = (request.headers.get('X-Owner-Id') || '').trim();
  if (headerOwner) return headerOwner;
  return String(body?.ownerId || body?.owner_id || '').trim();
}

function isInlineDataUrl(val) {
  return typeof val === 'string' && val.startsWith('data:');
}

function toLightweightTrackMeta(row) {
  const rawUrl = String(row?.url || '');
  const rawCover = String(row?.coverUrl || '');
  const hasInlineAudio = isInlineDataUrl(rawUrl);
  const hasInlineCover = isInlineDataUrl(rawCover);

  return {
    id: row.id,
    ownerId: row.ownerId || '',
    title: row.title,
    artist: row.artist,
    albumId: row.albumId,
    albumTitle: row.albumTitle,
    duration: row.duration,
    coverUrl: hasInlineCover ? '' : rawCover,
    hasInlineCover,
    url: hasInlineAudio ? '' : rawUrl,
    hasInlineAudio,
  };
}

async function getLibraryPayload(db) {
  const [albumsRes, tracksRes] = await Promise.all([
    db.prepare(
      'SELECT id, owner_id AS ownerId, title, artist, year, cover_url AS coverUrl, cover_gradient AS coverGradient FROM albums ORDER BY rowid ASC'
    ).all(),
    db.prepare(
      'SELECT id, owner_id AS ownerId, title, artist, album_id AS albumId, album_title AS albumTitle, duration, cover_url AS coverUrl, url FROM tracks ORDER BY rowid ASC'
    ).all(),
  ]);

  const rawAlbums = Array.isArray(albumsRes?.results) ? albumsRes.results : [];
  const rawTracks = Array.isArray(tracksRes?.results) ? tracksRes.results : [];

  const albums = rawAlbums.map((album) => {
    const rawCover = String(album?.coverUrl || '');
    const hasInlineCover = isInlineDataUrl(rawCover);
    return {
      ...album,
      coverUrl: hasInlineCover ? '' : rawCover,
      hasInlineCover,
    };
  });

  const tracks = rawTracks.map(toLightweightTrackMeta);

  return { albums, tracks };
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (!env.DB) {
    return jsonResponse({ error: 'D1 database binding "DB" is missing.' }, 500);
  }

  try {
    if (request.method === 'GET' && path === '/api/music') {
      const payload = await getLibraryPayload(env.DB);
      return jsonResponse(payload, 200);
    }

    if (request.method === 'GET' && path.endsWith('/audio') && path.startsWith('/api/music/tracks/')) {
      const rawId = path
        .replace(/^\/api\/music\/tracks\//, '')
        .replace(/\/audio$/, '');
      const trackId = decodeURIComponent(rawId);
      if (!trackId) {
        return jsonResponse({ error: 'Track id is required.' }, 400);
      }

      const row = await env.DB.prepare('SELECT id, url, cover_url AS coverUrl FROM tracks WHERE id = ?1')
        .bind(trackId)
        .first();

      if (!row) {
        return jsonResponse({ error: 'Track not found.' }, 404);
      }

      return jsonResponse(
        {
          id: row.id,
          url: String(row.url || ''),
          coverUrl: String(row.coverUrl || ''),
        },
        200
      );
    }

    const isAdmin = hasValidAdminToken(request, env);

    if (request.method === 'PUT' && path === '/api/music/albums') {
      const body = await request.json();
      if (!body?.id || !body?.title) {
        return jsonResponse({ error: 'Album id and title are required.' }, 400);
      }

      const requesterId = getRequestOwnerId(request, body);
      const existing = await env.DB.prepare('SELECT owner_id FROM albums WHERE id = ?1')
        .bind(String(body.id))
        .first();

      if (existing) {
        const existingOwner = String(existing.owner_id || '').trim();
        if (!isAdmin && (!existingOwner || existingOwner !== requesterId)) {
          return jsonResponse({ error: 'Forbidden: you do not own this album.' }, 403);
        }
      } else if (!requesterId && !isAdmin) {
        return jsonResponse({ error: 'Owner id is required to create an album.' }, 400);
      }

      const finalOwnerId = existing
        ? String(existing.owner_id || requesterId)
        : (requesterId || 'admin');

      await env.DB.prepare(
        `INSERT INTO albums (id, owner_id, title, artist, year, cover_url, cover_gradient)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           artist = excluded.artist,
           year = excluded.year,
           cover_url = excluded.cover_url,
           cover_gradient = excluded.cover_gradient`
      )
        .bind(
          String(body.id),
          finalOwnerId,
          String(body.title),
          String(body.artist || 'Custom Artist'),
          String(body.year || new Date().getFullYear()),
          String(body.coverUrl || ''),
          String(body.coverGradient || 'from-sky-600 via-indigo-700 to-zinc-900')
        )
        .run();

      return jsonResponse(await getLibraryPayload(env.DB), 200);
    }

    if (request.method === 'DELETE' && path.startsWith('/api/music/albums/')) {
      const albumId = decodeURIComponent(path.replace('/api/music/albums/', ''));
      if (!albumId) {
        return jsonResponse({ error: 'Album id is required.' }, 400);
      }

      const body = await request.json().catch(() => ({}));
      const requesterId = getRequestOwnerId(request, body);
      const existing = await env.DB.prepare('SELECT owner_id FROM albums WHERE id = ?1')
        .bind(albumId)
        .first();

      if (existing) {
        const existingOwner = String(existing.owner_id || '').trim();
        if (!isAdmin && (!existingOwner || existingOwner !== requesterId)) {
          return jsonResponse({ error: 'Forbidden: you do not own this album.' }, 403);
        }
      }

      await env.DB.prepare(
        `UPDATE tracks
         SET album_id = 'single-not-in-album', album_title = 'Not in Album'
         WHERE album_id = ?1`
      )
        .bind(albumId)
        .run();

      await env.DB.prepare('DELETE FROM albums WHERE id = ?1').bind(albumId).run();
      return jsonResponse(await getLibraryPayload(env.DB), 200);
    }

    if (request.method === 'PUT' && path === '/api/music/tracks') {
      const body = await request.json();
      if (!body?.id || !body?.title || !body?.url) {
        return jsonResponse({ error: 'Track id, title, and url are required.' }, 400);
      }

      const requesterId = getRequestOwnerId(request, body);
      const existing = await env.DB.prepare('SELECT owner_id FROM tracks WHERE id = ?1')
        .bind(String(body.id))
        .first();

      if (existing) {
        const existingOwner = String(existing.owner_id || '').trim();
        if (!isAdmin && (!existingOwner || existingOwner !== requesterId)) {
          return jsonResponse({ error: 'Forbidden: you do not own this track.' }, 403);
        }
      } else if (!requesterId && !isAdmin) {
        return jsonResponse({ error: 'Owner id is required to upload a track.' }, 400);
      }

      const finalOwnerId = existing
        ? String(existing.owner_id || requesterId)
        : (requesterId || 'admin');

      await env.DB.prepare(
        `INSERT INTO tracks (id, owner_id, title, artist, album_id, album_title, duration, cover_url, url)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           artist = excluded.artist,
           album_id = excluded.album_id,
           album_title = excluded.album_title,
           duration = excluded.duration,
           cover_url = excluded.cover_url,
           url = excluded.url`
      )
        .bind(
          String(body.id),
          finalOwnerId,
          String(body.title),
          String(body.artist || 'Custom Artist'),
          String(body.albumId || 'single-not-in-album'),
          String(body.albumTitle || 'Not in Album'),
          String(body.duration || 'AUDIO'),
          String(body.coverUrl || ''),
          String(body.url || '')
        )
        .run();

      return jsonResponse(await getLibraryPayload(env.DB), 200);
    }

    if (request.method === 'DELETE' && path.startsWith('/api/music/tracks/')) {
      const trackId = decodeURIComponent(path.replace('/api/music/tracks/', ''));
      if (!trackId) {
        return jsonResponse({ error: 'Track id is required.' }, 400);
      }

      const body = await request.json().catch(() => ({}));
      const requesterId = getRequestOwnerId(request, body);
      const existing = await env.DB.prepare('SELECT owner_id FROM tracks WHERE id = ?1')
        .bind(trackId)
        .first();

      if (existing) {
        const existingOwner = String(existing.owner_id || '').trim();
        if (!isAdmin && (!existingOwner || existingOwner !== requesterId)) {
          return jsonResponse({ error: 'Forbidden: you do not own this track.' }, 403);
        }
      }

      await env.DB.prepare('DELETE FROM tracks WHERE id = ?1').bind(trackId).run();
      return jsonResponse(await getLibraryPayload(env.DB), 200);
    }

    return jsonResponse({ error: 'Route not found.' }, 404);
  } catch (err) {
    return jsonResponse({ error: err?.message || 'Internal error.' }, 500);
  }
}
```[cite: 6]
