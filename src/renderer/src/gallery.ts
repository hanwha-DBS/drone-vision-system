import { byId } from './util';

// ============ Image preview modal: gallery + zoom/pan ============
interface GalleryItem {
    src: string;
    caption: string;
}

const imageModal = byId('imageModal');
const closeModalBtn = byId<HTMLButtonElement>('closeModalBtn');
const modalImage = byId<HTMLImageElement>('modalImage');
const modalCaption = byId('modalCaption');
const modalStage = byId('modalStage');
const modalCounter = byId('modalCounter');
const prevImgBtn = byId<HTMLButtonElement>('prevImgBtn');
const nextImgBtn = byId<HTMLButtonElement>('nextImgBtn');
const zoomInBtn = byId<HTMLButtonElement>('zoomInBtn');
const zoomOutBtn = byId<HTMLButtonElement>('zoomOutBtn');
const zoomResetBtn = byId<HTMLButtonElement>('zoomResetBtn');

let galleryItems: GalleryItem[] = [];
let galleryIndex = 0;
let zoomScale = 1;
let zoomTx = 0;
let zoomTy = 0;

function applyZoomTransform(): void {
    modalImage.style.transform = `translate(${zoomTx}px, ${zoomTy}px) scale(${zoomScale})`;
    modalStage.classList.toggle('zoomed', zoomScale > 1.001);
    zoomResetBtn.textContent = `${Math.round(zoomScale * 100)}%`;
}

function resetZoom(): void {
    zoomScale = 1;
    zoomTx = 0;
    zoomTy = 0;
    applyZoomTransform();
}

function setZoom(nextScale: number, originX?: number, originY?: number): void {
    const clamped = Math.max(1, Math.min(6, nextScale));
    if (clamped === zoomScale) return;
    if (originX != null && originY != null) {
        // Keep the point under the cursor stable while zooming.
        const rect = modalStage.getBoundingClientRect();
        const mx = originX - rect.left - rect.width / 2;
        const my = originY - rect.top - rect.height / 2;
        const ratio = clamped / zoomScale;
        zoomTx = mx - (mx - zoomTx) * ratio;
        zoomTy = my - (my - zoomTy) * ratio;
    }
    zoomScale = clamped;
    if (zoomScale === 1) {
        zoomTx = 0;
        zoomTy = 0;
    }
    applyZoomTransform();
}

function renderGalleryItem(): void {
    const item = galleryItems[galleryIndex];
    if (!item) return;
    modalImage.src = item.src;
    modalCaption.textContent = item.caption || '';
    const multi = galleryItems.length > 1;
    modalCounter.textContent = multi ? `${galleryIndex + 1} / ${galleryItems.length}` : '';
    prevImgBtn.classList.toggle('hidden', !multi);
    nextImgBtn.classList.toggle('hidden', !multi);
    resetZoom();
}

function stepGallery(delta: number): void {
    if (galleryItems.length < 2) return;
    galleryIndex = (galleryIndex + delta + galleryItems.length) % galleryItems.length;
    renderGalleryItem();
}

/** Open the modal on `items`, starting at `startIndex`. */
export function openGallery(items: GalleryItem[], startIndex = 0): void {
    if (!items || !items.length) return;
    galleryItems = items;
    galleryIndex = Math.max(0, Math.min(startIndex, items.length - 1));
    renderGalleryItem();
    imageModal.classList.add('open');
}

/** Single-image entry point (snapshot previews) — a 1-item gallery. */
export function openPreviewModal(src: string, caption: string): void {
    if (!src) return;
    openGallery([{ src, caption: caption || '' }], 0);
}

function closePreviewModal(): void {
    imageModal.classList.remove('open');
    modalImage.removeAttribute('src');
    modalCaption.textContent = '';
    galleryItems = [];
    resetZoom();
}

/** Keyboard shortcuts while the modal is open. Returns true if the modal consumed the key. */
export function handleGalleryKey(event: KeyboardEvent): boolean {
    if (!imageModal.classList.contains('open')) return false;
    if (event.key === 'Escape') closePreviewModal();
    else if (event.key === 'ArrowLeft') stepGallery(-1);
    else if (event.key === 'ArrowRight') stepGallery(1);
    else if (event.key === '+' || event.key === '=') setZoom(zoomScale + 0.3);
    else if (event.key === '-' || event.key === '_') setZoom(zoomScale - 0.3);
    return true;
}

export function initGallery(): void {
    closeModalBtn.addEventListener('click', closePreviewModal);
    imageModal.addEventListener('click', (event) => {
        if (event.target === imageModal) closePreviewModal();
    });

    // Prev / next navigation
    prevImgBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        stepGallery(-1);
    });
    nextImgBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        stepGallery(1);
    });

    // Zoom buttons
    zoomInBtn.addEventListener('click', () => setZoom(zoomScale + 0.3));
    zoomOutBtn.addEventListener('click', () => setZoom(zoomScale - 0.3));
    zoomResetBtn.addEventListener('click', resetZoom);

    // Wheel zoom toward the cursor.
    modalStage.addEventListener(
        'wheel',
        (event) => {
            event.preventDefault();
            const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
            setZoom(zoomScale * factor, event.clientX, event.clientY);
        },
        { passive: false }
    );

    // Double-click toggles between fit and 2x.
    modalImage.addEventListener('dblclick', (event) => {
        if (zoomScale > 1.001) resetZoom();
        else setZoom(2, event.clientX, event.clientY);
    });

    // Drag to pan while zoomed in.
    let panning = false;
    let panStartX = 0;
    let panStartY = 0;
    let panOrigX = 0;
    let panOrigY = 0;
    modalImage.addEventListener('pointerdown', (event) => {
        if (zoomScale <= 1.001) return;
        panning = true;
        panStartX = event.clientX;
        panStartY = event.clientY;
        panOrigX = zoomTx;
        panOrigY = zoomTy;
        modalStage.classList.add('panning');
        modalImage.setPointerCapture(event.pointerId);
    });
    modalImage.addEventListener('pointermove', (event) => {
        if (!panning) return;
        zoomTx = panOrigX + (event.clientX - panStartX);
        zoomTy = panOrigY + (event.clientY - panStartY);
        applyZoomTransform();
    });
    const endPan = (event: PointerEvent) => {
        if (!panning) return;
        panning = false;
        modalStage.classList.remove('panning');
        try {
            modalImage.releasePointerCapture(event.pointerId);
        } catch {
            /* ignore */
        }
    };
    modalImage.addEventListener('pointerup', endPan);
    modalImage.addEventListener('pointercancel', endPan);
}
