/**
 * Painted room textures, if supplied (see ART_SPEC.md), keyed by file name:
 *   floor-{data,ai,product}  seamless top-down tiles (square, 512 x 512)
 *   wall-{garage,loft,hq}    seamless wall strips (7:3, 700 x 300)
 * Shared by the office floor and the start screen. Missing files are simply absent from the map.
 */
export const ROOM_TEX: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/rooms/*.{webp,png}', { eager: true, import: 'default', query: '?url' }) as Record<string, string>).map(
    ([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url],
  ),
);
