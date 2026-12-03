import type { Detection } from '../../shared/ipc';
import { analysisImage } from './dom';
import { fmtPercent, onLangChange, t } from './i18n';
import { state } from './state';
import { escapeHtml } from './util';

// ============ Geo tags (estimated coordinates) — DEMO overlay ============
// Pure front-end, additive. Uses ASSUMED telemetry (no real drone GPS yet).
// When SRT / live telemetry is wired in, replace GEO_TELEMETRY with parsed values.
interface Telemetry {
    droneLat: number;
    droneLon: number;
    aglMeters: number;
    groundAltMeters: number;
    headingDeg: number;
    gimbalPitchDeg: number;
    vFovDeg: number;
}

const GEO_TELEMETRY: Telemetry = {
    droneLat: 37.2563895, // Dock station (take-off point) latitude
    droneLon: 128.3103335, // Dock station (take-off point) longitude
    aglMeters: 25, // altitude above ground (measured: 25 m)
    groundAltMeters: 25, // ground elevation (assumed) — shown as target altitude; replace with site value
    headingDeg: 15, // nose heading (north = 0, clockwise)
    gimbalPitchDeg: -30, // gimbal pitch (measured: -30°, forward-down)
    vFovDeg: 55, // camera vertical field of view (degrees)
};

const geoTableBody = document.getElementById('geoTableBody');
const geoToggle = document.getElementById('geoToggle') as HTMLInputElement | null;

/** Monoplotting: back-project a ground-contact pixel to a lat/lon on flat ground. */
function pixelToLatLon(px: number, py: number, imgW: number, imgH: number, tel: Telemetry) {
    const d2r = Math.PI / 180;
    const vFov = tel.vFovDeg * d2r;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * (imgW / imgH));
    const u = (px - imgW / 2) / (imgW / 2); // right +
    const v = (py - imgH / 2) / (imgH / 2); // down +
    const dx = u * Math.tan(hFov / 2);
    const dy = v * Math.tan(vFov / 2);
    const th = tel.headingDeg * d2r;
    const ph = tel.gimbalPitchDeg * d2r;
    const cph = Math.cos(ph);
    const sph = Math.sin(ph);
    const cth = Math.cos(th);
    const sth = Math.sin(th);
    // Camera basis in ENU (x=East, y=North, z=Up).
    const f = [sth * cph, cth * cph, sph]; // forward (optical axis)
    const r = [cth, -sth, 0]; // right
    const dd = [
        // down = forward × right
        f[1] * r[2] - f[2] * r[1],
        f[2] * r[0] - f[0] * r[2],
        f[0] * r[1] - f[1] * r[0],
    ];
    const ray = [
        f[0] + dx * r[0] + dy * dd[0],
        f[1] + dx * r[1] + dy * dd[1],
        f[2] + dx * r[2] + dy * dd[2],
    ];
    if (ray[2] >= -1e-4) return null; // at/above horizon → no ground hit
    const dist = tel.aglMeters / -ray[2];
    const east = ray[0] * dist;
    const north = ray[1] * dist;
    const lat = tel.droneLat + north / 111320;
    const lon = tel.droneLon + east / (111320 * Math.cos(tel.droneLat * d2r));
    return { lat, lon, alt: tel.groundAltMeters };
}

let lastGeoDetections: Detection[] | null | undefined = null;

export function renderGeoTags(detections: Detection[] | null | undefined): void {
    if (!geoTableBody) return;
    lastGeoDetections = detections;
    const on = !geoToggle || geoToggle.checked;
    const card = document.getElementById('geoResultCard');
    if (card) card.style.display = on ? '' : 'none';
    if (!on) return;
    const dets = Array.isArray(detections) ? detections : [];
    if (!dets.length) {
        geoTableBody.innerHTML = `<tr><td colspan="6"><div class="geo-empty">${escapeHtml(t('geo.empty'))}</div></td></tr>`;
        return;
    }
    const imgW = analysisImage.naturalWidth || 1920;
    const imgH = analysisImage.naturalHeight || 1080;
    geoTableBody.innerHTML = dets
        .map((d, i) => {
            const px = (Number(d.x1) + Number(d.x2)) / 2;
            const py = Number(d.y2); // bottom-center = ground contact
            const geo = pixelToLatLon(px, py, imgW, imgH, GEO_TELEMETRY);
            const isPerson = d.label === 'person';
            const kls = isPerson ? 'person' : 'vehicle';
            const kor = escapeHtml(t(isPerson ? 'label.person' : 'label.vehicle'));
            const score = d.score != null ? fmtPercent(Number(d.score) * 100) : '—';
            const coords = geo
                ? `<td class="geo-coord">${geo.lat.toFixed(6)}</td><td class="geo-coord">${geo.lon.toFixed(6)}</td><td class="geo-coord">${geo.alt.toFixed(0)}</td>`
                : `<td class="geo-coord" colspan="3">${escapeHtml(t('geo.horizon'))}</td>`;
            return `<tr><td>${i + 1}</td><td><span class="geo-cls"><span class="geo-dot ${kls}"></span>${kor}</span></td><td>${score}</td>${coords}</tr>`;
        })
        .join('');
}

const rerenderFromLatest = () => renderGeoTags(state.latestState && state.latestState.latest_detections);

/**
 * Manual telemetry inputs → feed GEO_TELEMETRY so you can test with the
 * drone's REAL position (read lat/lon/alt/gimbal off DJI Pilot and type it in).
 */
function bindTelemetryInputs(): void {
    const map: Record<string, keyof Telemetry> = {
        teleLat: 'droneLat',
        teleLon: 'droneLon',
        teleAgl: 'aglMeters',
        teleHeading: 'headingDeg',
        telePitch: 'gimbalPitchDeg',
        teleVfov: 'vFovDeg',
    };
    Object.entries(map).forEach(([id, key]) => {
        const el = document.getElementById(id) as HTMLInputElement | null;
        if (!el) return;
        el.value = String(GEO_TELEMETRY[key]);
        el.addEventListener('input', () => {
            const v = parseFloat(el.value);
            if (!Number.isNaN(v)) {
                GEO_TELEMETRY[key] = v;
                rerenderFromLatest();
            }
        });
    });
}

export function initGeo(): void {
    onLangChange(() => {
        if (lastGeoDetections !== null) renderGeoTags(lastGeoDetections);
    });
    // Re-render when the toggle flips.
    if (geoToggle) geoToggle.addEventListener('change', rerenderFromLatest);
    bindTelemetryInputs();
}
