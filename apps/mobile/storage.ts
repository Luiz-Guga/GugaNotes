import { ILocalFS } from '@guganotes/core';
import * as FileSystem from 'expo-file-system';
import { Buffer } from 'buffer';

const FOLDER_NAME = 'GugaNotes_Vault';

export class MobileFS implements ILocalFS {
  private get baseDir() {
    return ((FileSystem as any).documentDirectory || '') + FOLDER_NAME;
  }
  
  public getBaseDir() {
    return this.baseDir;
  }

  private async ensureVaultExists() {
    const dirInfo = await FileSystem.getInfoAsync(this.baseDir);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(this.baseDir, { intermediates: true });
    }
  }

  async readFile(path: string): Promise<string> {
    await this.ensureVaultExists();
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    const fileUri = `${this.baseDir}/${cleanPath}`;
    
    return await FileSystem.readAsStringAsync(fileUri);
  }

  async writeFile(path: string, content: string): Promise<void> {
    await this.ensureVaultExists();
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    const fileUri = `${this.baseDir}/${cleanPath}`;
    
    const parts = cleanPath.split('/');
    if (parts.length > 1) {
      const parentDir = parts.slice(0, -1).join('/');
      const parentUri = `${this.baseDir}/${parentDir}`;
      const parentInfo = await FileSystem.getInfoAsync(parentUri);
      if (!parentInfo.exists) {
        await FileSystem.makeDirectoryAsync(parentUri, { intermediates: true });
      }
    }
    
    await FileSystem.writeAsStringAsync(fileUri, content);
  }

  async readBinaryFile(path: string): Promise<Uint8Array> {
    await this.ensureVaultExists();
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    const fileUri = `${this.baseDir}/${cleanPath}`;
    
    const base64 = await FileSystem.readAsStringAsync(fileUri, { encoding: FileSystem.EncodingType.Base64 });
    const buffer = Buffer.from(base64, 'base64');
    return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  }

  async writeBinaryFile(path: string, content: Uint8Array): Promise<void> {
    await this.ensureVaultExists();
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    const fileUri = `${this.baseDir}/${cleanPath}`;
    
    const parts = cleanPath.split('/');
    if (parts.length > 1) {
      const parentDir = parts.slice(0, -1).join('/');
      const parentUri = `${this.baseDir}/${parentDir}`;
      const parentInfo = await FileSystem.getInfoAsync(parentUri);
      if (!parentInfo.exists) {
        await FileSystem.makeDirectoryAsync(parentUri, { intermediates: true });
      }
    }
    
    const buffer = Buffer.from(content);
    const base64 = buffer.toString('base64');
    
    await FileSystem.writeAsStringAsync(fileUri, base64, { encoding: FileSystem.EncodingType.Base64 });
  }

  private async readDirRecursive(dirUri: string, basePath = ''): Promise<string[]> {
    let results: string[] = [];
    const entries = await FileSystem.readDirectoryAsync(dirUri);
    
    for (const name of entries) {
      const entryUri = `${dirUri}/${name}`;
      const entryPath = basePath ? `${basePath}/${name}` : name;
      const info = await FileSystem.getInfoAsync(entryUri);
      
      if (info.isDirectory) {
        const subResults = await this.readDirRecursive(entryUri, entryPath);
        results = results.concat(subResults);
      } else if (name.endsWith('.md') || name.endsWith('.canvas') || name.match(/\.(png|jpg|jpeg|gif|webp)$/i)) {
        results.push(`/${entryPath}`);
      }
    }
    return results;
  }

  async listFiles(directoryPath: string): Promise<string[]> {
    await this.ensureVaultExists();
    try {
      const cleanPath = directoryPath === '/' ? '' : (directoryPath.startsWith('/') ? directoryPath.slice(1) : directoryPath);
      const targetDir = cleanPath ? `${this.baseDir}/${cleanPath}` : this.baseDir;
      return await this.readDirRecursive(targetDir, cleanPath);
    } catch (e) {
      console.warn("Falha ao listar o diretório", e);
      return [];
    }
  }

  async deleteFile(path: string): Promise<void> {
    await this.ensureVaultExists();
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    const fileUri = `${this.baseDir}/${cleanPath}`;
    
    await FileSystem.deleteAsync(fileUri);
  }

  async renameFile(oldPath: string, newPath: string): Promise<void> {
    await this.ensureVaultExists();
    const cleanOld = oldPath.startsWith('/') ? oldPath.slice(1) : oldPath;
    const cleanNew = newPath.startsWith('/') ? newPath.slice(1) : newPath;
    
    await FileSystem.moveAsync({
      from: `${this.baseDir}/${cleanOld}`,
      to: `${this.baseDir}/${cleanNew}`,
    });
  }
}
