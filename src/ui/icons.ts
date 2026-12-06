export type IconBiome = 'meadow' | 'desert' | 'snow' | 'volcano';
export type IconPowerup = 'heal' | 'rapid' | 'shield' | 'speed';
export type IconUpgrade = 'armor' | 'fireRate' | 'speed' | 'power';

/**
 * Custom cartoon vector SVG icon set (bold dark comic strokes, glossy top highlights,
 * vibrant Brawl Stars / Supercell arcade colors). Zero external requests — 100% APK offline safe.
 */
export const ICONS = {
  tankEmblem: `
    <svg viewBox="0 0 96 72" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="te-shield" x1="48" y1="4" x2="48" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#ffd94a"/>
          <stop offset="55%" stop-color="#ff9b1a"/>
          <stop offset="100%" stop-color="#d85b00"/>
        </linearGradient>
        <linearGradient id="te-tank" x1="48" y1="16" x2="48" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#5ae4ff"/>
          <stop offset="100%" stop-color="#1b67df"/>
        </linearGradient>
      </defs>
      <path d="M12 14L48 4L84 14V38C84 54 67 64 48 69C29 64 12 54 12 38V14Z" fill="url(#te-shield)" stroke="#141e36" stroke-width="5" stroke-linejoin="round"/>
      <path d="M19 19L48 11L77 19V37C77 49 63 57 48 61.5C33 57 19 49 19 37V19Z" fill="#1b2d58" stroke="#141e36" stroke-width="3"/>
      <rect x="24" y="42" width="48" height="13" rx="6.5" fill="#2c3c59" stroke="#0f172a" stroke-width="3.5"/>
      <circle cx="33" cy="48.5" r="3" fill="#8fb3e8"/>
      <circle cx="48" cy="48.5" r="3" fill="#8fb3e8"/>
      <circle cx="63" cy="48.5" r="3" fill="#8fb3e8"/>
      <rect x="28" y="33" width="40" height="12" rx="5.5" fill="url(#te-tank)" stroke="#0f172a" stroke-width="3.5"/>
      <rect x="52" y="21" width="24" height="8" rx="4" fill="#ffe159" stroke="#0f172a" stroke-width="3"/>
      <rect x="70" y="19.5" width="7" height="11" rx="2.5" fill="#ff9f1c" stroke="#0f172a" stroke-width="2.5"/>
      <rect x="34" y="18" width="24" height="17" rx="8" fill="url(#te-tank)" stroke="#0f172a" stroke-width="3.5"/>
      <path d="M39 22H52" stroke="#ffffff" stroke-opacity="0.7" stroke-width="3" stroke-linecap="round"/>
      <polygon points="46,21 48,25.5 53,26 49.2,29 50.4,33.8 46,31.2 41.6,33.8 42.8,29 39,26 44,25.5" fill="#ffe047" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>
    </svg>
  `,

  heart: `
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M16 27.8C16 27.8 4.2 20.5 4.2 11.8C4.2 7.5 7.4 4.5 11.2 4.5C13.6 4.5 15.2 5.9 16 7.4C16.8 5.9 18.4 4.5 20.8 4.5C24.6 4.5 27.8 7.5 27.8 11.8C27.8 20.5 16 27.8 16 27.8Z" fill="#ff425e" stroke="#181f38" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M8.5 11.2C8.5 9.2 10 8 11.8 8" stroke="#ffb3c0" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,

  heartEmpty: `
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M16 27.8C16 27.8 4.2 20.5 4.2 11.8C4.2 7.5 7.4 4.5 11.2 4.5C13.6 4.5 15.2 5.9 16 7.4C16.8 5.9 18.4 4.5 20.8 4.5C24.6 4.5 27.8 7.5 27.8 11.8C27.8 20.5 16 27.8 16 27.8Z" fill="#2c3554" stroke="#141a2e" stroke-width="2.8" stroke-linejoin="round"/>
    </svg>
  `,

  shield: `
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M16 3.5L26.5 7.5V15.5C26.5 22 22 26.8 16 29C10 26.8 5.5 22 5.5 15.5V7.5L16 3.5Z" fill="#32d5ff" stroke="#141e36" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M16 7L23 9.7V15.5C23 20.2 19.9 23.6 16 25.3V7Z" fill="#1798e6"/>
      <path d="M9.5 10.5L14 8.8" stroke="#ffffff" stroke-opacity="0.85" stroke-width="2.2" stroke-linecap="round"/>
    </svg>
  `,

  skullCrown: `
    <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M9 14L12 5L20 10L28 5L31 14H9Z" fill="#ffd94a" stroke="#181f38" stroke-width="2.6" stroke-linejoin="round"/>
      <circle cx="20" cy="10.5" r="2" fill="#ff4757"/>
      <path d="M10 21C10 15.5 14.4 13 20 13C25.6 13 30 15.5 30 21C30 24.4 28.4 26.8 26.5 28V33.5H13.5V28C11.6 26.8 10 24.4 10 21Z" fill="#f7f9ff" stroke="#181f38" stroke-width="2.8" stroke-linejoin="round"/>
      <circle cx="15.5" cy="21.5" r="2.8" fill="#181f38"/>
      <circle cx="24.5" cy="21.5" r="2.8" fill="#181f38"/>
      <circle cx="15.5" cy="21.2" r="1.1" fill="#ff4757"/>
      <circle cx="24.5" cy="21.2" r="1.1" fill="#ff4757"/>
      <path d="M17 30V33.5M20 30V33.5M23 30V33.5" stroke="#181f38" stroke-width="2.2" stroke-linecap="round"/>
    </svg>
  `,

  coin: `
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="16" cy="16" r="12.5" fill="#ffb81c" stroke="#181f38" stroke-width="2.8"/>
      <circle cx="16" cy="16" r="9.2" fill="#ffe159" stroke="#d47a00" stroke-width="1.8"/>
      <polygon points="16,9.5 17.8,13.6 22.3,14 18.8,16.9 19.9,21.3 16,18.9 12.1,21.3 13.2,16.9 9.7,14 14.2,13.6" fill="#ff9500" stroke="#994b00" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="M10.5 9.5C12 8.2 13.8 7.5 16 7.5" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
    </svg>
  `,

  trophy: `
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M9 7H23V14C23 18.4 19.9 21.5 16 21.5C12.1 21.5 9 18.4 9 14V7Z" fill="#ffd94a" stroke="#181f38" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M9 9H5.5C5.5 13 7 15.5 9.5 15.5M23 9H26.5C26.5 13 25 15.5 22.5 15.5" stroke="#ffb01a" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M16 21.5V26M11 26.5H21" stroke="#181f38" stroke-width="3" stroke-linecap="round"/>
      <path d="M12.5 10.5V14.5" stroke="#fff7c2" stroke-width="2.2" stroke-linecap="round"/>
    </svg>
  `,

  flame: `
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M16.8 3.5C18.5 8.5 24 10.5 24 17.2C24 22.8 20.5 27.5 15.8 27.5C10.8 27.5 7.5 23.4 7.5 18.2C7.5 14 10 11 11.4 9.5C11.4 12.2 12.8 13.2 13.5 13.2C13 9.2 14.5 6 16.8 3.5Z" fill="#ff6a1a" stroke="#181f38" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M16 14.5C17.5 17 20 18.3 20 21.3C20 23.8 18.2 25.5 15.8 25.5C13.5 25.5 12 23.8 12 21.4C12 19 14 17.5 16 14.5Z" fill="#ffe159"/>
    </svg>
  `,

  fireBlast: `
    <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="20" cy="20" r="14" stroke="#ffffff" stroke-width="3.2" stroke-dasharray="6 4"/>
      <circle cx="20" cy="20" r="6" fill="#ffe159" stroke="#181f38" stroke-width="2.6"/>
      <path d="M20 3V10M20 30V37M3 20H10M30 20H37" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round"/>
    </svg>
  `,

  jumpBoost: `
    <svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M18 5L28 16H22V25H14V16H8L18 5Z" fill="#ffe159" stroke="#181f38" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M11 29H25" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/>
    </svg>
  `,

  cam1p: `
    <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="14" cy="14" r="9" stroke="currentColor" stroke-width="2.8"/>
      <circle cx="14" cy="14" r="2.8" fill="#ffe159"/>
      <path d="M14 2V6.5M14 21.5V26M2 14H6.5M21.5 14H26" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>
    </svg>
  `,

  cam3p: `
    <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="4" y="8" width="14" height="12" rx="3.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="2.6"/>
      <path d="M18 12L24.5 8.5V19.5L18 16V12Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    </svg>
  `,

  soundOn: `
    <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M5 10.5H10L16.5 5.5V22.5L10 17.5H5V10.5Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
      <path d="M20 10C21.6 11.4 22.3 12.6 22.3 14C22.3 15.4 21.6 16.6 20 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M22.8 7C25.2 9.1 26.2 11.4 26.2 14C26.2 16.6 25.2 18.9 22.8 21" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
    </svg>
  `,

  soundOff: `
    <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M5 10.5H10L16.5 5.5V22.5L10 17.5H5V10.5Z" fill="currentColor" fill-opacity="0.55" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
      <path d="M20 10.5L25.5 17.5M25.5 10.5L20 17.5" stroke="#ff6b6b" stroke-width="2.8" stroke-linecap="round"/>
    </svg>
  `,

  pause: `
    <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6.5" y="5.5" width="5.5" height="17" rx="2.5" fill="currentColor"/>
      <rect x="16" y="5.5" width="5.5" height="17" rx="2.5" fill="currentColor"/>
    </svg>
  `,

  play: `
    <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M8 5.5L23.5 14L8 22.5V5.5Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    </svg>
  `,

  replay: `
    <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M22.5 14A8.5 8.5 0 1 1 19 7.2" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
      <path d="M19.5 3.8L20.5 9.2L15 8.8" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `,

  home: `
    <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M4.5 13L14 5L23.5 13V23H17.5V16.5H10.5V23H4.5V13Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    </svg>
  `,

  lock: `
    <svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M9.5 12V9.5C9.5 7 11.5 5 14 5C16.5 5 18.5 7 18.5 9.5V12" stroke="#b9c7e6" stroke-width="2.8" stroke-linecap="round"/>
      <rect x="6.5" y="12" width="15" height="11.5" rx="3.5" fill="#4f5f85" stroke="#181f38" stroke-width="2.4"/>
      <circle cx="14" cy="17.5" r="2" fill="#ffe159"/>
    </svg>
  `,
};

export function starSvg(filled: boolean): string {
  return filled
    ? `<svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
         <polygon points="14,2.8 17.5,9.9 25.3,11 19.6,16.5 21,24.3 14,20.6 7,24.3 8.4,16.5 2.7,11 10.5,9.9" fill="#ffd94a" stroke="#181f38" stroke-width="2.3" stroke-linejoin="round"/>
         <path d="M14 5.5L15.8 9.4" stroke="#fff7bf" stroke-width="1.8" stroke-linecap="round"/>
       </svg>`
    : `<svg viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
         <polygon points="14,2.8 17.5,9.9 25.3,11 19.6,16.5 21,24.3 14,20.6 7,24.3 8.4,16.5 2.7,11 10.5,9.9" fill="#293558" stroke="#141c33" stroke-width="2.3" stroke-linejoin="round"/>
       </svg>`;
}

export function powerupIcon(type: IconPowerup): string {
  switch (type) {
    case 'heal':
      return `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="4" y="4" width="24" height="24" rx="7" fill="#4be05c" stroke="#141e36" stroke-width="2.6"/>
        <path d="M16 9V23M9 16H23" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
      </svg>`;
    case 'rapid':
      return `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="16" cy="16" r="12.5" fill="#ff9f1c" stroke="#141e36" stroke-width="2.6"/>
        <path d="M17.5 6.5L9.5 17.5H15.5L14 25.5L22.5 14.5H16.5L17.5 6.5Z" fill="#fff59d" stroke="#141e36" stroke-width="2" stroke-linejoin="round"/>
      </svg>`;
    case 'shield':
      return ICONS.shield;
    case 'speed':
      return `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="16" cy="16" r="12.5" fill="#9b5cff" stroke="#141e36" stroke-width="2.6"/>
        <path d="M7 18L15 10V15L24 10L17 22V17L7 18Z" fill="#7df9ff" stroke="#141e36" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>`;
  }
}

export function upgradeIcon(id: IconUpgrade): string {
  switch (id) {
    case 'armor':
      return `<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M24 5L40 11V24C40 34 33 41 24 44C15 41 8 34 8 24V11L24 5Z" fill="#46e068" stroke="#141e36" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M24 16V30M17 23H31" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>
      </svg>`;
    case 'fireRate':
      return `<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="24" cy="24" r="18" fill="#ff9f1c" stroke="#141e36" stroke-width="3.5"/>
        <path d="M26 9L14 26H23L21 39L34 22H25L26 9Z" fill="#fff37a" stroke="#141e36" stroke-width="2.8" stroke-linejoin="round"/>
      </svg>`;
    case 'speed':
      return `<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="24" cy="24" r="18" fill="#35c8ff" stroke="#141e36" stroke-width="3.5"/>
        <path d="M12 28L23 15V22L36 16L25 33V26L12 28Z" fill="#ffffff" stroke="#141e36" stroke-width="2.5" stroke-linejoin="round"/>
      </svg>`;
    case 'power':
      return `<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="24" cy="24" r="18" fill="#ff4757" stroke="#141e36" stroke-width="3.5"/>
        <path d="M24 9L28 19L38 19L30 25L33 36L24 29L15 36L18 25L10 19L20 19L24 9Z" fill="#ffe159" stroke="#141e36" stroke-width="2.5" stroke-linejoin="round"/>
      </svg>`;
  }
}

export function biomeIcon(biome: IconBiome): string {
  switch (biome) {
    case 'meadow':
      return `<svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="15.5" y="24" width="5" height="8" rx="2" fill="#8b5a2b" stroke="#141e36" stroke-width="2.2"/>
        <path d="M18 4L28 17H23L30 26H6L13 17H8L18 4Z" fill="#5ce65c" stroke="#141e36" stroke-width="2.5" stroke-linejoin="round"/>
      </svg>`;
    case 'desert':
      return `<svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="25" cy="10" r="5" fill="#ffe159" stroke="#141e36" stroke-width="2.2"/>
        <path d="M4 28L13 13L21 28H4Z" fill="#f7b731" stroke="#141e36" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M15 28L23 17L32 28H15Z" fill="#eb8a1a" stroke="#141e36" stroke-width="2.5" stroke-linejoin="round"/>
      </svg>`;
    case 'snow':
      return `<svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M18 4V32M6 11L30 25M30 11L6 25" stroke="#7ce8ff" stroke-width="3.6" stroke-linecap="round"/>
        <circle cx="18" cy="18" r="5" fill="#ffffff" stroke="#141e36" stroke-width="2.4"/>
      </svg>`;
    case 'volcano':
      return `<svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M5 30L13 12H23L31 30H5Z" fill="#4f3b5c" stroke="#141e36" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M14 12C14 8 17 6 18 4C19 6 22 8 22 12L19.5 18L18 14L16.5 18L14 12Z" fill="#ff5722" stroke="#141e36" stroke-width="2" stroke-linejoin="round"/>
      </svg>`;
  }
}
