import { t } from '../i18n';
import { trackDisplayName, type MusicManager } from './MusicManager';
import { effectsMuted, type SoundEffects } from './SoundEffects';

const PAUSED_KEY = 'city-builder.audioPaused';
const ARTIST = 'Concretta';

/** What MediaKeys needs from the browser; tests pass a stand-in. */
export interface MediaEnv {
  /** navigator.mediaSession, or null where there is none (or the audio is off by ?music=off / automation). */
  session: MediaSession | null;
  /** A silent, looping <audio> element (see silentLoop). */
  makeAudio: () => HTMLAudioElement;
  /** Whether the player has interacted with the page yet (media may only start after that). */
  activated: () => boolean;
  /** Calls `fn` on the player's next click, tap or key press. */
  onGesture: (fn: () => void) => void;
  load: () => boolean;
  save: (paused: boolean) => void;
}

/**
 * The game's audio as a "now playing" item for the computer: the keyboard's play/pause key (F8 on a Mac),
 * a headphone tap (AirPods), and the system's Now Playing controls pause and resume ALL the game's sound
 * (music, effects, ambience). The simulation keeps running; this is sound only. The pause is remembered
 * across reloads, and it stays in step with the music panel: its play button (or a song pick) lifts the pause,
 * and so does turning the FX slider up.
 *
 * Browsers hand media keys only to a page that is playing a media element; the game's sound is Web Audio,
 * so a silent <audio> loop plays alongside it while the game is audible (the game's sound itself is unchanged).
 * With no sound at all (?music=off, ?sfx=off, automation) the media session isn't claimed, nor on iPhones and iPads.
 */
export class MediaKeys {
  private readonly music: MusicManager;
  private readonly fx: SoundEffects;
  private readonly env: MediaEnv;
  private paused: boolean;
  /** Whether the music was playing when the pause key was pressed, so play brings it back. */
  private musicWas = true;
  private audio: HTMLAudioElement | null = null;
  private artwork: MediaImage[] = [];
  private metaKey = '';
  private syncQueued = false;
  private waitingForGesture = false;

  constructor(music: MusicManager, fx: SoundEffects, env: MediaEnv = browserEnv()) {
    this.music = music;
    this.fx = fx;
    this.env = env;
    this.paused = env.load();
    if (this.paused) fx.setPaused(true);
    fx.onUnpause = () => this.setPaused(false);
    music.subscribe(() => this.onMusic());

    const session = env.session;
    if (!session) return;
    const handle = (action: MediaSessionAction, fn: () => void) => {
      try { session.setActionHandler(action, fn); } catch { /* action not supported here */ }
    };
    handle('play', () => this.play());
    handle('pause', () => this.pause());
    handle('stop', () => this.pause());
    handle('nexttrack', () => this.music.next());
    loadArtwork().then(art => { this.artwork = art; this.metaKey = ''; this.sync(); }, () => {});
    this.sync();
  }

  /** Whether the media keys have the game's audio paused. */
  get isPaused(): boolean { return this.paused; }

  /** The pause key: silence everything, remembering whether the music was on. */
  pause(): void {
    if (this.paused) return;
    this.musicWas = this.music.isCurrentlyPlaying();
    this.setPaused(true);
    this.music.stop();
  }

  /**
   * The play key: bring the sound back, and the music with it if it was on when paused. When nothing at all
   * could be heard (the music off and the effects at zero), play means the music.
   */
  play(): void {
    const wasPaused = this.paused;
    this.setPaused(false);
    if (!this.music.isCurrentlyPlaying() && (!wasPaused || this.musicWas || this.fx.level === 0)) this.music.start();
    this.queueSync();
  }

  private setPaused(p: boolean): void {
    if (p === this.paused && this.fx.isPaused() === p) return;
    this.paused = p;
    this.fx.setPaused(p);
    this.env.save(p);
    this.queueSync();
  }

  /** The music started (its play button, a song pick) while paused: that lifts the pause. */
  private onMusic(): void {
    if (this.paused && this.music.isCurrentlyPlaying()) { this.musicWas = true; this.setPaused(false); }
    this.queueSync();
  }

  /** Batches the several changes one action makes (a track change stops and starts the music) into one sync. */
  private queueSync(): void {
    if (this.syncQueued) return;
    this.syncQueued = true;
    queueMicrotask(() => { this.syncQueued = false; this.sync(); });
  }

  /** Whether any of the game's sound can be heard now. */
  private get audible(): boolean {
    return !this.paused && (this.music.isCurrentlyPlaying() || this.fx.level > 0);
  }

  /** Tells the system what's playing, and plays or pauses the silent loop to match. */
  private sync(): void {
    const session = this.env.session;
    if (!session) return;
    const playing = this.audible;
    if (playing && !this.audio && !this.env.activated()) {
      // Media can't start before the player's first click; the game's sound starts then too.
      if (!this.waitingForGesture) {
        this.waitingForGesture = true;
        this.env.onGesture(() => { this.waitingForGesture = false; this.sync(); });
      }
      return;
    }
    if (playing) {
      this.audio ??= this.env.makeAudio();
      if (this.audio.paused) {
        this.audio.play()?.catch(() => {
          // Refused (no interaction yet after all): try again on the next one.
          if (!this.waitingForGesture) {
            this.waitingForGesture = true;
            this.env.onGesture(() => { this.waitingForGesture = false; this.sync(); });
          }
        });
      }
    } else if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
    if (!this.audio) return; // not claimed yet
    session.playbackState = playing ? 'playing' : 'paused';
    this.setMetadata();
  }

  /** The song as the title ("Concretta" while only the city is heard), the game as the artist, the style as the album. */
  private setMetadata(): void {
    if (typeof MediaMetadata === 'undefined') return;
    const withMusic = this.music.isCurrentlyPlaying() || (this.paused && this.musicWas);
    const genre = this.music.getTrackGenre();
    const title = withMusic && genre ? trackDisplayName(this.music.getTrackName()) : ARTIST;
    const album = withMusic && genre ? t(`ui.music.styles.${genre}`) : '';
    const key = `${title}|${album}|${this.artwork.length}`;
    if (key === this.metaKey) return;
    this.metaKey = key;
    this.env.session!.metadata = new MediaMetadata({ title, artist: ARTIST, album, artwork: this.artwork });
  }
}

/**
 * A silent WAV: `seconds` of 8-bit mono at 8 kHz. Played on a loop, it gives the page the media element that
 * browsers want before they send it media keys. Ten seconds, since Chrome ignores sounds under five as
 * passing effects.
 */
export function silentWav(seconds = 10, rate = 8000): Blob {
  const n = seconds * rate;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const str = (at: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128); // 8-bit PCM is unsigned: 128 is silence
  return new Blob([buf], { type: 'audio/wav' });
}

/** The game's logo as a PNG (Now Playing panels don't all take SVG). */
async function loadArtwork(): Promise<MediaImage[]> {
  if (typeof document === 'undefined') return [];
  const img = new Image();
  img.src = '/favicon.svg';
  await img.decode();
  const size = 512, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d')!.drawImage(img, 0, 0, size, size);
  const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png'));
  return blob ? [{ src: URL.createObjectURL(blob), sizes: `${size}x${size}`, type: 'image/png' }] : [];
}

/**
 * iPhones and iPads: left out. There a playing media element switches the page's sound to ignore the silent
 * switch, which would make the game audible on a silenced phone; and they have no keyboard media keys anyway.
 */
function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function browserEnv(): MediaEnv {
  const session = typeof navigator !== 'undefined' && 'mediaSession' in navigator && !effectsMuted() && !isIOS() ? navigator.mediaSession : null;
  return {
    session,
    makeAudio: () => {
      const a = new Audio();
      a.src = URL.createObjectURL(silentWav());
      a.loop = true;
      return a;
    },
    activated: () => (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? false,
    onGesture: fn => {
      const once = () => {
        window.removeEventListener('pointerdown', once, true);
        window.removeEventListener('keydown', once, true);
        fn(); // inside the gesture, which some browsers (Safari) require for play()
      };
      window.addEventListener('pointerdown', once, true);
      window.addEventListener('keydown', once, true);
    },
    load: () => { try { return localStorage.getItem(PAUSED_KEY) === '1'; } catch { return false; } },
    save: p => { try { if (p) localStorage.setItem(PAUSED_KEY, '1'); else localStorage.removeItem(PAUSED_KEY); } catch { /* storage unavailable */ } },
  };
}
