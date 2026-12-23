/**
 * Whether a canvas has any pixels to draw on. A canvas that is hidden, or has no height, or is narrower than a
 * pixel, has a width or height of 0 once its size is set from the page, and the browser refuses to draw such a
 * canvas onto another (drawImage throws InvalidStateError), so nothing that copies it may run.
 */
export const hasPixels = (canvas: { width: number; height: number }) => canvas.width > 0 && canvas.height > 0;
