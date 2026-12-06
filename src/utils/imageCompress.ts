export async function readAttachmentWithCompression(
  file: File,
  maxSizeMB = 3
): Promise<{ name: string; data: string }> {
  if (file.size > maxSizeMB * 1024 * 1024) {
    throw new Error(`File size exceeds ${maxSizeMB}MB limit. Please select a smaller file.`);
  }

  const readRawDataUrl = (): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read attachment file.'));
      reader.readAsDataURL(file);
    });

  const rawDataUrl = await readRawDataUrl();

  // Compress raster photos client-side so mobile 4G uploads stay tiny (~100-250 KB)
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || typeof document === 'undefined') {
    return { name: file.name, data: rawDataUrl };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = rawDataUrl;
    });

    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(1, Math.round((img.width || 1) * scale));
    const targetH = Math.max(1, Math.round((img.height || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { name: file.name, data: rawDataUrl };
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const compressed = canvas.toDataURL('image/jpeg', 0.78);
    if (compressed && compressed.startsWith('data:image/') && compressed.length < rawDataUrl.length) {
      return { name: file.name, data: compressed };
    }
    return { name: file.name, data: rawDataUrl };
  } catch {
    return { name: file.name, data: rawDataUrl };
  }
}
