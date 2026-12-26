import { AppError } from '../utils/errors';

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const MARK = { app: 'rent-a-car-backup' };

export interface DriveFile {
  id: string;
  name: string;
  createdTime: string;
  size: number;
}

export interface TokenSource {
  getToken(): Promise<string>;
  /** Forgets a token that Google refused, so the next one is fresh. */
  invalidate(token: string): Promise<void>;
}

/** Google Drive over REST. With the `drive.file` scope it can only see files this app created. */
export class DriveClient {
  constructor(private readonly tokens: TokenSource, private readonly http: typeof fetch = fetch) {}

  private async request(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const token = await this.tokens.getToken();
    let response: Response;
    try {
      response = await this.http(url, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
      });
    } catch {
      throw new AppError('noInternet');
    }
    if (response.status === 401 && retry) {
      await this.tokens.invalidate(token);
      return this.request(url, init, false);
    }
    if (response.ok) {
      return response;
    }
    if (response.status === 401) {
      throw new AppError('driveSignInAgain');
    }
    const body = await response.text().catch(() => '');
    if (body.includes('storageQuotaExceeded')) {
      throw new AppError('driveFull');
    }
    if (body.includes('accessNotConfigured') || body.includes('insufficientPermissions')) {
      throw new AppError('driveNoAccess');
    }
    throw new AppError('driveFailed', { status: response.status });
  }

  async list(): Promise<DriveFile[]> {
    const query = `appProperties has { key='app' and value='${MARK.app}' } and trashed = false`;
    const params = [
      `q=${encodeURIComponent(query)}`,
      'orderBy=createdTime%20desc',
      'pageSize=50',
      `fields=${encodeURIComponent('files(id,name,createdTime,size)')}`,
    ].join('&');
    const { files } = await (await this.request(`${API}?${params}`)).json();
    return files.map((f: DriveFile & { size: string }) => ({ ...f, size: Number(f.size) }));
  }

  /** Resumable upload: the simple kind stops at 5 MB, which years of bookings can pass. */
  async upload(name: string, content: string): Promise<DriveFile> {
    const start = await this.request(`${UPLOAD}?uploadType=resumable&fields=id,name,createdTime,size`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ name, mimeType: 'application/json', appProperties: MARK }),
    });
    const session = start.headers.get('location');
    if (!session) {
      throw new AppError('driveFailed', { status: start.status });
    }
    const done = await this.request(session, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: content,
    });
    const file = await done.json();
    return { ...file, size: Number(file.size) };
  }

  async download(id: string): Promise<string> {
    return (await this.request(`${API}/${encodeURIComponent(id)}?alt=media`)).text();
  }

  async remove(id: string): Promise<void> {
    await this.request(`${API}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
}
