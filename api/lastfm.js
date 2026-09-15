export default async function handler(req, res) {
    const API_KEY = process.env.LASTFM_API_KEY;

    if (!API_KEY) {
        return res.status(500).json({
            error: "LASTFM_API_KEY is not configured in Vercel."
        });
    }

    const username = "robloxusername";

    const DEFAULT_IMAGE = "/images/image.png";

    /*
     * Last.fm commonly uses this image as its generic placeholder.
     * We never want to display it.
     */
    const LASTFM_PLACEHOLDER_HASH =
        "2a96cbd8b46e442fc41c2b86b821562f";

    function cleanImage(url) {
        if (!url || typeof url !== "string") {
            return null;
        }

        url = url.trim();

        if (!url) {
            return null;
        }

        // Last.fm sometimes returns HTTP image URLs.
        if (url.startsWith("http://")) {
            url = "https://" + url.slice(7);
        }

        const lower = url.toLowerCase();

        /*
         * Reject Last.fm's generic star/default image.
         */
        if (lower.includes(LASTFM_PLACEHOLDER_HASH)) {
            return null;
        }

        /*
         * Reject obvious generic/default image names.
         */
        const genericNames = [
            "default",
            "placeholder",
            "noimage",
            "no-image",
            "no_image",
            "generic"
        ];

        if (
            genericNames.some(name =>
                lower.includes(name)
            )
        ) {
            return null;
        }

        return url;
    }

    function getBestImage(images) {
        if (!Array.isArray(images)) {
            return null;
        }

        /*
         * Last.fm normally returns:
         * small
         * medium
         * large
         * extralarge
         * mega
         *
         * Start with the largest available image.
         */
        const preferredSizes = [
            "mega",
            "extralarge",
            "large",
            "medium",
            "small"
        ];

        for (const size of preferredSizes) {
            const found = images.find(img => {
                return (
                    img &&
                    img.size === size &&
                    cleanImage(img["#text"])
                );
            });

            if (found) {
                return cleanImage(found["#text"]);
            }
        }

        // Fallback in case Last.fm doesn't include size names.
        for (const img of images) {
            const image = cleanImage(
                typeof img === "string"
                    ? img
                    : img?.["#text"]
            );

            if (image) {
                return image;
            }
        }

        return null;
    }

    async function lastfm(params) {
        const url = new URL("https://ws.audioscrobbler.com/2.0/");

        Object.entries({
            ...params,
            api_key: API_KEY,
            format: "json"
        }).forEach(([key, value]) => {
            if (value !== undefined && value !== null) {
                url.searchParams.set(key, value);
            }
        });

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(
                `Last.fm returned HTTP ${response.status}`
            );
        }

        return response.json();
    }

    try {
        /*
         * Get the user's most recent track.
         */
        const recentData = await lastfm({
            method: "user.getrecenttracks",
            user: username,
            limit: "1"
        });

        if (
            !recentData?.recenttracks?.track ||
            !recentData.recenttracks.track.length
        ) {
            return res.status(200).json({
                ...recentData,
                artistImage: null,
                fallbackImage: DEFAULT_IMAGE
            });
        }

        const track = recentData.recenttracks.track[0];

        const artistName =
            track?.artist?.name ||
            track?.artist?.["#text"] ||
            "";

        const trackName = track?.name || "";

        /*
         * -------------------------------------------------------
         * 1. Try artwork already attached to recent track
         * -------------------------------------------------------
         */

        let trackImage = getBestImage(track?.image);

        /*
         * -------------------------------------------------------
         * 2. If Last.fm gave us the generic star/no artwork,
         *    ask track.getInfo for the album artwork.
         * -------------------------------------------------------
         */

        if (!trackImage && artistName && trackName) {
            try {
                const trackInfo = await lastfm({
                    method: "track.getinfo",
                    artist: artistName,
                    track: trackName,
                    autocorrect: "1"
                });

                const albumImages =
                    trackInfo?.track?.album?.image;

                trackImage = getBestImage(albumImages);

                if (trackImage) {
                    /*
                     * Put the recovered artwork back into the
                     * track object so the frontend can use it
                     * normally.
                     */
                    track.image = albumImages;
                }
            } catch (error) {
                console.warn(
                    "track.getInfo failed:",
                    error.message
                );
            }
        }

        /*
         * -------------------------------------------------------
         * 3. If there is STILL no real artwork, get the artist
         *    profile image.
         * -------------------------------------------------------
         */

        let artistImage = null;

        if (!trackImage && artistName) {
            try {
                const artistInfo = await lastfm({
                    method: "artist.getinfo",
                    artist: artistName,
                    autocorrect: "1"
                });

                artistImage = getBestImage(
                    artistInfo?.artist?.image
                );
            } catch (error) {
                console.warn(
                    "artist.getInfo failed:",
                    error.message
                );
            }
        }

        /*
         * -------------------------------------------------------
         * 4. Final decision
         *
         * Real track/album artwork wins.
         * Artist image is only used when there is no real
         * track artwork.
         * Otherwise use your own local default.
         * -------------------------------------------------------
         */

        const finalImage =
            trackImage ||
            artistImage ||
            DEFAULT_IMAGE;

        /*
         * Return useful fields directly as well as the original
         * Last.fm response structure.
         */
        track.artistImage = artistImage;
        track.resolvedImage = finalImage;

        recentData.recenttracks.track[0] = track;

        res.setHeader(
            "Cache-Control",
            "s-maxage=30, stale-while-revalidate=60"
        );

        return res.status(200).json(recentData);

    } catch (error) {
        console.error("Last.fm API error:", error);

        return res.status(500).json({
            error: "Failed to retrieve Last.fm data."
        });
    }
}
