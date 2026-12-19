// Optional: save a finished recording to the visitor's own Google Drive and get a link to share.
// Off unless the site is built with VITE_GOOGLE_CLIENT_ID. The file goes from the browser
// straight to Google. Studio has no server in the middle and keeps no copy.

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
// drive.file is the narrow scope: this app can only touch files it created itself.
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GSI = 'https://accounts.google.com/gsi/client';

export const driveReady = () => !!CLIENT_ID;

let loading = null;
function loadGoogle() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GSI; s.async = true; s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Google sign-in could not be loaded.'));
    document.head.appendChild(s);
  });
  return loading;
}

// Opens Google's own consent window. Studio never sees the password.
async function getToken() {
  await loadGoogle();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: response => {
        if (response?.access_token) resolve(response.access_token);
        else reject(new Error('Google did not grant access.'));
      },
      error_callback: () => reject(new Error('The Google window was closed before access was granted.'))
    });
    client.requestAccessToken();
  });
}

/**
 * Uploads the recording and returns { link, id }.
 * share: true asks Drive to let anyone with the link view it.
 */
export async function saveToDrive(blob, name, { share = true, onProgress } = {}) {
  if (!driveReady()) throw new Error('Saving to Drive is not set up on this site.');
  const token = await getToken();

  const begin = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: blob.type || 'video/mp4' })
  });
  if (!begin.ok) throw new Error('Google Drive refused the upload.');
  const location = begin.headers.get('Location');
  if (!location) throw new Error('Google Drive did not return an upload address.');

  const file = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', location, true);
    xhr.setRequestHeader('Content-Type', blob.type || 'video/mp4');
    xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try { resolve(JSON.parse(xhr.responseText)); } catch { reject(new Error('Google Drive sent back an answer Studio could not read.')); }
      } else reject(new Error(`Google Drive stopped the upload (${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error('The upload to Google Drive failed.'));
    xhr.send(blob);
  });

  if (share) {
    await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}/permissions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'reader', type: 'anyone' })
    }).catch(() => { /* the file is saved either way; only the link sharing failed */ });
  }

  return { id: file.id, link: `https://drive.google.com/file/d/${file.id}/view` };
}
