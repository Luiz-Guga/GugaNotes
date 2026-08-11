// Interface abstrata que será implementada pelo Desktop (Tauri) e Mobile (Expo File System)
export interface ILocalFS {
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  
  readBinaryFile?(path: string): Promise<Uint8Array>;
  writeBinaryFile?(path: string, content: Uint8Array): Promise<void>;
  
  listFiles(directoryPath: string): Promise<string[]>;
  deleteFile(path: string): Promise<void>;
  renameFile?(oldPath: string, newPath: string): Promise<void>;
}
