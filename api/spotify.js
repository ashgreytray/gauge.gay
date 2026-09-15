export default async function handler(req, res) {

  const CLIENT_ID =
    process.env.SPOTIFY_CLIENT_ID;

  const CLIENT_SECRET =
    process.env.SPOTIFY_CLIENT_SECRET;


  /*
   * ============================================================
   * CREDENTIAL CHECK
   * ============================================================
   */

  if (
    !CLIENT_ID ||
    !CLIENT_SECRET
  ) {

    console.error(
      "Spotify credentials are missing."
    );

    return res
      .status(500)
      .json({
        ok: false,

        stage:
          "configuration",

        error:
          "Spotify credentials are not configured in Vercel."
      });

  }


  /*
   * ============================================================
   * REQUEST PARAMETERS
   * ============================================================
   */

  const track =
    typeof req.query?.track === "string"
      ? req.query.track.trim()
      : "";

  const artist =
    typeof req.query?.artist === "string"
      ? req.query.artist.trim()
      : "";


  if (
    !track ||
    !artist
  ) {

    return res
      .status(400)
      .json({
        ok: false,

        stage:
          "request",

        error:
          "Missing track or artist."
      });

  }


  /*
   * ============================================================
   * CACHE
   * ============================================================
   *
   * Spotify results are safe to cache for a long time.
   *
   * If the same song is requested again, Vercel can serve
   * the cached response without executing this function.
   */

  res.setHeader(
    "Cache-Control",
    "public, s-maxage=2592000, stale-while-revalidate=86400"
  );


  try {

    /*
     * ==========================================================
     * GET / REUSE SPOTIFY ACCESS TOKEN
     * ==========================================================
     *
     * Spotify client-credentials tokens last roughly one hour.
     *
     * Reuse the token instead of requesting a new one for
     * every track.
     */

    let accessToken =
      globalThis.__spotifyAccessToken || null;

    let tokenExpiresAt =
      globalThis.__spotifyTokenExpiresAt || 0;


    /*
     * Get a fresh token only when we don't currently
     * have a valid one.
     */

    if (
      !accessToken ||
      Date.now() >= tokenExpiresAt
    ) {

      console.log(
        "Requesting new Spotify access token..."
      );


      const credentials =
        Buffer
          .from(
            `${CLIENT_ID}:${CLIENT_SECRET}`
          )
          .toString("base64");


      let tokenResponse;


      try {

        tokenResponse =
          await fetch(
            "https://accounts.spotify.com/api/token",
            {
              method:
                "POST",

              headers: {
                Authorization:
                  `Basic ${credentials}`,

                "Content-Type":
                  "application/x-www-form-urlencoded"
              },

              body:
                "grant_type=client_credentials"
            }
          );

      } catch (
        tokenNetworkError
      ) {

        console.error(
          "Spotify token network error:",
          tokenNetworkError
        );


        return res
          .status(502)
          .json({
            ok: false,

            stage:
              "authentication",

            error:
              "Could not connect to Spotify authentication service.",

            details:
              tokenNetworkError?.message ||
              String(tokenNetworkError)
          });

      }


      let tokenData = {};


      try {

        tokenData =
          await tokenResponse.json();

      } catch (
        jsonError
      ) {

        console.error(
          "Could not parse Spotify token response:",
          jsonError
        );

      }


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
        !tokenData?.access_token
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
              tokenData?.error ||
              "Spotify authentication failed.",

            error_description:
              tokenData?.error_description ||
              null
          });

      }


      /*
       * Save the token globally.
       *
       * Refresh one minute before Spotify says it expires.
       */

      accessToken =
        tokenData.access_token;


      const expiresIn =
        Number(
          tokenData.expires_in
        ) || 3600;


      tokenExpiresAt =
        Date.now() +
        (
          expiresIn * 1000
        ) -
        60000;


      globalThis.__spotifyAccessToken =
        accessToken;


      globalThis.__spotifyTokenExpiresAt =
        tokenExpiresAt;


      console.log(
        "Spotify access token cached."
      );

    } else {

      console.log(
        "Using cached Spotify access token."
      );

    }


    /*
     * ==========================================================
     * SEARCH SPOTIFY
     * ==========================================================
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


    let searchResponse;


    try {

      searchResponse =
        await fetch(
          searchUrl,
          {
            headers: {
              Authorization:
                `Bearer ${accessToken}`
            }
          }
        );

    } catch (
      searchNetworkError
    ) {

      console.error(
        "Spotify search network error:",
        searchNetworkError
      );


      return res
        .status(502)
        .json({
          ok: false,

          stage:
            "search",

          error:
            "Could not connect to Spotify search service.",

          details:
            searchNetworkError?.message ||
            String(searchNetworkError)
        });

    }


    let searchData = {};


    try {

      searchData =
        await searchResponse.json();

    } catch (
      jsonError
    ) {

      console.error(
        "Could not parse Spotify search response:",
        jsonError
      );

    }


    console.log(
      "Spotify search response:",
      {
        status:
          searchResponse.status,

        ok:
          searchResponse.ok,

        error:
          searchData?.error,

        reason:
          searchData?.error?.reason,

        tracksFound:
          searchData
            ?.tracks
            ?.items
            ?.length || 0
      }
    );


    /*
     * ==========================================================
     * HANDLE SPOTIFY ERRORS
     * ==========================================================
     */

    if (
      !searchResponse.ok
    ) {

      const spotifyStatus =
        searchResponse.status;


      const spotifyError =
        searchData?.error;


      /*
       * 429 RATE LIMIT / QUOTA
       */

      if (
        spotifyStatus === 429 ||
        spotifyError?.reason ===
          "QUOTA_EXCEEDED"
      ) {

        const retryAfter =
          searchResponse
            .headers
            .get(
              "Retry-After"
            );


        if (
          retryAfter
        ) {

          res.setHeader(
            "Retry-After",
            retryAfter
          );

        }


        /*
         * Don't repeatedly hammer Spotify.
         */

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

            retryAfter:
              retryAfter ||
              null,

            message:
              spotifyError?.message ||
              "Spotify rate limit or quota exceeded."
          });

      }


      /*
       * 401 means our token expired or was rejected.
       *
       * Clear it so the next request gets a new token.
       */

      if (
        spotifyStatus === 401
      ) {

        globalThis.__spotifyAccessToken =
          null;

        globalThis.__spotifyTokenExpiresAt =
          0;

      }


      return res
        .status(
          spotifyStatus || 502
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
     * ==========================================================
     * SEARCH RESULTS
     * ==========================================================
     */

    const items =
      searchData
        ?.tracks
        ?.items || [];


    if (
      !items.length
    ) {

      /*
       * Cache "not found" for seven days.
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
     * ==========================================================
     * FIND BEST MATCH
     * ==========================================================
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
     * Fall back to Spotify's first result.
     */

    if (
      !selected
    ) {

      selected =
        items[0];

    }


    const spotifyId =
      selected?.id;


    if (
      !spotifyId
    ) {

      return res
        .status(404)
        .json({
          ok: false,

          stage:
            "search",

          error:
            "Spotify track has no ID."
        });

    }


    /*
     * ==========================================================
     * SPOTIFY URL
     * ==========================================================
     */

    const spotifyUrl =
      selected
        .external_urls
        ?.spotify ||
      `https://open.spotify.com/track/${spotifyId}`;


    /*
     * ==========================================================
     * ALBUM ART
     * ==========================================================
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
     * ==========================================================
     * EMBED URL
     * ==========================================================
     */

    const embedUrl =
      `https://open.spotify.com/embed/track/${spotifyId}` +
      `?utm_source=generator`;


    /*
     * ==========================================================
     * LOG MATCH
     * ==========================================================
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

        hasAlbumImage:
          Boolean(
            albumImage
          )
      }
    );


    /*
     * ==========================================================
     * SUCCESS
     * ==========================================================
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

  } catch (
    error
  ) {

    /*
     * ==========================================================
     * UNEXPECTED ERROR
     * ==========================================================
     */

    console.error(
      "Spotify API unexpected error:",
      error
    );


    return res
      .status(500)
      .json({
        ok: false,

        stage:
          "server",

        error:
          error?.message ||
          "Unknown Spotify API error.",

        /*
         * This is intentionally useful in
         * Vercel's function logs.
         */

        errorType:
          error?.name ||
          "UnknownError"
      });

  }

}
