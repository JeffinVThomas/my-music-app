export interface TrackPalette {
  gradient: readonly [string, string];
  backdropTop: string;
  miniCardBg: string;
}

const PALETTES: readonly TrackPalette[] = [
  { gradient: ['#EC4899', '#8B5CF6'], backdropTop: '#5B21B6', miniCardBg: '#2D1947' },
  { gradient: ['#F59E0B', '#EF4444'], backdropTop: '#991B1B', miniCardBg: '#421818' },
  { gradient: ['#06B6D4', '#3B82F6'], backdropTop: '#1D4ED8', miniCardBg: '#16244D' },
  { gradient: ['#10B981', '#047857'], backdropTop: '#065F46', miniCardBg: '#0E3629' },
  { gradient: ['#F97316', '#B91C1C'], backdropTop: '#9A3412', miniCardBg: '#3D170B' },
  { gradient: ['#14B8A6', '#6366F1'], backdropTop: '#3730A3', miniCardBg: '#1C1A45' },
  { gradient: ['#A855F7', '#EC4899'], backdropTop: '#86198F', miniCardBg: '#38123F' },
  { gradient: ['#22C55E', '#0EA5E9'], backdropTop: '#0369A1', miniCardBg: '#0D3147' },
];

export function pickPaletteIndex(seed: string | number): number {
  const str = String(seed);
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash % PALETTES.length;
}

export function pickPalette(seed: string | number): TrackPalette {
  return PALETTES[pickPaletteIndex(seed)];
}
