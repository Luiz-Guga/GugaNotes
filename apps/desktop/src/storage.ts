import { ILocalFS } from '@guganotes/core';
import { readTextFile, writeTextFile, readDir, remove, BaseDirectory, mkdir, exists, readFile as readBinFile, writeFile as writeBinFile, rename } from '@tauri-apps/plugin-fs';

const FOLDER_NAME = 'GugaNotes_Vault';

export class DesktopFS implements ILocalFS {
  private async ensureVaultExists() {
    const vaultExists = await exists(FOLDER_NAME, { baseDir: BaseDirectory.Document });
    if (!vaultExists) {
      await mkdir(FOLDER_NAME, { baseDir: BaseDirectory.Document });
    }
  }

  async readFile(path: string): Promise<string> {
    await this.ensureVaultExists();
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    return await readTextFile(`${FOLDER_NAME}/${cleanPath}`, { baseDir: BaseDirectory.Document });
  }

  async writeFile(path: string, content: string): Promise<void> {
    await this.ensureVaultExists();
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    const fullPath = `${FOLDER_NAME}/${cleanPath}`;
    
    // Criar diretórios pai se não existirem
    const parts = fullPath.split('/');
    if (parts.length > 1) {
      const parentDir = parts.slice(0, -1).join('/');
      const parentExists = await exists(parentDir, { baseDir: BaseDirectory.Document });
      if (!parentExists) {
        await mkdir(parentDir, { baseDir: BaseDirectory.Document, recursive: true });
      }
    }
    
    await writeTextFile(fullPath, content, { baseDir: BaseDirectory.Document });
  }

  async readBinaryFile(path: string): Promise<Uint8Array> {
    await this.ensureVaultExists();
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    return await readBinFile(`${FOLDER_NAME}/${cleanPath}`, { baseDir: BaseDirectory.Document });
  }

  async writeBinaryFile(path: string, content: Uint8Array): Promise<void> {
    await this.ensureVaultExists();
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    const fullPath = `${FOLDER_NAME}/${cleanPath}`;
    
    // Criar diretórios pai se não existirem
    const parts = fullPath.split('/');
    if (parts.length > 1) {
      const parentDir = parts.slice(0, -1).join('/');
      const parentExists = await exists(parentDir, { baseDir: BaseDirectory.Document });
      if (!parentExists) {
        await mkdir(parentDir, { baseDir: BaseDirectory.Document, recursive: true });
      }
    }
    
    await writeBinFile(fullPath, content, { baseDir: BaseDirectory.Document });
  }

  private async readDirRecursive(dirPath: string, basePath = ''): Promise<string[]> {
    let results: string[] = [];
    const entries = await readDir(dirPath, { baseDir: BaseDirectory.Document });
    
    for (const entry of entries) {
      const entryPath = basePath ? `${basePath}/${entry.name}` : entry.name;
      // Aceita markdown, canvas e imagens
      if (entry.isFile && (entry.name.endsWith('.md') || entry.name.endsWith('.canvas') || entry.name.match(/\.(png|jpg|jpeg|gif|webp)$/i))) {
        results.push(`/${entryPath}`);
      } else if (entry.isDirectory) {
        const subDirPath = `${dirPath}/${entry.name}`;
        const subResults = await this.readDirRecursive(subDirPath, entryPath);
        results = results.concat(subResults);
      }
    }
    return results;
  }

  async listFiles(directoryPath: string): Promise<string[]> {
    await this.ensureVaultExists();
    try {
      const cleanPath = directoryPath === '/' ? '' : (directoryPath.startsWith('/') ? directoryPath.slice(1) : directoryPath);
      const targetDir = cleanPath ? `${FOLDER_NAME}/${cleanPath}` : FOLDER_NAME;
      return await this.readDirRecursive(targetDir, cleanPath);
    } catch (e) {
      console.warn("Falha ao listar o diretório", e);
      return [];
    }
  }

  async deleteFile(path: string): Promise<void> {
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    await remove(`${FOLDER_NAME}/${cleanPath}`, { baseDir: BaseDirectory.Document });
  }

  async renameFile(oldPath: string, newPath: string): Promise<void> {
    const cleanOld = oldPath.startsWith('/') ? oldPath.slice(1) : oldPath;
    const cleanNew = newPath.startsWith('/') ? newPath.slice(1) : newPath;
    await rename(`${FOLDER_NAME}/${cleanOld}`, `${FOLDER_NAME}/${cleanNew}`, { oldPathBaseDir: BaseDirectory.Document, newPathBaseDir: BaseDirectory.Document });
  }
}
