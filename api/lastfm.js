```javascript
export default async function handler(req, res) {
  const API_KEY = process.env.LASTFM_API_KEY;
  const USERNAME = process.env.LASTFM_USERNAME;

  // Check environment variables
  if (!API_KEY) {
    return res.status(500).json({
      error: "LASTFM_API_KEY is missing from Vercel environment variables."
    });
  }

  if (!USERNAME) {
    return res.status(500).json({
      error: "LASTFM_USERNAME is missing from Vercel environment variables."
    });
  }

  try {
    const params = new URLSearchParams({
      method: "user.getrecenttracks",
      user: USERNAME,
      api_key: API_KEY,
      format: "json",
      limit: "1"
    });

    const url =
      `https://ws.audioscrobbler.com/2.0/?${params.toString()}`;

    const response = await fetch(url);

    const text = await response.text();

    let data;

    try {
      data = JSON.parse(text);
    } catch {
      return res.status(502).json({
        error: "Last.fm returned invalid JSON.",
        response: text
      });
    }

    // Last.fm itself returned an error
    if (data.error) {
      return res.status(502).json({
        error: data.message || "Last.fm API error.",
        code: data.error
      });
    }

    return res.status(200).json(data);

  } catch (error) {
    console.error("Last.fm error:", error);

    return res.status(500).json({
      error: error.message || "Failed to contact Last.fm."
    });
  }
}
```
