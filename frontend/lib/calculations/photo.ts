/**
 * Gets a chosen bill ready to send: what it may be, and a phone photo made small enough for the server
 * (which takes 4 MB) while small writing stays readable. The server checks every file again itself.
 */
export const BILL_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf';
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** More than any phone photo; past this the browser itself may run out of memory. */
const MAX_PHOTO_BYTES = 40 * 1024 * 1024;
const LONG_SIDE = 2600;

/** Why a file can't be used, in plain words, or null. */
export function billProblem(file: { name: string; size: number }): string | null {
  if (!/\.(jpe?g|png|webp|pdf)$/i.test(file.name)) return 'Please upload a JPG, PNG or WebP photo, or a PDF.';
  if (file.size === 0) return 'This file is empty. Please choose another one.';
  const pdf = /\.pdf$/i.test(file.name);
  if (pdf && file.size > MAX_UPLOAD_BYTES) return 'This PDF is too big. Please upload one up to 4 MB.';
  if (file.size > MAX_PHOTO_BYTES) return 'This photo is too big. Please choose a smaller one.';
  return null;
}

/** The file to send. Throws an Error with a message for the user when it can't be used. */
export async function prepareBill(file: File): Promise<File> {
  const problem = billProblem(file);
  if (problem) throw new Error(problem);
  if (/\.pdf$/i.test(file.name)) return file;

  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bitmap) throw new Error('We couldn’t open this photo. Please choose another one.');
  try {
    const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= MAX_UPLOAD_BYTES) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('We couldn’t open this photo. Please choose another one.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.8, 0.65]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_UPLOAD_BYTES) return new File([blob], 'bill.jpg', { type: 'image/jpeg' });
    }
    throw new Error('This photo is too big. Please choose a smaller one.');
  } finally {
    bitmap.close();
  }
}
