export default async function handler(req, res) {
  const API_KEY = process.env.LASTFM_API_KEY;

  if (!API_KEY) {
    return res.status(500).json({
      error: "LASTFM_API_KEY is not configured in Vercel."
    });
  }

  try {
    const username = "robloxusername";

    /*
     * ---------------------------------------------------------
     * 1. Get recent tracks
     * ---------------------------------------------------------
     */

    const params = new URLSearchParams();

    params.set("method", "user.getrecenttracks");
    params.set("user", username);
    params.set("api_key", API_KEY);
    params.set("format", "json");
    params.set("limit", "10");

    const response = await fetch(
      "https://ws.audioscrobbler.com/2.0/?" +
      params.toString()
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(502).json({
        error: `Last.fm returned HTTP ${response.status}`
      });
    }

    if (data.error) {
      return res.status(502).json({
        error: data.message || "Last.fm API error",
        code: data.error
      });
    }

    const track = data?.recenttracks?.track?.[0];

    if (!track) {
      return res.status(200).json(data);
    }

    /*
     * ---------------------------------------------------------
     * 2. Get artist name
     * ---------------------------------------------------------
     *
     * Last.fm's recenttracks response uses:
     *
     * track.artist["#text"]
     *
     * rather than necessarily using track.artist.name.
     */

    const artistName =
      track.artist?.name ||
      track.artist?.["#text"] ||
      "";

    const trackName =
      track.name || "";

    /*
     * ---------------------------------------------------------
     * 3. Check whether recenttracks already gave us artwork
     * ---------------------------------------------------------
     */

    let hasTrackImage =
      Array.isArray(track.image) &&
      track.image.some(
        image =>
          image?.["#text"] &&
          typeof image["#text"] === "string" &&
          image["#text"].trim() !== ""
      );

    /*
     * ---------------------------------------------------------
     * 4. If recenttracks has no artwork, ask Last.fm directly
     *    for the TRACK artwork.
     * ---------------------------------------------------------
     */

    if (!hasTrackImage && artistName && trackName) {
      try {
        const trackParams = new URLSearchParams();

        trackParams.set("method", "track.getinfo");
        trackParams.set("artist", artistName);
        trackParams.set("track", trackName);
        trackParams.set("api_key", API_KEY);
        trackParams.set("format", "json");

        const trackResponse = await fetch(
          "https://ws.audioscrobbler.com/2.0/?" +
          trackParams.toString()
        );

        const trackData = await trackResponse.json();

        if (
          trackResponse.ok &&
          !trackData.error &&
          Array.isArray(trackData?.track?.album?.image)
        ) {
          const trackImage =
            trackData.track.album.image
              .slice()
              .reverse()
              .find(
                image =>
                  image?.["#text"] &&
                  typeof image["#text"] === "string" &&
                  image["#text"].trim() !== ""
              );

          if (trackImage) {
            /*
             * Replace the empty recenttracks artwork
             * with the actual track/album artwork.
             */

            track.image = [
              {
                size: "mega",
                "#text": trackImage["#text"]
              }
            ];

            hasTrackImage = true;
          }
        }
      } catch (trackError) {
        console.error(
          "Last.fm track image error:",
          trackError
        );
      }
    }

    /*
     * ---------------------------------------------------------
     * 5. ONLY if the track itself has NO artwork,
     *    get the artist's profile image.
     * ---------------------------------------------------------
     */

    if (!hasTrackImage && artistName) {
      try {
        const artistParams = new URLSearchParams();

        artistParams.set("method", "artist.getinfo");
        artistParams.set("artist", artistName);
        artistParams.set("api_key", API_KEY);
        artistParams.set("format", "json");

        const artistResponse = await fetch(
          "https://ws.audioscrobbler.com/2.0/?" +
          artistParams.toString()
        );

        const artistData = await artistResponse.json();

        if (
          artistResponse.ok &&
          !artistData.error &&
          Array.isArray(artistData?.artist?.image)
        ) {
          const artistImage =
            artistData.artist.image
              .slice()
              .reverse()
              .find(
                image =>
                  image?.["#text"] &&
                  typeof image["#text"] === "string" &&
                  image["#text"].trim() !== ""
              );

          if (artistImage) {
            track.artistImage = artistImage["#text"];
          }
        }
      } catch (artistError) {
        console.error(
          "Last.fm artist image error:",
          artistError
        );
      }
    }

    /*
     * ---------------------------------------------------------
     * 6. Return the modified Last.fm response
     * ---------------------------------------------------------
     */

    return res.status(200).json(data);

  } catch (error) {
    console.error("Last.fm API error:", error);

    return res.status(500).json({
      error: error.message || "Unknown server error"
    });
  }
}
