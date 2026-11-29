/**
 * Préparation des photos dans le navigateur, avant l'envoi : redressement selon l'orientation
 * de l'appareil, réduction à 1 600 px sur le grand côté, compression WebP (ou JPEG si le
 * navigateur ne sait pas produire de WebP). Une photo de téléphone de 5 Mo devient ainsi un
 * fichier de quelques centaines de Ko, sous la limite de 3 Mo de l'API.
 */

export const PHOTO_MAX_SIDE = 1600;
export const PHOTO_MAX_BYTES = 3 * 1024 * 1024;
export const PHOTO_MAX_COUNT = 12;

/** Dimensions qui tiennent dans un carré de `max` px, proportions gardées, sans agrandir. */
export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export class PhotoError extends Error {}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function preparePhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoError(
      `« ${file.name} » n'a pas pu être lue. Utilisez une photo JPEG, PNG ou WebP.`,
    );
  }
  let side = PHOTO_MAX_SIDE;
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const { width, height } = fitWithin(bitmap.width, bitmap.height, side);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) break;
      context.drawImage(bitmap, 0, 0, width, height);
      let blob = await toBlob(canvas, "image/webp", 0.85);
      // Certains navigateurs renvoient du PNG quand ils ne savent pas encoder le WebP.
      if (!blob || blob.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg", 0.85);
      if (blob && blob.size <= PHOTO_MAX_BYTES) return blob;
      side = Math.round(side * 0.75);
    }
  } finally {
    bitmap.close();
  }
  throw new PhotoError(`« ${file.name} » est trop lourde, même réduite.`);
}
