MUSIC FOLDER
============

Put full-length audio files here, then add matching entries to js/config.js:

musicLibrary: [
  {
    title: "Song Title",
    artist: "Artist Name",
    src: "music/Song Title - Artist Name.mp3"
  }
]

The Last.fm player first looks for an exact artist/title match in musicLibrary.
If no local file matches, it can fall back to an iTunes 30-second preview.

Last.fm itself does not provide a public full-song audio URL through
user.getRecentTracks, so a static webpage cannot legally/technically turn a
Last.fm scrobble into the full audio stream by itself.
