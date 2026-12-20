// A route on map tiles (Web Mercator, 256 px tiles) without a map library: pick the zoom that fits
// the route in a box, list the tiles to draw and project points to pixels in that box.

export interface LatLon { lat: number; lon: number }
export interface Tile { z: number; x: number; y: number; left: number; top: number }
export interface MapView { zoom: number; tiles: Tile[]; project: (lat: number, lon: number) => [number, number] }

const TILE = 256;

/** World pixel coordinates at zoom z. */
export function worldPx(lat: number, lon: number, z: number): [number, number] {
  const s = TILE * 2 ** z;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  const x = ((lon + 180) / 360) * s;
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s;
  return [x, y];
}

/** The view of `points` in a w x h box with `pad` px margin, at the largest zoom (<= maxZoom) that fits. */
export function fitView(points: LatLon[], w: number, h: number, pad = 24, maxZoom = 17): MapView | null {
  if (!points.length) return null;
  let lat0 = Infinity, lat1 = -Infinity, lon0 = Infinity, lon1 = -Infinity;
  for (const p of points) {
    lat0 = Math.min(lat0, p.lat); lat1 = Math.max(lat1, p.lat);
    lon0 = Math.min(lon0, p.lon); lon1 = Math.max(lon1, p.lon);
  }
  let zoom = maxZoom;
  for (; zoom > 1; zoom--) {
    const [x0, y1] = worldPx(lat0, lon0, zoom);
    const [x1, y0] = worldPx(lat1, lon1, zoom);
    if (x1 - x0 <= w - 2 * pad && y1 - y0 <= h - 2 * pad) break;
  }
  const [ax, by] = worldPx(lat0, lon0, zoom);
  const [bx, ay] = worldPx(lat1, lon1, zoom);
  const cx = (ax + bx) / 2, cy = (ay + by) / 2;
  const left = cx - w / 2, top = cy - h / 2; // world px of the box's top-left corner
  const tiles: Tile[] = [];
  const n = 2 ** zoom;
  for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + h) / TILE); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + w) / TILE); tx++) {
      tiles.push({ z: zoom, x: ((tx % n) + n) % n, y: ty, left: tx * TILE - left, top: ty * TILE - top });
    }
  }
  const project = (lat: number, lon: number): [number, number] => {
    const [x, y] = worldPx(lat, lon, zoom);
    return [x - left, y - top];
  };
  return { zoom, tiles, project };
}
