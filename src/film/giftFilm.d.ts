export interface GiftFilmGuest { name: string; /** YYYY-MM-DD, used for the Moon of that night */ birthday: string; days: number; lines: string[]; christmas?: boolean; texts?: { /** the date on screen */ born?: string; /** under the bouquet */ for?: string; /** written in the sky after the countdown */ year?: string; /** read by screen readers at the countdown */ midnight?: string; /** label of the last city */ home?: string; days?: string; bouquet?: string; tree?: string; moon?: string; star?: string; world?: string; here?: string; /** read by screen readers: what the video shows */ reel?: string } }
export interface GiftFilm {
  FILM_LENGTH: number; paused: boolean; autoQuality: boolean; el: HTMLDivElement;
  setGuest(guest: GiftFilmGuest): void;
  play(getTime: () => number, options?: { onEnd?: () => void; calm?: boolean }): void;
  stop(): void; setExplore(on: boolean): void; goHome(): void; focus(planet: string): void; resize(): void;
  /** Development only: freeze the film at one second. */ seek(t: number): void; seekLogin(t: number): void; dispose(): void;
}
export let FILM_LENGTH: number;
export const CUES: Record<'flight' | 'birth' | 'star' | 'days' | 'name' | 'bouquet' | 'tree' | 'midnight' | 'burst' | 'world' | 'message' | 'reel' | 'back', number>;
export const CITIES: { name: string; lat: number; lon: number; at: number; big?: boolean }[];
export function createGiftFilm(container: HTMLElement, options?: { textures?: string | Record<string, string>; quality?: number; font?: string; /** silent vertical video shown before the end */ reel?: { src: string; seconds?: number } | null }): GiftFilm;
