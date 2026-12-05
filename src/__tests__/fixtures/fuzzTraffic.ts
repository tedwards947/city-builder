// Re-exports of the traffic accessors the fuzzer reads, in one place.
export { freewayNode, trafficVolume, freewayVolume, freewayLoad } from '../../sim/TrafficData';
import { freewayPieceVolume } from '../../sim/freewayPieces';
import type { TrafficData } from '../../sim/TrafficData';
/** The piece's volume, or NaN if the lookup itself falls off the arrays. */
export function freewayPieceVolumeSafe(d: TrafficData, anchor: number): number {
  try { return freewayPieceVolume(d, anchor); } catch { return Number.NaN; }
}
