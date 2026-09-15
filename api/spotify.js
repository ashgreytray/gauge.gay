
export default async function handler(req, res) {
  const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
  const CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;

  if (!CLIENT_ID || !CLIENT_SECRET) {
    return res.status(500).json({
      ok: false,
      error: "Spotify credentials are not configured in Vercel."
    });
  }

  const track = req.query?.track;
  const artist = req.query?.artist;

  if (!track || !artist) {
    return res.status(400).json({
      ok: false,
      error: "Missing track or artist."
    });
  }

  /*
   * ============================================================
   * CACHE
   * ============================================================
   *
   * The browser will only call this endpoint when Last.fm detects
   * a new track.
   *
   * Vercel can then cache the Spotify result for 30 days.
   *
   * This is especially useful because the same songs may appear
   * repeatedly on Last.fm.
   */

  res.setHeader(
    "Cache-Control",
    "public, s-maxage=2592000, stale-while-revalidate=86400"
  );

  /*
   * ============================================================
   * SPOTIFY ACCESS TOKEN
   * ============================================================
   *
   * Keep the token in memory while this serverless instance lives.
   *
   * Spotify access tokens normally last about 1 hour.
   *
   * This prevents us from requesting a new token from Spotify
   * for every single track lookup.
   */

  if (
    global.spotifyToken &&
    global.spotifyTokenExpiresAt &&
    Date.now() <
      global.spotifyTokenExpiresAt
  ) {
    // Reuse existing token.
  } else {
    const credentials = Buffer
      .from(`${CLIENT_ID}:${CLIENT_SECRET}`)
      .toString("base64");

    const tokenResponse = await fetch(
      "https://accounts.spotify.com/api/token",
      {
        method: "POST",

        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type":
            "application/x-www-form-urlencoded"
        },

        body:
          "grant_type=client_credentials"
      }
    );

    const tokenData =
      await tokenResponse.json();

    console.log(
      "Spotify token response:",
      {
        status:
          tokenResponse.status,

        ok:
          tokenResponse.ok,

        error:
          tokenData?.error,

        error_description:
          tokenData?.error_description
      }
    );

    if (
      !tokenResponse.ok ||
      !tokenData.access_token
    ) {
      return res
        .status(
          tokenResponse.status || 502
        )
        .json({
          ok: false,

          stage:
            "authentication",

          spotifyStatus:
            tokenResponse.status,

          error:
            tokenData?.error,

          error_description:
            tokenData?.error_description
        });
    }

    /*
     * Store the token globally for this serverless
     * runtime instance.
     *
     * Subtract 60 seconds so we don't accidentally
     * use an expired token.
     */

    global.spotifyToken =
      tokenData.access_token;

    global.spotifyTokenExpiresAt =
      Date.now() +
      (
        (tokenData.expires_in || 3600) *
        1000
      ) -
      60000;
  }

  const accessToken =
    global.spotifyToken;

  /*
   * ============================================================
   * SEARCH SPOTIFY
   * ============================================================
   */

  const searchParams =
    new URLSearchParams();

  searchParams.set(
    "q",
    `track:${track} artist:${artist}`
  );

  searchParams.set(
    "type",
    "track"
  );

  searchParams.set(
    "limit",
    "10"
  );

  searchParams.set(
    "market",
    "AU"
  );

  const searchUrl =
    "https://api.spotify.com/v1/search?" +
    searchParams.toString();

  console.log(
    "Spotify search:",
    searchUrl
  );

  const searchResponse =
    await fetch(
      searchUrl,
      {
        headers: {
          Authorization:
            `Bearer ${accessToken}`
        }
      }
    );

  const searchData =
    await searchResponse.json();

  console.log(
    "Spotify search response:",
    {
      status:
        searchResponse.status,

      ok:
        searchResponse.ok,

      error:
        searchData?.error,

      tracksFound:
        searchData
          ?.tracks
          ?.items
          ?.length || 0
    }
  );

  /*
   * ============================================================
   * HANDLE SPOTIFY ERRORS
   * ============================================================
   */

  if (!searchResponse.ok) {
    const spotifyStatus =
      searchResponse.status;

    const spotifyError =
      searchData?.error;

    /*
     * Spotify 429.
     *
     * Tell Vercel to cache this failure temporarily so
     * repeated visitors don't immediately hammer Spotify.
     */

    if (
      spotifyStatus === 429 ||
      spotifyError?.reason ===
        "QUOTA_EXCEEDED"
    ) {
      const retryAfter =
        searchResponse.headers.get(
          "Retry-After"
        );

      if (retryAfter) {
        res.setHeader(
          "Retry-After",
          retryAfter
        );
      }

      res.setHeader(
        "Cache-Control",
        "public, s-maxage=3600, stale-while-revalidate=300"
      );

      return res
        .status(429)
        .json({
          ok: false,

          stage:
            "search",

          spotifyStatus,

          spotifyError,

          message:
            spotifyError?.message ||
            "Spotify rate limit or quota exceeded."
        });
    }

    /*
     * If the token somehow expired early, clear it so
     * the next request obtains a fresh one.
     */

    if (
      spotifyStatus === 401
    ) {
      global.spotifyToken =
        null;

      global.spotifyTokenExpiresAt =
        0;
    }

    return res
      .status(
        spotifyStatus || 502
      )
      .setHeader(
        "Cache-Control",
        "public, s-maxage=300, stale-while-revalidate=60"
      )
      .json({
        ok: false,

        stage:
          "search",

        spotifyStatus,

        spotifyError,

        message:
          spotifyError?.message ||
          "Spotify search failed."
      });
  }

  /*
   * ============================================================
   * GET SEARCH RESULTS
   * ============================================================
   */

  const items =
    searchData
      ?.tracks
      ?.items || [];

  if (!items.length) {
    /*
     * Spotify doesn't have the song.
     *
     * Cache this for 7 days.
     */

    res.setHeader(
      "Cache-Control",
      "public, s-maxage=604800, stale-while-revalidate=86400"
    );

    return res
      .status(404)
      .json({
        ok: false,

        stage:
          "search",

        error:
          "Song not found on Spotify.",

        track,

        artist
      });
  }

  /*
   * ============================================================
   * FIND BEST MATCH
   * ============================================================
   */

  const normalizedTrack =
    track
      .toLowerCase()
      .trim();

  const normalizedArtist =
    artist
      .toLowerCase()
      .trim();

  let selected =
    items.find(
      (item) => {
        const spotifyTrack =
          item.name
            ?.toLowerCase()
            .trim();

        const spotifyArtists =
          item.artists?.map(
            (a) =>
              a.name
                ?.toLowerCase()
                .trim()
          ) || [];

        return (
          spotifyTrack ===
            normalizedTrack &&
          spotifyArtists.includes(
            normalizedArtist
          )
        );
      }
    );

  /*
   * If no exact match exists,
   * use Spotify's first result.
   */

  if (!selected) {
    selected =
      items[0];
  }

  const spotifyId =
    selected?.id;

  if (!spotifyId) {
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=604800"
    );

    return res
      .status(404)
      .json({
        ok: false,

        error:
          "Spotify track has no ID."
      });
  }

  /*
   * ============================================================
   * SPOTIFY URL
   * ============================================================
   */

  const spotifyUrl =
    selected
      .external_urls
      ?.spotify ||
    `https://open.spotify.com/track/${spotifyId}`;

  /*
   * ============================================================
   * ALBUM ART
   * ============================================================
   */

  const images =
    selected
      ?.album
      ?.images || [];

  const albumImage =
    images[0]?.url ||
    images[1]?.url ||
    images[2]?.url ||
    null;

  /*
   * ============================================================
   * EMBED URL
   * ============================================================
   */

  const embedUrl =
    `https://open.spotify.com/embed/track/${spotifyId}` +
    `?utm_source=generator`;

  /*
   * ============================================================
   * LOG MATCH
   * ============================================================
   */

  console.log(
    "Spotify match:",
    {
      lastfmTrack:
        track,

      lastfmArtist:
        artist,

      spotifyTrack:
        selected.name,

      spotifyArtist:
        selected.artists
          ?.map(
            (a) => a.name
          )
          .join(", "),

      spotifyId,

      spotifyUrl,

      embedUrl,

      hasAlbumImage:
        Boolean(albumImage)
    }
  );

  /*
   * ============================================================
   * SUCCESS
   * ============================================================
   */

  return res
    .status(200)
    .json({
      ok: true,

      track:
        selected.name,

      artist:
        selected.artists
          ?.map(
            (a) => a.name
          )
          .join(", "),

      spotifyId,

      spotifyUrl,

      embedUrl,

      albumImage
    });
}
```

### And make this small change to your `index.html`

Your existing frontend is actually already doing the important part correctly.

Keep:

```js
const trackChanged =
  trackKey !== currentTrackKey;

currentTrackKey =
  trackKey;
```

and keep:

```js
if (trackChanged) {
  hideSpotify();
}
```

Then replace your current Spotify section:

```js
if (
  trackChanged ||
  spotifyEmbed.style.display ===
    "none"
) {

  await updateSpotify(
    trackName,
    artistName,
    trackKey
  );

}
```

with:

```js
if (trackChanged) {
  await updateSpotify(
    trackName,
    artistName,
    trackKey
  );
}
