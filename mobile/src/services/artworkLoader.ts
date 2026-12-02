import { Asset } from 'expo-asset';
import { pickPaletteIndex } from '../theme';

const ARTWORK_MODULES = [
  require('../../assets/artwork/art-0.png'),
  require('../../assets/artwork/art-1.png'),
  require('../../assets/artwork/art-2.png'),
  require('../../assets/artwork/art-3.png'),
  require('../../assets/artwork/art-4.png'),
  require('../../assets/artwork/art-5.png'),
  require('../../assets/artwork/art-6.png'),
  require('../../assets/artwork/art-7.png'),
] as const;

let cachedArtworkUris: string[] | null = null;
let loadPromise: Promise<string[]> | null = null;

export async function ensureArtworkUris(): Promise<string[]> {
  if (cachedArtworkUris) return cachedArtworkUris;
  if (loadPromise) return loadPromise;

  loadPromise = Asset.loadAsync([...ARTWORK_MODULES])
    .then((assets) => {
      cachedArtworkUris = assets.map((a) => a.localUri || a.uri);
      return cachedArtworkUris;
    })
    .catch(() => []);

  return loadPromise;
}

export async function getArtworkUriForTrack(trackId: string): Promise<string | undefined> {
  const uris = await ensureArtworkUris();
  if (uris.length === 0) return undefined;
  return uris[pickPaletteIndex(trackId) % uris.length];
}
