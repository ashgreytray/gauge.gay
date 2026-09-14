```javascript
export default async function handler(req, res) {
  try {
    const apiKey = process.env.LASTFM_API_KEY;
    const username = process.env.LASTFM_USERNAME;

    if (!apiKey) {
      return res.status(500).json({
        error: "LASTFM_API_KEY is not set"
      });
    }

    if (!username) {
      return res.status(500).json({
        error: "LASTFM_USERNAME is not set"
      });
    }

    const url = new URL("https://ws.audioscrobbler.com/2.0/");

    url.searchParams.set("method", "user.getrecenttracks");
    url.searchParams.set("user", username);
    url.searchParams.set("api_key", apiKey);
    url.searchParams.set("format", "json");
    url.searchParams.set("limit", "1");

    const response = await fetch(url);

    if (!response.ok) {
      return res.status(502).json({
        error: `Last.fm returned HTTP ${response.status}`
      });
    }

    const data = await response.json();

    if (data.error) {
      return res.status(502).json({
        error: data.message,
        code: data.error
      });
    }

    return res.status(200).json(data);

  } catch (error) {
    console.error(error);

    return res.status(500).json({
      error: error.message || "Unknown server error"
    });
  }
}
```
