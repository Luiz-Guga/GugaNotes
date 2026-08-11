import { GoogleDriveSync, DriveFile } from './google-drive';
import { ILocalFS } from '../storage/local-fs';

// Metadados de sincronização por arquivo
interface SyncFileMeta {
  lastSyncHash: string;       // Hash do conteúdo na última sync
  lastSyncTimestamp: number;   // Timestamp local da última sync
  driveModifiedTime?: string;  // modifiedTime do Drive na última sync
}

interface SyncMetadata {
  files: Record<string, SyncFileMeta>;
}

// FNV-1a hash — much lower collision rate than djb2 while still fast
function hashContent(content: string | Uint8Array): string {
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0x811c9dc5 >>> 0;

  if (typeof content === 'string') {
    for (let i = 0; i < content.length; i++) {
      const c = content.charCodeAt(i);
      h1 = Math.imul(h1 ^ (c & 0xff), 0x01000193);
      h2 = Math.imul(h2 ^ ((c >> 8) & 0xff), 0x01000193);
    }
  } else {
    for (let i = 0; i < content.byteLength; i++) {
      h1 = Math.imul(h1 ^ content[i], 0x01000193);
      if (i + 1 < content.byteLength) {
        h2 = Math.imul(h2 ^ content[++i], 0x01000193);
      }
    }
  }

  return ((h1 >>> 0) * 4294967296 + (h2 >>> 0)).toString(36);
}

function isBinary(name: string): boolean {
  return /\.(png|jpg|jpeg|gif|webp)$/i.test(name);
}

const SYNC_META_FILE = '/_guganotes_sync_meta.json';

// Throttle: delay between API requests to avoid 429
const API_DELAY_MS = 100;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// Retry wrapper with exponential backoff for network failures
async function withRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      const isNetworkError = !err?.message?.includes('autenticado') && 
                             (err?.message?.includes('fetch') || err?.message?.includes('network') || err?.name === 'TypeError');
      const isRateLimit = err?.message?.includes('429') || err?.message?.includes('Rate Limit');
      
      if (attempt === maxRetries || (!isNetworkError && !isRateLimit)) {
        throw err;
      }
      
      const backoff = isRateLimit ? 5000 * (attempt + 1) : 1000 * Math.pow(2, attempt);
      console.warn(`⏳ Tentativa ${attempt + 1} falhou, retry em ${backoff}ms...`, err.message);
      await sleep(backoff);
    }
  }
  throw new Error('Unreachable');
}

export class SyncEngine {
  private drive: GoogleDriveSync;
  private localFs: ILocalFS;

  constructor(drive: GoogleDriveSync, localFs: ILocalFS) {
    this.drive = drive;
    this.localFs = localFs;
  }

  private async loadSyncMeta(): Promise<SyncMetadata> {
    try {
      const raw = await this.localFs.readFile(SYNC_META_FILE);
      return JSON.parse(raw);
    } catch {
      return { files: {} };
    }
  }

  private async saveSyncMeta(meta: SyncMetadata): Promise<void> {
    const tmpFile = `${SYNC_META_FILE}.tmp`;
    await this.localFs.writeFile(tmpFile, JSON.stringify(meta, null, 2));
    
    if (this.localFs.renameFile) {
      await this.localFs.renameFile(tmpFile, SYNC_META_FILE);
    } else {
      const content = await this.localFs.readFile(tmpFile);
      await this.localFs.writeFile(SYNC_META_FILE, content);
      await this.localFs.deleteFile(tmpFile);
    }
  }

  async runSync(): Promise<{ uploaded: number; downloaded: number; conflicts: number }> {
    console.log('Iniciando sincronização inteligente...');
    const meta = await this.loadSyncMeta();
    const stats = { uploaded: 0, downloaded: 0, conflicts: 0 };

    // 1. Listar arquivos no Drive (com retry)
    const driveFiles = await withRetry(() => this.drive.listFiles());
    const driveMap = new Map<string, DriveFile>();
    
    // Handle duplicate filenames in Drive: keep the most recently modified
    for (const f of driveFiles) {
      const existing = driveMap.get(f.name);
      if (existing) {
        console.warn(`⚠️ Duplicata no Drive: "${f.name}". Mantendo versão mais recente.`);
        if (new Date(f.modifiedTime) > new Date(existing.modifiedTime)) {
          driveMap.set(f.name, f);
        }
      } else {
        driveMap.set(f.name, f);
      }
    }

    // 2. Listar arquivos locais
    const localFiles = await this.localFs.listFiles('/');

    // 3. Processar arquivos locais
    for (const localFilePath of localFiles) {
      const fileName = localFilePath.startsWith('/') ? localFilePath.slice(1) : localFilePath;
      if (!fileName.endsWith('.md') && !fileName.endsWith('.canvas') && !isBinary(fileName)) continue;

      let localContent: string | Uint8Array;
      if (isBinary(fileName) && this.localFs.readBinaryFile) {
        localContent = await this.localFs.readBinaryFile(localFilePath);
      } else {
        localContent = await this.localFs.readFile(localFilePath);
      }
      
      const localHash = hashContent(localContent);
      const fileMeta = meta.files[fileName];

      const driveFile = driveMap.get(fileName);

      if (driveFile) {
        // Arquivo existe em ambos os lados
        const localChanged = !fileMeta || fileMeta.lastSyncHash !== localHash;
        const driveChanged = !fileMeta || fileMeta.driveModifiedTime !== driveFile.modifiedTime;

        if (localChanged && driveChanged) {
          // CONFLITO: ambos mudaram desde a última sync
          console.log(`⚠️ Conflito detectado em ${fileName}! Salvando ambas as versões.`);
          const binary = isBinary(fileName);
          const driveContent = await withRetry(() => this.drive.downloadFile(driveFile.id, binary));
          const driveHash = hashContent(driveContent);

          if (localHash === driveHash) {
            // Conteúdo idêntico, sem conflito real
            console.log(`  → Conteúdo idêntico, ignorando.`);
          } else {
            // Conflito real: salvar versão do Drive como _conflito
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            const parts = fileName.split('.');
            const ext = parts.pop();
            const base = parts.join('.');
            const conflictName = `/${base}_conflito_${timestamp}.${ext}`;
            
            if (binary && this.localFs.writeBinaryFile) {
              await this.localFs.writeBinaryFile(conflictName, driveContent as Uint8Array);
            } else {
              await this.localFs.writeFile(conflictName, driveContent as string);
            }
            // Upload da versão local (local vence, conflito fica como backup)
            const uploadResult = await withRetry(() => this.drive.uploadFile(fileName, localContent, driveFile.id));
            stats.conflicts++;
            
            // Use the NEW modifiedTime from the upload result
            meta.files[fileName] = {
              lastSyncHash: localHash,
              lastSyncTimestamp: Date.now(),
              driveModifiedTime: uploadResult.modifiedTime,
            };
          }
          await sleep(API_DELAY_MS);
        } else if (localChanged) {
          // Só local mudou → Upload
          console.log(`⬆️ Enviando ${fileName} (modificado localmente)...`);
          const uploadResult = await withRetry(() => this.drive.uploadFile(fileName, localContent, driveFile.id));
          meta.files[fileName] = {
            lastSyncHash: localHash,
            lastSyncTimestamp: Date.now(),
            driveModifiedTime: uploadResult.modifiedTime,
          };
          stats.uploaded++;
          await sleep(API_DELAY_MS);
        } else if (driveChanged) {
          // Só Drive mudou → Download
          console.log(`⬇️ Baixando ${fileName} (modificado no Drive)...`);
          const binary = isBinary(fileName);
          const driveContent = await withRetry(() => this.drive.downloadFile(driveFile.id, binary));
          if (binary && this.localFs.writeBinaryFile) {
            await this.localFs.writeBinaryFile(localFilePath, driveContent as Uint8Array);
          } else {
            await this.localFs.writeFile(localFilePath, driveContent as string);
          }
          meta.files[fileName] = {
            lastSyncHash: hashContent(driveContent),
            lastSyncTimestamp: Date.now(),
            driveModifiedTime: driveFile.modifiedTime,
          };
          stats.downloaded++;
          await sleep(API_DELAY_MS);
        } else {
          // Já está sincronizado, apenas garantir metadados corretos
          if (!fileMeta) {
            meta.files[fileName] = {
              lastSyncHash: localHash,
              lastSyncTimestamp: Date.now(),
              driveModifiedTime: driveFile.modifiedTime,
            };
          }
        }

        driveMap.delete(fileName);
      } else {
        // Arquivo só existe localmente → Upload
        console.log(`⬆️ Enviando novo arquivo ${fileName}...`);
        const result = await withRetry(() => this.drive.uploadFile(fileName, localContent));
        meta.files[fileName] = {
          lastSyncHash: localHash,
          lastSyncTimestamp: Date.now(),
          driveModifiedTime: result.modifiedTime,
        };
        stats.uploaded++;
        await sleep(API_DELAY_MS);
      }

      // Save metadata progressively (every file) to avoid data loss on crash
      await this.saveSyncMeta(meta);
    }

    // 4. Arquivos que estão no Drive mas não localmente → Download
    for (const [fileName, driveFile] of driveMap.entries()) {
      console.log(`⬇️ Baixando ${fileName} do Drive...`);
      const binary = isBinary(fileName);
      const content = await withRetry(() => this.drive.downloadFile(driveFile.id, binary));
      
      const localPath = fileName.startsWith('/') ? fileName : `/${fileName}`;
      if (binary && this.localFs.writeBinaryFile) {
        await this.localFs.writeBinaryFile(localPath, content as Uint8Array);
      } else if (!binary) {
        await this.localFs.writeFile(localPath, content as string);
      } else {
        console.warn(`Arquivo ignorado (sem suporte binário no LocalFS): ${fileName}`);
        continue;
      }
      
      meta.files[fileName] = {
        lastSyncHash: hashContent(content),
        lastSyncTimestamp: Date.now(),
        driveModifiedTime: driveFile.modifiedTime,
      };
      stats.downloaded++;
      await sleep(API_DELAY_MS);
      
      // Save metadata progressively
      await this.saveSyncMeta(meta);
    }

    // 5. Persistir metadados finais
    await this.saveSyncMeta(meta);

    console.log(`Sincronização concluída! ⬆️${stats.uploaded} ⬇️${stats.downloaded} ⚠️${stats.conflicts}`);
    return stats;
  }
}
