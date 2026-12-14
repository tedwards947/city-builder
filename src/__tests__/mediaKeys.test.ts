import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MediaKeys, silentWav, type MediaEnv } from '../audio/MediaKeys';
import type { MusicManager } from '../audio/MusicManager';
import type { SoundEffects } from '../audio/SoundEffects';

// Stand-ins for the music and the effects: just the parts the media keys use.
function fakeMusic() {
  const subs = new Set<() => void>();
  const m = {
    playing: false,
    name: 'Cloudy Sky · Drifting Over',
    isCurrentlyPlaying: () => m.playing,
    start: vi.fn(() => { if (!m.playing) { m.playing = true; subs.forEach(f => f()); } }),
    stop: vi.fn(() => { if (m.playing) { m.playing = false; subs.forEach(f => f()); } }),
    next: vi.fn(),
    getTrackName: () => m.name,
    getTrackGenre: () => 'ambient' as const,
    subscribe: (f: () => void) => { subs.add(f); return () => subs.delete(f); },
  };
  return m;
}
function fakeFx(volume = 0.8) {
  const f = {
    volume, paused: false, onUnpause: null as null | (() => void),
    setPaused: vi.fn((p: boolean) => { f.paused = p; }),
    isPaused: () => f.paused,
    get level() { return f.paused ? 0 : f.volume; },
  };
  return f;
}
function fakeEnv(stored = false) {
  const handlers = new Map<string, () => void>();
  const audio = { paused: true, play: vi.fn(() => { audio.paused = false; return Promise.resolve(); }), pause: vi.fn(() => { audio.paused = true; }) };
  const session = {
    playbackState: 'none', metadata: null as null | Record<string, unknown>,
    setActionHandler: (a: string, fn: () => void) => handlers.set(a, fn),
  };
  const env = {
    session: session as unknown as MediaSession | null,
    makeAudio: vi.fn(() => audio as unknown as HTMLAudioElement),
    activated: (): boolean => true,
    onGesture: vi.fn(),
    load: () => stored,
    save: vi.fn(),
  } satisfies MediaEnv;
  return { env, session, audio, press: (a: string) => handlers.get(a)!() };
}
const settle = () => new Promise<void>(r => queueMicrotask(r));

class FakeMetadata { constructor(init: Record<string, unknown>) { Object.assign(this, init); } }

describe('MediaKeys', () => {
  let music: ReturnType<typeof fakeMusic>, fx: ReturnType<typeof fakeFx>;
  beforeEach(() => {
    vi.stubGlobal('MediaMetadata', FakeMetadata);
    music = fakeMusic();
    fx = fakeFx();
  });
  const make = (e: ReturnType<typeof fakeEnv>) => new MediaKeys(music as unknown as MusicManager, fx as unknown as SoundEffects, e.env);

  it('claims the media session once the game is heard, with the song, the game and its style', async () => {
    const e = fakeEnv();
    make(e);
    music.start();
    await settle();
    expect(e.audio.play).toHaveBeenCalled();
    expect(e.session.playbackState).toBe('playing');
    expect(e.session.metadata).toMatchObject({ title: 'Drifting Over', artist: 'Concretta', album: 'Ambient' });
  });

  it('pause silences the music and the effects (not the game), and play brings both back', async () => {
    const e = fakeEnv();
    const keys = make(e);
    music.start();
    await settle();
    e.press('pause');
    await settle();
    expect(music.playing).toBe(false);
    expect(fx.paused).toBe(true);
    expect(keys.isPaused).toBe(true);
    expect(e.env.save).toHaveBeenLastCalledWith(true);
    expect(e.session.playbackState).toBe('paused');
    expect(e.audio.paused).toBe(true);
    e.press('play');
    await settle();
    expect(music.playing).toBe(true);
    expect(fx.paused).toBe(false);
    expect(e.env.save).toHaveBeenLastCalledWith(false);
    expect(e.session.playbackState).toBe('playing');
    expect(e.audio.paused).toBe(false);
  });

  it('play leaves the music off if it was off when paused (the effects were what played)', async () => {
    const e = fakeEnv();
    make(e);
    await settle();
    expect(e.session.playbackState).toBe('playing');   // the city's sounds alone
    e.press('pause');
    e.press('play');
    await settle();
    expect(music.start).not.toHaveBeenCalled();
    expect(fx.paused).toBe(false);
  });

  it('play starts the music when nothing at all could be heard', async () => {
    fx.volume = 0;
    const e = fakeEnv();
    make(e);
    await settle();
    expect(e.audio.play).not.toHaveBeenCalled();         // silent: nothing to claim
    e.press('play');
    await settle();
    expect(music.playing).toBe(true);
  });

  it('stays in step with the panel: its play button lifts the pause, and so does turning the FX up', async () => {
    const e = fakeEnv();
    const keys = make(e);
    music.start();
    e.press('pause');
    music.start();                                       // the panel's play button
    await settle();
    expect(keys.isPaused).toBe(false);
    expect(fx.paused).toBe(false);
    expect(e.session.playbackState).toBe('playing');
    e.press('pause');
    fx.paused = false; fx.onUnpause!();                  // SoundEffects.setVolume lifting the pause
    await settle();
    expect(keys.isPaused).toBe(false);
    expect(e.env.save).toHaveBeenLastCalledWith(false);
  });

  it('remembers a pause across reloads: the effects start silenced', () => {
    const e = fakeEnv(true);
    const keys = make(e);
    expect(keys.isPaused).toBe(true);
    expect(fx.paused).toBe(true);
  });

  it('waits for the first click before starting media', async () => {
    const e = fakeEnv();
    e.env.activated = () => false;
    make(e);
    await settle();
    expect(e.audio.play).not.toHaveBeenCalled();
    expect(e.env.onGesture).toHaveBeenCalledTimes(1);
    e.env.activated = () => true;
    e.env.onGesture.mock.calls[0][0]();
    expect(e.audio.play).toHaveBeenCalled();
  });

  it('next track skips the song', () => {
    const e = fakeEnv();
    make(e);
    e.press('nexttrack');
    expect(music.next).toHaveBeenCalled();
  });

  it('does nothing with the session where there is none (?music=off, automation)', async () => {
    const e = fakeEnv();
    const keys = make({ ...e, env: { ...e.env, session: null } });
    music.start();
    await settle();
    expect(e.env.makeAudio).not.toHaveBeenCalled();
    keys.pause();
    expect(music.playing).toBe(false);
  });
});

describe('silentWav', () => {
  it('is ten seconds of 8-bit silence', async () => {
    const blob = silentWav();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes.length).toBe(44 + 80000);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
    expect(bytes.slice(44).every(b => b === 128)).toBe(true);
  });
});
