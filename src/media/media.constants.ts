export const MAX_FILES = 20;

// Images
export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_TYPES = /^image\/(jpeg|png|webp|avif|gif)$/;

// Videos (page video slots only)
export const MAX_VIDEO_SIZE = 100 * 1024 * 1024; // 100 MB
export const ALLOWED_VIDEO_TYPES = /^video\/(mp4|webm)$/;

// Receipts of costs: an image or a PDF
export const RECEIPT_CATEGORY = 'cost-receipt';
export const MAX_RECEIPT_SIZE = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_RECEIPT_TYPES =
  /^(image\/(jpeg|png|webp|avif|gif)|application\/pdf)$/;
