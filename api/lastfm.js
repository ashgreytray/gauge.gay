```javascript
export default async function handler(req, res) {

  const API_KEY =
    process.env.LASTFM_API_KEY;

  const USERNAME =
    process.env.LASTFM_USERNAME;


  if (!API_KEY || !USERNAME) {

    return res.status(500).json({
      error:
        "Last.fm environment variables are not configured."
    });

  }


  try {

    const params =
      new URLSearchParams({

        method:
          "user.getrecenttracks",

        user:
          USERNAME,

        api_key:
          API_KEY,

        format:
          "json",

        limit:
          "1"

      });


    const response =
      await fetch(
        `https://ws.audioscrobbler.com/2.0/?${params}`
      );


    if (!response.ok) {

      return res.status(502).json({
        error:
          "Last.fm request failed."
      });

    }


    const data =
      await response.json();


    return res.status(200).json(data);


  } catch (error) {

    console.error(
      "Last.fm error:",
      error
    );


    return res.status(500).json({
      error:
        "Failed to contact Last.fm."
    });

  }

}
```
