export interface GiftFilmGuest { name: string; days: number; lines: string[]; christmas?: boolean; texts?: { days?: string; bouquet?: string; tree?: string } }
export interface GiftFilm {
  FILM_LENGTH: number; paused: boolean; autoQuality: boolean; el: HTMLDivElement;
  setGuest(guest: GiftFilmGuest): void;
  play(getTime: () => number, options?: { onEnd?: () => void; calm?: boolean }): void;
  stop(): void; setExplore(on: boolean): void; goHome(): void; focus(planet: string): void; resize(): void;
  /** Development only: freeze the film at one second. */ seek(t: number): void; seekLogin(t: number): void; dispose(): void;
}
export const FILM_LENGTH: number;
export const CUES: Record<'flight' | 'days' | 'name' | 'bouquet' | 'tree' | 'midnight' | 'burst' | 'message' | 'back', number>;
export function createGiftFilm(container: HTMLElement, options?: { textures?: string | Record<string, string>; quality?: number; font?: string }): GiftFilm;
