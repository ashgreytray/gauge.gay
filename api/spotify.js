export default async function handler(req, res) {
  const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
  const CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;

  if (!CLIENT_ID || !CLIENT_SECRET) {
    return res.status(500).json({
      error: "Spotify credentials are not configured in Vercel."
    });
  }

  const track = req.query?.track;
  const artist = req.query?.artist;

  if (!track || !artist) {
    return res.status(400).json({
      error: "Missing track or artist."
    });
  }

  try {
    // ==========================================
    // GET SPOTIFY ACCESS TOKEN
    // ==========================================

    const credentials = Buffer
      .from(`${CLIENT_ID}:${CLIENT_SECRET}`)
      .toString("base64");

    const tokenResponse = await fetch(
      "https://accounts.spotify.com/api/token",
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: "grant_type=client_credentials"
      }
    );

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error("Spotify token error:", tokenData);

      return res.status(502).json({
        error: "Spotify authentication failed."
      });
    }

    const accessToken = tokenData.access_token;

    // ==========================================
    // SEARCH SPOTIFY
    // ==========================================

    const searchParams = new URLSearchParams();

    searchParams.set(
      "q",
      `track:${track} artist:${artist}`
    );

    searchParams.set("type", "track");
    searchParams.set("limit", "10");
    searchParams.set("market", "AU");

    const searchResponse = await fetch(
      "https://api.spotify.com/v1/search?" +
        searchParams.toString(),
      {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    const searchData = await searchResponse.json();

    if (!searchResponse.ok) {
      console.error("Spotify search error:", searchData);

      return res.status(502).json({
        error: "Spotify search failed."
      });
    }

    const items = searchData?.tracks?.items || [];

    if (!items.length) {
      return res.status(404).json({
        error: "Song not found on Spotify."
      });
    }

    // ==========================================
    // FIND BEST MATCH
    // ==========================================

    const normalizedTrack = track
      .toLowerCase()
      .trim();

    const normalizedArtist = artist
      .toLowerCase()
      .trim();

    let selected = items.find((item) => {
      const spotifyTrack = item.name
        ?.toLowerCase()
        .trim();

      const spotifyArtists =
        item.artists?.map((a) =>
          a.name?.toLowerCase().trim()
        ) || [];

      return (
        spotifyTrack === normalizedTrack &&
        spotifyArtists.includes(normalizedArtist)
      );
    });

    // If exact match wasn't found,
    // use Spotify's best result.
    if (!selected) {
      selected = items[0];
    }

    // ==========================================
    // TRACK INFORMATION
    // ==========================================

    const spotifyId = selected?.id;

    if (!spotifyId) {
      return res.status(404).json({
        error: "Spotify track has no ID."
      });
    }

    const spotifyUrl =
      selected.external_urls?.spotify ||
      `https://open.spotify.com/track/${spotifyId}`;

    // ==========================================
    // ALBUM ART
    // ==========================================

    const images = selected?.album?.images || [];

    const albumImage =
      images[0]?.url ||
      images[1]?.url ||
      images[2]?.url ||
      null;

    // ==========================================
    // EMBED URL
    // ==========================================

    const embedUrl =
      `https://open.spotify.com/embed/track/${spotifyId}` +
      `?utm_source=generator`;

    // ==========================================
    // DEBUG
    // ==========================================

    console.log("Spotify match:", {
      lastfmTrack: track,
      lastfmArtist: artist,

      spotifyTrack: selected.name,

      spotifyArtist:
        selected.artists
          ?.map((a) => a.name)
          .join(", "),

      spotifyId,

      spotifyUrl,

      embedUrl,

      hasAlbumImage: Boolean(albumImage)
    });

    // ==========================================
    // RESPONSE
    // ==========================================

    return res.status(200).json({
      ok: true,

      track: selected.name,

      artist:
        selected.artists
          ?.map((a) => a.name)
          .join(", "),

      spotifyId,

      spotifyUrl,

      embedUrl,

      albumImage
    });

  } catch (error) {
    console.error("Spotify API error:", error);

    return res.status(500).json({
      error:
        error?.message ||
        "Unknown Spotify API error."
    });
  }
}
