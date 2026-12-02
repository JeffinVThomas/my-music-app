import { API_BASE_URL } from '../config/api';
import { pickPaletteIndex } from '../theme';

export function getArtworkUrlForTrack(trackId: string): string {
  return `${API_BASE_URL}/artwork/art-${pickPaletteIndex(trackId)}.png`;
}
