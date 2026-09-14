// ============================================================
// script.js — music player + Last.fm + template effects
// ============================================================

document.addEventListener("DOMContentLoaded", () => {
  document.documentElement.style.setProperty("--card-max-width", CONFIG.cardMaxWidth);
  document.documentElement.style.setProperty("--card-border-radius", CONFIG.cardBorderRadius);
  document.documentElement.style.setProperty("--card-background", CONFIG.cardBackground);
  document.documentElement.style.setProperty("--card-border", CONFIG.cardBorder);
  document.documentElement.style.setProperty("--card-tilt-perspective", CONFIG.cardTiltPerspective);
  document.documentElement.style.setProperty("--accent", CONFIG.accentColor);
  document.documentElement.style.setProperty("--accent-hover", CONFIG.accentColorHover);
  document.documentElement.style.setProperty("--accent-glow", CONFIG.accentGlow);

  const bgVideo = document.getElementById("bg-video");
  const bgSource = document.getElementById("bg-video-source");
  const entry = document.getElementById("entry-screen");
  const card = document.getElementById("profile-card");
  const volumeBtn = document.getElementById("volume-btn");

  bgSource.src = CONFIG.backgroundVideo;
  bgVideo.load();

  if (CONFIG.customCursor) {
    const style = document.createElement("style");
    style.textContent = `* { cursor: url("${CONFIG.customCursor}") ${CONFIG.customCursorHotspot}, auto !important; }`;
    document.head.appendChild(style);
  }

  document.getElementById("entry-symbol").textContent = CONFIG.entrySymbol;
  initTabTitle(CONFIG.tabTitle);
  initParticles();
  initCursorTrail();
  initMusicPlayer();
  initLastFM();

  entry.addEventListener("click", async () => {
    entry.classList.add("hidden");
    card.classList.add("revealed");
    bgVideo.muted = false;
    bgVideo.volume = 1;
    try { await bgVideo.play(); } catch (_) {}
    try { await document.getElementById("music").play(); } catch (_) {}
  }, { once: true });

  volumeBtn.addEventListener("click", () => {
    bgVideo.muted = !bgVideo.muted;
    volumeBtn.textContent = bgVideo.muted ? "🔇" : "🔊";
  });

  if (CONFIG.cardTiltIntensity > 0) {
    const tilt = (x, y) => `translate(-50%,-50%) perspective(${CONFIG.cardTiltPerspective}) rotateX(${x}deg) rotateY(${y}deg)`;
    const reset = () => card.style.transform = tilt(0, 0);
    const apply = (clientX, clientY) => {
      const rect = card.getBoundingClientRect();
      const ox = (clientX - rect.left) / rect.width - .5;
      const oy = (clientY - rect.top) / rect.height - .5;
      card.style.transform = tilt(-oy * 2 * CONFIG.cardTiltIntensity, ox * 2 * CONFIG.cardTiltIntensity);
    };
    card.addEventListener("mousemove", e => apply(e.clientX, e.clientY));
    card.addEventListener("mouseleave", reset);
    card.addEventListener("touchmove", e => apply(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
    card.addEventListener("touchend", reset);
  }
});

function initMusicPlayer() {
  const music = document.getElementById("music");
  const playButton = document.getElementById("playButton");
  const restartButton = document.getElementById("restartButton");
  const muteButton = document.getElementById("muteButton");
  const progress = document.getElementById("progress");
  const volume = document.getElementById("volume");
  const currentTime = document.getElementById("currentTime");
  const duration = document.getElementById("duration");

  music.volume = 1;

  const formatTime = seconds => {
    if (!Number.isFinite(seconds)) return "0:00";
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  };

  const updateButton = () => {
    playButton.innerHTML = music.paused
      ? '<i class="fa-solid fa-play"></i>'
      : '<i class="fa-solid fa-pause"></i>';
  };

  playButton.addEventListener("click", () => music.paused ? music.play().catch(() => {}) : music.pause());
  restartButton.addEventListener("click", () => {
    music.currentTime = 0;
    music.play().catch(() => {});
  });

  muteButton.addEventListener("click", () => {
    music.muted = !music.muted;
    muteButton.innerHTML = music.muted
      ? '<i class="fa-solid fa-volume-xmark"></i>'
      : '<i class="fa-solid fa-volume-high"></i>';
  });

  volume.addEventListener("input", () => {
    music.volume = Number(volume.value);
    if (music.volume > 0) music.muted = false;
    muteButton.innerHTML = music.muted || music.volume === 0
      ? '<i class="fa-solid fa-volume-xmark"></i>'
      : '<i class="fa-solid fa-volume-high"></i>';
  });

  progress.addEventListener("input", () => {
    if (Number.isFinite(music.duration) && music.duration > 0)
      music.currentTime = (Number(progress.value) / 100) * music.duration;
  });

  music.addEventListener("loadedmetadata", () => duration.textContent = formatTime(music.duration));
  music.addEventListener("timeupdate", () => {
    if (music.duration) progress.value = (music.currentTime / music.duration) * 100;
    currentTime.textContent = formatTime(music.currentTime);
  });
  music.addEventListener("play", updateButton);
  music.addEventListener("pause", updateButton);
  music.addEventListener("ended", updateButton);
}

const FALLBACK_ART = "assets/favicon.png";
let lastTrackKey = "";
let currentPreviewController = null;

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w]+/g, " ")
    .trim();
}

function trackKey(track) {
  return `${normalize(track.artist?.["#text"] || track.artist)}::${normalize(track.name)}`;
}

function getImageUrls(track) {
  return (track.image || [])
    .map(image => image && image["#text"])
    .filter(url => url && url.trim())
    .reverse();
}

function setSafeArtwork(img, urls) {
  img.src = FALLBACK_ART;
  let index = 0;

  const next = () => {
    if (index >= urls.length) return;
    const url = urls[index++];
    const test = new Image();
    test.onload = () => img.src = url;
    test.onerror = next;
    test.src = url;
  };
  next();
}

function clearTrackInfo() {
  document.querySelectorAll(".lastfm-art, .lastfm-name, .lastfm-artist, .lastfm-album").forEach(el => el.remove());
}

function localMatch(track) {
  const wanted = trackKey(track);
  return (CONFIG.musicLibrary || []).find(item => {
    return `${normalize(item.artist)}::${normalize(item.title)}` === wanted;
  });
}

async function getRemotePreview(track) {
  if (!CONFIG.useRemotePreviewFallback) return null;

  if (currentPreviewController) currentPreviewController.abort();
  currentPreviewController = new AbortController();

  const term = encodeURIComponent(`${track.artist?.["#text"] || track.artist || ""} ${track.name || ""}`);
  const url = `https://itunes.apple.com/search?term=${term}&entity=song&limit=5`;

  try {
    const response = await fetch(url, { signal: currentPreviewController.signal });
    if (!response.ok) return null;
    const data = await response.json();
    const wantedArtist = normalize(track.artist?.["#text"] || track.artist);
    const wantedTitle = normalize(track.name);

    const exact = (data.results || []).find(result =>
      normalize(result.artistName) === wantedArtist &&
      normalize(result.trackName) === wantedTitle &&
      result.previewUrl
    );

    return exact?.previewUrl || (data.results || []).find(result => result.previewUrl)?.previewUrl || null;
  } catch (_) {
    return null;
  }
}

async function playTrackForLastFM(track) {
  const music = document.getElementById("music");
  const local = localMatch(track);

  music.pause();
  music.currentTime = 0;

  if (local?.src) {
    music.src = local.src;
    music.dataset.source = "local";
    try { await music.play(); } catch (_) {}
    return "full local track";
  }

  const preview = await getRemotePreview(track);
  if (preview) {
    music.src = preview;
    music.dataset.source = "remote-preview";
    try { await music.play(); } catch (_) {}
    return "30-second preview";
  }

  music.removeAttribute("src");
  music.load();
  return "no playable audio found";
}

async function updateLastFM() {
  const widget = document.getElementById("widget");
  const loading = document.getElementById("loading");
  const playState = document.getElementById("playState");
  const lastfmLink = document.getElementById("lastfmLink");
  const playerArt = document.getElementById("playerArt");
  const playerTrack = document.getElementById("playerTrack");
  const playerArtist = document.getElementById("playerArtist");
  const playerStatus = document.getElementById("playerStatus");

  if (!CONFIG.lastfmUsername || !CONFIG.lastfmApiKey) {
    playState.textContent = "Last.fm configuration required";
    loading.textContent = "Add your username and API key in js/config.js.";
    return;
  }

  const params = new URLSearchParams({
    method: "user.getRecentTracks",
    user: CONFIG.lastfmUsername,
    api_key: CONFIG.lastfmApiKey,
    limit: "1",
    format: "json"
  });

  try {
    const response = await fetch(`https://ws.audioscrobbler.com/2.0/?${params}`);
    if (!response.ok) throw new Error(`Last.fm HTTP error ${response.status}`);

    const data = await response.json();
    if (data.error) throw new Error(`Last.fm ${data.error}: ${data.message}`);

    const tracks = data.recenttracks?.track;
    const track = Array.isArray(tracks) ? tracks[0] : tracks;
    if (!track) throw new Error("No recent track found.");

    const trackName = track.name || "Unknown Track";
    const artistName = track.artist?.["#text"] || track.artist || "Unknown Artist";
    const albumName = track.album?.["#text"] || "";
    const isNowPlaying = track["@attr"]?.nowplaying === true || track["@attr"]?.nowplaying === "true";

    playerTrack.textContent = trackName;
    playerArtist.textContent = artistName;
    playerStatus.textContent = isNowPlaying ? "Now Playing" : "Last Played";
    setSafeArtwork(playerArt, getImageUrls(track));

    clearTrackInfo();
    const art = document.createElement("img");
    art.className = "lastfm-art";
    art.alt = "Album artwork";
    setSafeArtwork(art, getImageUrls(track));
    widget.appendChild(art);

    const name = document.createElement("h3");
    name.className = "lastfm-name";
    name.textContent = trackName;
    widget.appendChild(name);

    const artist = document.createElement("p");
    artist.className = "lastfm-artist";
    artist.textContent = artistName;
    widget.appendChild(artist);

    if (albumName) {
      const album = document.createElement("p");
      album.className = "lastfm-album";
      album.textContent = albumName;
      widget.appendChild(album);
    }

    lastfmLink.href = `https://www.last.fm/user/${encodeURIComponent(CONFIG.lastfmUsername)}`;
    playState.textContent = isNowPlaying ? "Now Playing" : "Last Played";
    loading.classList.add("hidden");

    const key = trackKey(track);
    if (key !== lastTrackKey) {
      lastTrackKey = key;
      const result = await playTrackForLastFM(track);
      loading.textContent = result === "full local track"
        ? "Playing the matching local file."
        : result === "30-second preview"
          ? "Playing a 30-second preview while no local copy is configured."
          : "Track found on Last.fm, but no playable copy is configured.";
      loading.classList.remove("hidden");
    }
  } catch (error) {
    console.error("Last.fm error:", error);
    playState.textContent = "Last.fm unavailable";
    loading.textContent = error.message || "Couldn't load Last.fm.";
    loading.classList.remove("hidden");
  }
}

function initLastFM() {
  updateLastFM();
  setInterval(updateLastFM, CONFIG.lastfmRefreshInterval || 30000);
}

function initTabTitle(text) {
  let index = 0;
  let typing = true;
  function tick() {
    if (typing) {
      document.title = text.substring(0, index + 1);
      index++;
      if (index >= text.length) {
        typing = false;
        setTimeout(tick, 1500);
        return;
      }
    } else {
      document.title = text.substring(0, index - 1);
      index--;
      if (index <= 0) typing = true;
    }
    setTimeout(tick, 100);
  }
  tick();
}

function initParticles() {
  const canvas = document.getElementById("bg-canvas");
  const ctx = canvas.getContext("2d");
  const { particleColor, particleCount, particleFallDuration, particleSwayDuration, particleSwayAmount, particleParallaxStrength } = CONFIG;
  let particles = [];
  let mouseX = innerWidth / 2;

  document.addEventListener("mousemove", e => mouseX = e.clientX);

  function resize() {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    particles = [];
    for (let i = 0; i < particleCount; i++) {
      particles.push({
        baseX: Math.random() * canvas.width,
        y: Math.random() * canvas.height * 1.5 - canvas.height * .5,
        r: 1 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2,
        fall: (canvas.height * 1.1) / (particleFallDuration * 60) * (.7 + Math.random() * .6),
        opacity: .4 + Math.random() * .6
      });
    }
  }

  function draw() {
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = particleColor;
    const parallax = -(mouseX - canvas.width / 2) * particleParallaxStrength;

    particles.forEach(p => {
      p.y += p.fall;
      if (p.y > canvas.height + 10) {
        p.y = -10;
        p.baseX = Math.random() * canvas.width;
      }
      const sway = Math.sin(performance.now() * .001 * (1 / particleSwayDuration) + p.phase) * particleSwayAmount;
      let x = p.baseX + sway + parallax;
      x = ((x % canvas.width) + canvas.width) % canvas.width;
      ctx.globalAlpha = p.opacity;
      ctx.beginPath();
      ctx.arc(x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    requestAnimationFrame(draw);
  }

  addEventListener("resize", resize);
  resize();
  draw();
}

function initCursorTrail() {
  const canvas = document.getElementById("cursor-canvas");
  const ctx = canvas.getContext("2d");
  const { shootingStarColors, shootingStarSize, shootingStarMaxParticles, shootingStarFadeFrames, shootingStarGlow } = CONFIG;
  let particles = [];

  function resize() {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
  }

  addEventListener("resize", resize);
  resize();

  document.addEventListener("mousemove", e => {
    for (let i = 0; i < shootingStarMaxParticles; i++) {
      particles.push({
        x: e.clientX + (Math.random() - .5) * 8,
        y: e.clientY + (Math.random() - .5) * 8,
        life: shootingStarFadeFrames,
        color: shootingStarColors[Math.floor(Math.random() * shootingStarColors.length)]
      });
    }
    if (particles.length > 250) particles.splice(0, particles.length - 250);
  });

  function draw() {
    ctx.clearRect(0,0,canvas.width,canvas.height);
    particles.forEach(p => {
      p.life--;
      const alpha = Math.max(0, p.life / shootingStarFadeFrames);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.shadowBlur = shootingStarGlow;
      ctx.shadowColor = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, shootingStarSize, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    particles = particles.filter(p => p.life > 0);
    requestAnimationFrame(draw);
  }
  draw();
}
