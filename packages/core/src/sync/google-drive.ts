export interface AuthProvider {
  getAccessToken(): Promise<string | null>;
  login(): Promise<string>;
  logout(): Promise<void>;
}

export interface DriveFile {
  id: string;
  name: string;
  modifiedTime: string;
}

export class GoogleDriveSync {
  private authProvider: AuthProvider;
  private driveApiUrl = 'https://www.googleapis.com/drive/v3';
  private uploadApiUrl = 'https://www.googleapis.com/upload/drive/v3';

  constructor(authProvider: AuthProvider) {
    this.authProvider = authProvider;
  }

  async authenticate(): Promise<string> {
    return await this.authProvider.login();
  }

  private async getHeaders(): Promise<Headers> {
    const token = await this.authProvider.getAccessToken();
    if (!token) throw new Error('Usuário não autenticado');
    const headers = new Headers();
    headers.set('Authorization', `Bearer ${token}`);
    return headers;
  }

  async listFiles(): Promise<DriveFile[]> {
    const headers = await this.getHeaders();
    const q = encodeURIComponent("trashed = false");
    let allFiles: DriveFile[] = [];
    let pageToken = '';

    do {
      const pageTokenParam = pageToken ? `&pageToken=${pageToken}` : '';
      const response = await fetch(`${this.driveApiUrl}/files?q=${q}&fields=nextPageToken,files(id,name,modifiedTime)${pageTokenParam}`, { headers });
      
      if (!response.ok) throw new Error('Falha ao listar arquivos');
      
      const data = await response.json();
      allFiles = allFiles.concat(data.files || []);
      pageToken = data.nextPageToken;
    } while (pageToken);

    return allFiles;
  }

  async uploadFile(name: string, content: string | Uint8Array, fileId?: string): Promise<DriveFile> {
    const headers = await this.getHeaders();
    
    const method = fileId ? 'PATCH' : 'POST';
    const url = fileId 
      ? `${this.uploadApiUrl}/files/${fileId}?uploadType=multipart`
      : `${this.uploadApiUrl}/files?uploadType=multipart`;

    let mimeType = 'text/plain';
    if (name.endsWith('.md')) mimeType = 'text/markdown';
    else if (name.endsWith('.canvas')) mimeType = 'application/json';
    else if (name.endsWith('.png')) mimeType = 'image/png';
    else if (name.endsWith('.jpg') || name.endsWith('.jpeg')) mimeType = 'image/jpeg';

    const boundary = 'guganotes_boundary_' + Date.now().toString(16);
    headers.set('Content-Type', `multipart/related; boundary=${boundary}`);

    const metadata = JSON.stringify({ name, mimeType });
    const preStr = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;
    const postStr = `\r\n--${boundary}--`;

    const encoder = new TextEncoder();
    const preBytes = encoder.encode(preStr);
    const postBytes = encoder.encode(postStr);

    let contentBytes: Uint8Array;
    if (typeof content === 'string') {
      contentBytes = encoder.encode(content);
    } else {
      contentBytes = content;
    }

    const totalLength = preBytes.length + contentBytes.length + postBytes.length;
    const bodyBytes = new Uint8Array(totalLength);
    bodyBytes.set(preBytes, 0);
    bodyBytes.set(contentBytes, preBytes.length);
    bodyBytes.set(postBytes, preBytes.length + contentBytes.length);

    const response = await fetch(url, {
      method,
      headers,
      body: bodyBytes
    });

    if (!response.ok) throw new Error('Falha ao fazer upload do arquivo');
    
    return await response.json();
  }

  async downloadFile(fileId: string, isBinary: boolean = false): Promise<string | Uint8Array> {
    const headers = await this.getHeaders();
    const response = await fetch(`${this.driveApiUrl}/files/${fileId}?alt=media`, { headers });
    
    if (!response.ok) throw new Error('Falha ao baixar arquivo');
    
    if (isBinary) {
      return new Uint8Array(await response.arrayBuffer());
    }
    return await response.text();
  }
}
