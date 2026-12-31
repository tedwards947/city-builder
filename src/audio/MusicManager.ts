import type { Track } from './types';
import { t as tr } from '../i18n';
import { makeRoom, playInstrument } from './instruments';

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Frequency for a note name like "C4", "F#3" or "Bb2" (equal temperament, A4 = 440 Hz). */
export function noteFrequency(pitch: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(pitch);
  if (!m) return 440;
  const semis = SEMITONES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const midi = (Number(m[3]) + 1) * 12 + semis;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Name shown to the player: a take's own name ("Cloudy Sky · Drifting Over" -> "Drifting Over"). */
export function trackDisplayName(trackName: string): string {
  return trackName.split(' · ').pop()!;
}

/** A track's song family: takes are named "Song · Take", so "Dusty Roads · Prairie Waltz" is "Dusty Roads". */
const songOf = (t: Track) => t.name.split(' · ')[0];

/**
 * A shuffled pass through every track. Takes of one song are kept apart: no
 * song plays twice in a row, and the pass doesn't open with `afterSong` (the
 * song that ended the previous pass). The only exception is when one song has
 * more takes than everything else combined, so repeats can't be avoided.
 */
export function shufflePlaylist(tracks: Track[], random: () => number = Math.random, afterSong?: string): Track[] {
  const left = [...tracks];
  const out: Track[] = [];
  let prev = afterSong;
  while (left.length) {
    const counts = new Map<string, number>();
    for (const t of left) counts.set(songOf(t), (counts.get(songOf(t)) ?? 0) + 1);
    // A song holding half or more of what's left (rounded up) must take every other slot from here on,
    // starting now, or its takes end up side by side.
    const forced = [...counts].find(([song, n]) => song !== prev && n * 2 >= left.length + 1)?.[0];
    let pool = forced ? left.filter(t => songOf(t) === forced) : left.filter(t => songOf(t) !== prev);
    if (pool.length === 0) pool = left;
    const pick = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
    left.splice(left.indexOf(pick), 1);
    out.push(pick);
    prev = songOf(pick);
  }
  return out;
}

/** Master gain at full volume; the volume slider scales this. */
const BASE_GAIN = 0.12;
/** Seconds after Pause before the audio context sleeps, so notes already scheduled ring out. */
const STOP_TAIL = 6;
/**
 * How far ahead notes are scheduled, and how often the scheduler wakes. A tab that is playing audio isn't
 * throttled by the browser, so while it is hidden the scheduler looks further ahead and wakes far less
 * often (about 3 times a second instead of 40); what is heard is the same.
 */
const pace = () => typeof document !== 'undefined' && document.hidden ? { ahead: 1.5, every: 300 } : { ahead: 0.5, every: 25 };


export class MusicManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume = 1;
  private currentTrackIndex = 0;
  private tracks: Track[] = [];
  private isPlaying = false;
  private nextNoteTime = 0;
  private seqIndex = 0; 
  private noteIndex = 0; 
  private timerId: number | null = null;
  /** A pending suspend of the audio context (see syncPower). */
  private sleepTimer: ReturnType<typeof setTimeout> | null = null;
  private onTrackChange: (trackName: string) => void;
  /** Told whenever playback starts or stops or the track changes (the panel and the media keys follow it). */
  private listeners = new Set<() => void>();
  private random: () => number;
  public ready: Promise<void>;

  /** `random` is injectable so tests can shuffle deterministically. */
  constructor(onTrackChange: (trackName: string) => void, random: () => number = Math.random) {
    this.onTrackChange = onTrackChange;
    this.random = random;
    this.ready = this.loadTracks();
  }

  private async loadTracks() {
    // In Vite, we can use import.meta.glob to find all tracks
    // In test environment, we might need to handle this differently if import.meta.glob is not available
    try {
      const modules = import.meta.glob('./tracks/*.ts');
      const loadedTracks: Track[] = [];
      
      for (const path in modules) {
        try {
          const mod = await modules[path]() as { track: Track };
          if (mod && mod.track) {
            loadedTracks.push(mod.track);
          }
        } catch (err) {
          console.error(`Failed to load track at ${path}:`, err);
        }
      }
      
      this.tracks = shufflePlaylist(loadedTracks, this.random);
      
      if (this.tracks.length === 0) {
        console.warn("No tracks were successfully loaded.");
      }
    } catch (e) {
      // Handle environment where import.meta.glob is missing (like Node tests)
      console.warn("import.meta.glob not available, tracks must be added manually in this environment.");
    }
  }

  /** Calls `fn` whenever playback starts or stops or the track changes. Returns an unsubscribe. */
  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private trackChanged() {
    this.onTrackChange(this.tracks[this.currentTrackIndex].name);
    this.emit();
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }

  // Helper for tests or manual track addition
  public addTrack(track: Track) {
    this.tracks.push(track);
  }

  private ensureContext() {
    if (!this.ctx) {
      const AudioContextClass = (window as any).AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioContextClass();
      this.masterGain = this.ctx!.createGain();
      this.masterGain.connect(this.ctx!.destination);
      this.masterGain.gain.value = BASE_GAIN * this.volume;
      this.ctx!.onstatechange = () => this.onStateChange();
    }
  }

  /**
   * Keeps the audio context running only while the music can be heard: playing, at a volume above zero.
   * Otherwise it is suspended after `delay` seconds (once the last notes and the fade have rung out), so
   * the browser's audio thread can sleep; it resumes on play or when the volume comes back.
   */
  private syncPower(delay: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.isPlaying && this.volume > 0) {
      if (this.sleepTimer !== null) { clearTimeout(this.sleepTimer); this.sleepTimer = null; }
      if (ctx.state === 'suspended') ctx.resume();
    } else if (this.sleepTimer === null && typeof ctx.suspend === 'function') {
      this.sleepTimer = setTimeout(() => {
        this.sleepTimer = null;
        if (ctx.state === 'running' && !(this.isPlaying && this.volume > 0)) ctx.suspend();
      }, delay * 1000);
    }
  }

  /** The scheduler waits while the context is suspended, and carries on from where it was when it runs again. */
  private onStateChange() {
    if (this.ctx!.state === 'running' && this.isPlaying && this.timerId === null) this.scheduler();
  }

  public start() {
    if (this.tracks.length === 0) return;
    this.ensureContext();
    const wasPlaying = this.isPlaying;
    this.isPlaying = true;
    this.syncPower(0);
    if (wasPlaying) return;
    this.nextNoteTime = this.ctx!.currentTime;
    this.scheduler();
    this.trackChanged();
  }

  /** Whether it plays and the browser lets it be heard (at volume zero the context sleeps: nothing to wait for). */
  public hasStarted(): boolean {
    return this.isPlaying && (this.volume === 0 || this.ctx?.state === 'running');
  }

  public stop() {
    const wasPlaying = this.isPlaying;
    this.isPlaying = false;
    if (this.timerId) { clearTimeout(this.timerId); this.timerId = null; }
    this.syncPower(STOP_TAIL);
    if (wasPlaying) this.emit();
  }

  public toggle() {
    if (this.isPlaying) this.stop(); else this.start();
  }

  public next() {
    if (this.tracks.length === 0) return;
    const wasPlaying = this.isPlaying;
    this.stop();
    this.advance();
    this.noteIndex = 0;
    this.seqIndex = 0;
    if (wasPlaying) this.start(); else this.trackChanged();
  }

  /** Move to the next track in the shuffle; after the last one, reshuffle for a fresh pass. */
  private advance() {
    this.currentTrackIndex++;
    if (this.currentTrackIndex >= this.tracks.length) {
      const last = this.tracks[this.tracks.length - 1];
      this.tracks = shufflePlaylist(this.tracks, this.random, last && songOf(last));
      this.currentTrackIndex = 0;
    }
  }

  /** Every loaded track name, in the current shuffled order. */
  public getTrackNames(): string[] {
    return this.tracks.map(t => t.name);
  }

  /** Every loaded track's name and style, in the current shuffled order. */
  public getTrackList(): { name: string; genre: Track['genre'] }[] {
    return this.tracks.map(t => ({ name: t.name, genre: t.genre }));
  }

  /**
   * Jump to a track by name and play it from the top (starting playback if paused).
   * A fresh shuffle of the other tracks follows it. Returns false for an unknown name.
   */
  public playTrack(name: string): boolean {
    const picked = this.tracks.find(t => t.name === name);
    if (!picked) return false;
    this.stop();
    const rest = shufflePlaylist(this.tracks.filter(t => t !== picked), this.random, songOf(picked));
    this.tracks = [picked, ...rest];
    this.currentTrackIndex = 0;
    this.noteIndex = 0;
    this.seqIndex = 0;
    this.start();
    return true;
  }

  private scheduler() {
    const { ahead, every } = pace();
    let loopLimit = 0;
    while (this.isPlaying && this.nextNoteTime < this.ctx!.currentTime + ahead && loopLimit++ < 150) {
      this.playPatternStep();
    }
    // While the context is suspended its clock stands still, so there is nothing to schedule: wait for
    // onStateChange instead of polling.
    const halted = this.ctx!.state === 'suspended' || this.ctx!.state === 'closed';
    this.timerId = this.isPlaying && !halted ? setTimeout(() => this.scheduler(), every) as unknown as number : null;
  }

  private playPatternStep() {
    const track = this.tracks[this.currentTrackIndex];
    if (!track) return;
    
    const patternIdx = track.sequence[this.seqIndex % track.sequence.length];
    const pattern = track.patterns[patternIdx];
    const secondsPerBeat = 60.0 / track.bpm;
    
    pattern.forEach((voice, i) => {
      const note = voice[this.noteIndex % voice.length];
      if (note.pitch === 'rest') return;
      const seconds = (note.hold ?? note.length) * secondsPerBeat;
      const inst = track.instruments?.[i];
      if (inst) playInstrument(this.ctx!, this.lane(track.pans?.[i] ?? 0), inst, noteFrequency(note.pitch), this.nextNoteTime, seconds, note.vel ?? 1);
      else this.playNote(note.pitch, this.nextNoteTime, seconds, track.genre, i, note.vel ?? 1);
    });

    const stepLength = pattern[0][this.noteIndex % pattern[0].length].length * secondsPerBeat;
    this.nextNoteTime += stepLength;
    this.noteIndex++;

    if (this.noteIndex >= pattern[0].length) {
      this.noteIndex = 0;
      this.seqIndex++;
      
      if (this.seqIndex >= track.sequence.length) {
        this.advance();
        this.seqIndex = 0;
        this.trackChanged();
      }
    }
  }

  private playNote(pitch: string, time: number, duration: number, genre: string, voiceIndex: number, vel = 1) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain); gain.connect(this.masterGain);
    osc.frequency.setValueAtTime(noteFrequency(pitch), time);
    
    if (genre === 'edm') osc.type = voiceIndex === 0 ? 'sawtooth' : 'square';
    else if (genre === 'country') osc.type = voiceIndex === 0 ? 'triangle' : 'sine';
    else osc.type = 'sine';

    // 50 ms fade-in, shortened for fast notes so 16ths start on time
    const attack = Math.min(0.05, duration * 0.2);
    const release = duration * 0.8;
    gain.gain.value = 0; // silent before the note: see env() in sfx/synth.ts
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime((genre === 'ambient' ? 0.6 : 0.8) * vel, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration + release);
    osc.start(time); osc.stop(time + duration + release);
  }

  /**
   * Where an instrument voice plays: the room, through one panner per stereo position (built on first use
   * and shared by every note there, rather than a panner per note).
   */
  private room: GainNode | null = null;
  private panners = new Map<number, AudioNode>();
  private lane(pan: number): AudioNode {
    const room = (this.room ??= makeRoom(this.ctx!, this.masterGain!));
    if (!pan || typeof this.ctx!.createStereoPanner !== 'function') return room;
    let p = this.panners.get(pan);
    if (!p) {
      const node = this.ctx!.createStereoPanner();
      node.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(room);
      this.panners.set(pan, (p = node));
    }
    return p;
  }

  public getTrackName(): string { 
    if (this.tracks.length === 0) return tr('ui.music.trackLoading');
    return this.tracks[this.currentTrackIndex].name; 
  }
  
  public isCurrentlyPlaying(): boolean { return this.isPlaying; }

  /** The current track's style, or null while the tracks are loading. */
  public getTrackGenre(): Track['genre'] | null {
    return this.tracks[this.currentTrackIndex]?.genre ?? null;
  }

  /** Dip the music (to `depth` of its level) for `seconds`, then bring it back: room for a fanfare or an alarm. */
  public duck(seconds: number, depth = 0.6) {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime, g = this.masterGain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(BASE_GAIN * this.volume * depth, t, 0.08);
    g.setTargetAtTime(BASE_GAIN * this.volume, t + seconds, 0.4);
  }

  /** Music volume, 0..1. Takes effect immediately, with a short ramp to avoid clicks. */
  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(BASE_GAIN * this.volume, this.ctx.currentTime, 0.02);
    }
    this.syncPower(0.25);
  }

  public getVolume(): number { return this.volume; }
}
