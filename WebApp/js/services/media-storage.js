/**
 * Nexa — Client-Side Image Compression & MySQL 8.0 + Disk Media Storage
 */

import {
  MYSQL_REDIS_API_BASE,
  mediaCache,
  inflightMedia,
  setMediaCache,
  markSqlBackendSuccess
} from './backend-config.js';

export const MediaStorageMethods = {
  /**
   * Client-side hardware-accelerated Canvas image compression
   */
  async compressImage(file, maxDimension = 960, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDimension || height > maxDimension) {
            const ratio = Math.min(maxDimension / width, maxDimension / height);
            width = Math.max(1, Math.round(width * ratio));
            height = Math.max(1, Math.round(height * ratio));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const base64 = dataUrl.split(',')[1];
          resolve({ base64, dataUrl, width, height });
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  },

  /**
   * Uploads image/video/audio/file directly to MySQL 8.0 + Disk Media Storage (up to 250MB)
   */
  async uploadMedia(file, folder = 'posts', customId = null) {
    const mimeType = file.type || (folder === 'audio' ? 'audio/mpeg' : 'image/jpeg');
    const isImage = mimeType.startsWith('image/');
    let base64Data = '';
    let dataUrl = '';

    if (isImage) {
      const maxDim = folder === 'avatars' ? 320 : 1280;
      const compressed = await this.compressImage(file, maxDim, 0.84);
      base64Data = compressed.base64;
      dataUrl = compressed.dataUrl;
    } else {
      const maxSizeMb = 250;
      if (file.size > maxSizeMb * 1024 * 1024) {
        throw new Error(`Tệp vượt quá dung lượng tối đa cho phép (${maxSizeMb}MB)!`);
      }
      dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      base64Data = dataUrl.split(',')[1] || '';
    }

    const rawId = customId || `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const safeDocId = `${folder}_${rawId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

    const res = await this.fetchWithTimeout(`${MYSQL_REDIS_API_BASE}/media/upload`, {
      method: 'POST',
      headers: (typeof this.authHeaders === 'function')
        ? this.authHeaders({ 'Content-Type': 'application/json' })
        : { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        docId: safeDocId,
        folder,
        fileName: file.name || 'upload.bin',
        mimeType,
        data: base64Data
      })
    }, 60000);

    if (!res.ok) {
      throw new Error(`Tải tệp lên MySQL Media Storage thất bại (HTTP ${res.status})`);
    }

    markSqlBackendSuccess();
    const uploaded = await res.json();
    const mediaUrl = uploaded.url || `${MYSQL_REDIS_API_BASE}/media/file/${safeDocId}`;
    setMediaCache(mediaUrl, isImage ? dataUrl : mediaUrl);
    return mediaUrl;
  },

  /**
   * Resolves any media URL (MySQL media file, Data URI, or local/HTTPS media) to a renderable src.
   * Coalesces concurrent requests for the same URL and bounds memory via LRU cache.
   */
  async resolveMediaUrl(url) {
    if (!url) return null;
    if (typeof url === 'object') {
      if (url.dataUrl) return this.sanitizeMediaUrl(url.dataUrl);
      if (url.base64) return `data:image/jpeg;base64,${url.base64}`;
    }
    if (typeof url !== 'string') return null;
    if (url.startsWith('data:image') || url.startsWith('data:audio') || url.startsWith('data:video')) return url;
    if (mediaCache.has(url)) return mediaCache.get(url);
    if (inflightMedia.has(url)) return inflightMedia.get(url);

    const resolvePromise = (async () => {
      try {
        const safeUrl = this.sanitizeMediaUrl(url);
        if (safeUrl) setMediaCache(url, safeUrl);
        return safeUrl;
      } catch {
        return this.sanitizeMediaUrl(url);
      } finally {
        inflightMedia.delete(url);
      }
    })();

    inflightMedia.set(url, resolvePromise);
    return resolvePromise;
  }
};
