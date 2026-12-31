import api from './api';

export const MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024; // 50MB

/**
 * Validate file size against the 50MB limit before uploading.
 * @param {File} file
 */
export function validateFileSize(file) {
  if (file && file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 50MB file size limit.`);
  }
}

/**
 * Upload a file directly to Supabase Storage via a backend-generated signed URL.
 * Bypasses Vercel's 4.5MB serverless request body limit so files up to 50MB succeed.
 *
 * @param {Object} params
 * @param {File} params.file
 * @param {string} [params.dealId]
 * @param {string} [params.documentType]
 * @param {string} [params.subfolder]
 * @param {string} [params.folder]
 * @returns {Promise<{ filePath: string, fileName: string, fileSize: number, mimeType: string }>}
 */
export async function uploadFileDirect({ file, dealId, documentType, subfolder, folder }) {
  if (!file) {
    throw new Error('No file selected.');
  }

  validateFileSize(file);

  const { data } = await api.post('/documents/signed-upload-url', {
    dealId,
    fileName: file.name,
    fileSize: file.size,
    documentType,
    subfolder,
    folder,
  });

  const { signedUrl, path } = data;
  if (!signedUrl || !path) {
    throw new Error('Failed to obtain signed upload URL.');
  }

  const uploadRes = await fetch(signedUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
    },
    body: file,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    throw new Error(`Direct storage upload failed (${uploadRes.status}): ${errText || uploadRes.statusText}`);
  }

  return {
    filePath: path,
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type || 'application/octet-stream',
  };
}

/**
 * Direct-upload a file to Supabase and register it in PostgreSQL via /api/documents/upload.
 *
 * @param {Object} params
 * @param {string} params.dealId
 * @param {string} params.documentType
 * @param {string} [params.title]
 * @param {File} params.file
 * @param {string} [params.subfolder]
 */
export async function uploadDealDocument({ dealId, documentType, title, file, subfolder }) {
  try {
    const uploaded = await uploadFileDirect({
      file,
      dealId,
      documentType,
      subfolder,
    });

    return api.post('/documents/upload', {
      dealId,
      documentType: documentType || 'OTHER',
      title: title || file.name,
      ...uploaded,
    });
  } catch (directErr) {
    // Fallback to server-side multipart upload when direct Supabase PUT fails (e.g. CORS/network/Failed to fetch)
    const msg = String(directErr?.message || '');
    const isNetworkFailure =
      directErr?.name === 'TypeError' ||
      /failed to fetch|networkerror|network error|load failed/i.test(msg);

    if (isNetworkFailure && file && file.size <= 4 * 1024 * 1024) {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('dealId', dealId);
      formData.append('documentType', documentType || 'OTHER');
      formData.append('title', title || file.name);
      if (subfolder) formData.append('subfolder', subfolder);

      return api.post('/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    }

    throw directErr;
  }
}
