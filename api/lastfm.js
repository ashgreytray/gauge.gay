export default async function handler(req, res) {
  const API_KEY = process.env.LASTFM_API_KEY;

  if (!API_KEY) {
    return res.status(500).json({
      error: "LASTFM_API_KEY is not configured in Vercel."
    });
  }

  try {
    const username = "robloxusername";

    const params = new URLSearchParams();

    params.set("method", "user.getrecenttracks");
    params.set("user", username);
    params.set("api_key", API_KEY);
    params.set("format", "json");
    params.set("limit", "10");

    const response = await fetch(
      "https://ws.audioscrobbler.com/2.0/?" + params.toString()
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

    // Check whether the track already has album artwork
    const hasTrackImage =
      Array.isArray(track.image) &&
      track.image.some(
        image =>
          image?.["#text"] &&
          typeof image["#text"] === "string" &&
          image["#text"].trim() !== ""
      );

    // If there is no album artwork, find the artist's image
    if (!hasTrackImage && track.artist?.name) {
      try {
        const artistParams = new URLSearchParams();

        artistParams.set("method", "artist.getinfo");
        artistParams.set("artist", track.artist.name);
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
          artistData?.artist?.image
        ) {
          const artistImage = artistData.artist.image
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

    return res.status(200).json(data);

  } catch (error) {
    console.error(
      "Last.fm API error:",
      error
    );

    return res.status(500).json({
      error:
        error.message ||
        "Unknown server error"
    });
  }
}
