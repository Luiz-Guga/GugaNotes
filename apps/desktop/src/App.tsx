import React, { useState, useEffect, useRef } from 'react';
import { Menu, FolderClosed, FileText, Settings, Cloud, RefreshCw, CheckCircle, Link, Trash2, Save, Eye, Pencil, Bold, Italic, Heading2, Quote, ListTodo, Link2, Strikethrough, Code, TerminalSquare, List, ListOrdered, Image as ImageIcon, X } from 'lucide-react';
import { DesktopFS } from './storage';
import { DesktopAuthProvider } from './auth';
import { SyncEngine, GoogleDriveSync, parseMarkdownToHtml, createEmptyCanvas } from '@guganotes/core';
import { CanvasEditor } from './CanvasEditor';
import DOMPurify from 'dompurify';
import './App.css';

const fs = new DesktopFS();
const auth = new DesktopAuthProvider();
const googleDrive = new GoogleDriveSync(auth);
const syncEngine = new SyncEngine(googleDrive, fs);

// Componente separado para a tela de fallback no navegador
function BrowserFallback() {
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex flex-col items-center justify-center h-screen bg-[#1e1e1e] text-white p-8 text-center">
      <CheckCircle size={64} className="text-green-500 mb-6" />
      <h1 className="text-3xl font-bold mb-4">Autenticação Concluída!</h1>
      <p className="text-lg text-white/70 mb-8 max-w-md">
        Para finalizar, <strong>copie o endereço abaixo</strong> e cole dentro do aplicativo GugaNotes!
      </p>
      <div className="bg-white/10 p-4 rounded text-xs break-all max-w-2xl border border-white/20 mb-6 w-full relative">
        {window.location.href}
      </div>
      <button 
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(window.location.href);
            setCopied(true);
            setTimeout(() => setCopied(false), 3000);
          } catch (err) {
            console.error('Erro ao copiar URL:', err);
            alert('Falha ao copiar magicamente. Por favor, selecione e copie o link acima manualmente.');
          }
        }}
        className="px-6 py-3 rounded bg-obsidian-accent text-white font-bold hover:brightness-110 transition-all flex items-center gap-2"
      >
        <Link size={18} /> {copied ? 'Copiado Magicamente!' : 'Copiar URL Magicamente'}
      </button>
    </div>
  );
}

// Componente principal do Tauri (com hooks)
function TauriApp() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [files, setFiles] = useState<string[]>([]);
  const [openFiles, setOpenFiles] = useState<string[]>([]);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [manualUrl, setManualUrl] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'idle'>('idle');
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [isEditing, setIsEditing] = useState(true);

  // Autocomplete state
  const [autocompleteCoords, setAutocompleteCoords] = useState<{top: number, left: number} | null>(null);
  const [autocompleteQuery, setAutocompleteQuery] = useState('');
  const [autocompleteOptions, setAutocompleteOptions] = useState<string[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    auth.getAccessToken().then(token => {
      setIsAuthenticated(!!token);
    });
    loadFiles();
  }, []);

  // Hook for loading local images inside Markdown preview
  useEffect(() => {
    if (activeFile && !activeFile.endsWith('.canvas') && !isEditing) {
      const loadImages = async () => {
        const container = document.querySelector('.prose');
        if (!container) return;
        
        const images = container.querySelectorAll('img');
        for (let i = 0; i < images.length; i++) {
          const img = images[i];
          const src = img.getAttribute('src');
          if (src && src.startsWith('/assets/') && !img.dataset.loaded) {
            try {
              const bytes = await fs.readBinaryFile(src);
              const blob = new Blob([bytes]);
              img.src = URL.createObjectURL(blob);
              img.dataset.loaded = 'true';
            } catch (err) {
              console.error('Failed to load image', src, err);
            }
          }
        }
      };
      
      // Small delay to ensure DOM is updated
      setTimeout(loadImages, 50);
    }
  }, [fileContent, activeFile, isEditing]);

  const loadFiles = async () => {
    try {
      const list = await fs.listFiles('/');
      setFiles(list);
      if (list.length > 0 && !activeFile) {
        openFile(list[0]);
      }
    } catch (e) {
      console.warn("Nenhum arquivo local ainda.");
    }
  };

  const closeFile = (e: React.MouseEvent, path: string) => {
    e.stopPropagation();
    const newOpenFiles = openFiles.filter(f => f !== path);
    setOpenFiles(newOpenFiles);
    if (activeFile === path) {
      if (newOpenFiles.length > 0) {
        openFile(newOpenFiles[newOpenFiles.length - 1]);
      } else {
        setActiveFile(null);
        setFileContent('');
        setRenameInput('');
      }
    }
  };

  const openFile = async (path: string) => {
    try {
      setOpenFiles(prev => prev.includes(path) ? prev : [...prev, path]);
      setActiveFile(path);
      const content = await fs.readFile(path);
      setFileContent(content);
      
      // Setup rename input (extract just the filename)
      const parts = path.split('/').filter(Boolean);
      const fileName = parts.pop() || '';
      setRenameInput(fileName.replace('.md', '').replace('.canvas', ''));
      
      setSaveStatus('idle');
    } catch (e) {
      console.warn("Erro ao abrir arquivo:", e);
      setActiveFile(null);
      setFileContent('');
      await loadFiles();
    }
  };

  const handleRename = async () => {
    if (!activeFile || !renameInput.trim()) return;
    
    const parts = activeFile.split('/').filter(Boolean);
    const oldFileName = parts.pop();
    const folderPath = parts.join('/');
    
    let newFileName = renameInput.trim();
    // Se o arquivo original era .canvas, manter .canvas. Senão, assumir .md
    const originalExt = activeFile?.endsWith('.canvas') ? '.canvas' : '.md';
    if (!newFileName.endsWith('.md') && !newFileName.endsWith('.canvas')) {
      newFileName += originalExt;
    }
    
    if (newFileName === oldFileName) return;
    
    const newPath = folderPath ? `/${folderPath}/${newFileName}` : `/${newFileName}`;
    
    try {
      // Usar a mesma técnica para renomear: gravar novo, deletar velho
      await fs.writeFile(newPath, fileContent);
      await fs.deleteFile(activeFile);
      
      setOpenFiles(prev => prev.map(f => f === activeFile ? newPath : f));
      setActiveFile(newPath);
      await loadFiles();
    } catch (e) {
      console.error('Erro ao renomear', e);
      alert('Erro ao renomear o arquivo.');
    }
  };

  const saveFile = async (content: string) => {
    setFileContent(content);
    setSaveStatus('saving');
    if (activeFile) {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(async () => {
        await fs.writeFile(activeFile, content);
        setSaveStatus('saved');
        // Voltar ao idle depois de 2 segundos
        setTimeout(() => setSaveStatus('idle'), 2000);
      }, 500);
    }
  };

  const deleteFile = async (path: string) => {
    const fileName = path.replace('/', '');
    const basename = path.split('/').pop()?.replace('.md', '').replace('.canvas', '');
    let dependents: string[] = [];
    
    if (basename) {
      for (const file of files) {
        if (file === path) continue;
        if (file.endsWith('.md')) {
          try {
            const content = await fs.readFile(file);
            if (content.includes(`[[${basename}]]`)) {
              dependents.push(file);
            }
          } catch (e) {}
        }
      }
    }
    
    let msg = `Tem certeza que deseja deletar "${fileName}"?`;
    if (dependents.length > 0) {
      msg = `⚠️ AVISO: A nota "${fileName}" está sendo referenciada (linkada) pelos seguintes arquivos:\n\n${dependents.map(d => `- ${d}`).join('\n')}\n\nDeletá-la criará links órfãos. Deseja deletar mesmo assim?`;
    }

    const confirmed = confirm(msg);
    if (!confirmed) return;
    
    await fs.deleteFile(path);
    
    setOpenFiles(prev => {
      return prev.filter(f => f !== path);
    });

    if (activeFile === path) {
      const currentOpen = openFiles.filter(f => f !== path);
      if (currentOpen.length > 0) {
        openFile(currentOpen[currentOpen.length - 1]);
      } else {
        setActiveFile(null);
        setFileContent('');
        setRenameInput('');
      }
    }
    await loadFiles();
  };

  const createNewFile = async () => {
    const now = new Date();
    const timestamp = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}h${String(now.getMinutes()).padStart(2,'0')}`;
    const defaultName = `Nota_${timestamp}`;
    
    // Sugerir a mesma pasta do arquivo atual
    let defaultPath = '';
    if (activeFile && activeFile.includes('/')) {
      const parts = activeFile.split('/');
      parts.pop(); // remove nome do arquivo
      defaultPath = parts.join('/') + '/';
      if (defaultPath.startsWith('/')) defaultPath = defaultPath.slice(1);
    }
    
    const userInput = prompt('Nome da nova nota (use / para criar em subpastas, ex: Projetos/Ideia):', defaultPath + defaultName);
    if (!userInput) return;
    
    const name = userInput.startsWith('/') ? userInput : `/${userInput}`;
    const finalName = name.endsWith('.md') || name.endsWith('.canvas') ? name : `${name}.md`;
    
    let initialContent = '# Nova Nota\n';
    if (finalName.endsWith('.canvas')) {
      initialContent = JSON.stringify(createEmptyCanvas());
    }
    
    await fs.writeFile(finalName, initialContent);
    await loadFiles();
    openFile(finalName);
  };

  const handlePreviewClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    
    // Interactive checkboxes
    if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox') {
      const checkbox = target as HTMLInputElement;
      const isChecked = checkbox.checked;
      
      // Find which checkbox this is by ordinal index in the preview
      const previewContainer = checkbox.closest('.prose');
      if (previewContainer) {
        const allCheckboxes = Array.from(previewContainer.querySelectorAll('input[type="checkbox"]'));
        const checkboxIndex = allCheckboxes.indexOf(checkbox);
        
        if (checkboxIndex >= 0) {
          const lines = fileContent.split('\n');
          let matchCount = 0;
          const newLines = lines.map(line => {
            if (line.match(/- \[[ x]\]/i)) {
              if (matchCount === checkboxIndex) {
                matchCount++;
                return line.replace(/- \[[ x]\]/i, isChecked ? '- [x]' : '- [ ]');
              }
              matchCount++;
            }
            return line;
          });
          const newContent = newLines.join('\n');
          if (newContent !== fileContent) {
            saveFile(newContent);
          }
        }
      }
      return;
    }

    if (target.classList.contains('wikilink')) {
      e.preventDefault();
      const linkName = target.dataset.target;
      if (!linkName) return;
      
      const fileExt = linkName.endsWith('.md') ? linkName : `${linkName}.md`;
      const match = files.find(f => f.endsWith(`/${fileExt}`) || f === `/${fileExt}`);
      
      if (match) {
        openFile(match);
      } else {
        alert(`A nota "${linkName}" não existe. Você deve criá-la antes.`);
      }
    }
  };

  const insertText = (before: string, after: string = '') => {
    const ta = textareaRef.current;
    if (!ta) return;
    
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = fileContent.substring(start, end);
    const newContent = fileContent.substring(0, start) + before + selected + after + fileContent.substring(end);
    
    saveFile(newContent);
    
    // Restaura o foco e cursor após a renderização
    setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(start + before.length, end + before.length);
    }, 0);
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    saveFile(val);
    
    // Check for autocomplete trigger '[['
    const cursor = e.target.selectionStart;
    const textBeforeCursor = val.substring(0, cursor);
    const match = textBeforeCursor.match(/\[\[([^\]]*)$/);
    
    if (match) {
      const query = match[1].toLowerCase();
      const options = files
        .filter(f => f.endsWith('.md'))
        .map(f => f.split('/').pop()?.replace('.md', '') || '')
        .filter(f => f.toLowerCase().includes(query) && f !== activeFile?.split('/').pop()?.replace('.md', ''));
        
      if (options.length > 0) {
        setAutocompleteQuery(match[1]);
        setAutocompleteOptions(options);
        // Position approximation
        const lines = textBeforeCursor.split('\n');
        const currentLine = lines.length;
        const currentLinePos = lines[lines.length - 1].length;
        setAutocompleteCoords({
          top: currentLine * 24 + 10,
          left: currentLinePos * 10
        });
        return;
      }
    }
    setAutocompleteCoords(null);
  };

  const insertAutocomplete = (option: string) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const cursor = ta.selectionStart;
    const textBeforeCursor = fileContent.substring(0, cursor);
    const match = textBeforeCursor.match(/\[\[([^\]]*)$/);
    
    if (match) {
      const start = cursor - match[1].length;
      const newContent = fileContent.substring(0, start) + option + ']]' + fileContent.substring(cursor);
      saveFile(newContent);
      setAutocompleteCoords(null);
      setTimeout(() => {
        ta.focus();
        const newPos = start + option.length + 2;
        ta.setSelectionRange(newPos, newPos);
      }, 0);
    }
  };

  const saveImageFile = async (file: File): Promise<string> => {
    const timestamp = Date.now();
    const ext = file.name.split('.').pop() || 'png';
    const safeName = file.name.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 20);
    const fileName = `/assets/${safeName}_${timestamp}.${ext}`;
    
    const arrayBuffer = await file.arrayBuffer();
    await fs.writeBinaryFile(fileName, new Uint8Array(arrayBuffer));
    await loadFiles();
    return fileName;
  };

  const saveImageFromPath = async (absolutePath: string): Promise<string> => {
    const fileName = absolutePath.split(/[/\\]/).pop() || 'image.png';
    const ext = fileName.split('.').pop() || 'png';
    const safeName = fileName.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 20);
    const timestamp = Date.now();
    const newFileName = `/assets/${safeName}_${timestamp}.${ext}`;
    
    const { readFile } = await import('@tauri-apps/plugin-fs');
    const bytes = await readFile(absolutePath);
    await fs.writeBinaryFile(newFileName, bytes);
    await loadFiles();
    return newFileName;
  };

  const handleTextareaDrop = async (e: React.DragEvent<HTMLTextAreaElement>) => {
    e.preventDefault();
    const dropFiles = e.dataTransfer.files;
    if (dropFiles.length > 0) {
      const file = dropFiles[0];
      const name = file.name.toLowerCase();
      const isImage = file.type.startsWith('image/') || name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.gif') || name.endsWith('.webp');
      
      if (isImage) {
        try {
          const path = await saveImageFile(file);
          insertText(`![${file.name}](${path})`);
        } catch (err) {
          console.error("Erro ao salvar imagem", err);
          alert("Erro ao salvar imagem no Vault.");
        }
      }
    }
  };

  const handleManualAuth = async () => {
    const cleanUrl = manualUrl.trim();
    // Se colou a URL inteira, extrai o token
    if (cleanUrl.includes('access_token=')) {
      auth.setTokenFromUrl(cleanUrl);
    } else if (cleanUrl.length > 20) {
      // Provavelmente colou apenas o token direto
      auth['accessToken'] = cleanUrl; // set directly as a fallback
      // Ideally we should have a public setter or just rely on it being the token
      // To keep it clean using the url parser:
      auth.setTokenFromUrl(`http://localhost#access_token=${cleanUrl}&expires_in=3600`);
    } else {
      alert('Entrada inválida. Cole a URL de redirecionamento ou o próprio Token de Acesso.');
      return;
    }
    
    setIsAuthenticated(true);
    setShowUrlInput(false);
    
    // Inicia sync logo após colar
    try {
      setIsSyncing(true);
      const stats = await syncEngine.runSync();
      await loadFiles();
      const msg = `⬆️ ${stats.uploaded} enviados  ⬇️ ${stats.downloaded} baixados` + 
        (stats.conflicts > 0 ? `  ⚠️ ${stats.conflicts} conflitos (versões salvas)` : '');
      alert(msg);
    } catch (e: any) {
      const errorMsg = typeof e === 'string' ? e : (e.message || String(e));
      console.error('Erro no handleManualAuth:', e);
      alert('Erro na sincronização: ' + errorMsg);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSync = async () => {
    try {
      setIsSyncing(true);
      
      // Verificar se o token é válido (pode ter expirado)
      const token = await auth.getAccessToken();
      if (!token) {
        setIsAuthenticated(false);
      }
      
      if (!isAuthenticated || !token) {
        await auth.login();
        // O login abre o navegador. Vamos mostrar o campo de input para o usuário colar a URL
        setShowUrlInput(true);
        setIsSyncing(false);
        return;
      }
      
      const stats = await syncEngine.runSync();
      await loadFiles();
      const msg = `⬆️ ${stats.uploaded} enviados  ⬇️ ${stats.downloaded} baixados` + 
        (stats.conflicts > 0 ? `  ⚠️ ${stats.conflicts} conflitos (versões salvas)` : '');
      alert(msg);
    } catch (e: any) {
      const errorMsg = typeof e === 'string' ? e : (e?.message || String(e));
      if (errorMsg.includes('Aguardando autenticação')) {
        setShowUrlInput(true);
        setIsSyncing(false);
        return; 
      }
      console.error('Erro no handleSync:', e);
      alert('Erro na sincronização: ' + errorMsg);
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="flex h-screen w-full bg-obsidian-bg text-obsidian-text font-sans overflow-hidden">
      
      {/* Modal de Input de URL (Fallback) */}
      {showUrlInput && (
        <div className="absolute inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-obsidian-sidebar p-6 rounded-lg shadow-2xl max-w-md w-full border border-white/10">
            <h3 className="text-lg font-bold mb-2 flex items-center gap-2"><Link size={20}/> Colar URL de Autenticação</h3>
            <p className="text-sm text-white/60 mb-4">
              O navegador foi aberto. Quando terminar o login no Google, copie o endereço (URL) da página e cole aqui:
            </p>
            <input 
              type="text" 
              placeholder="http://localhost:1420/#state=...&access_token=..."
              className="w-full bg-black/30 border border-white/20 rounded p-3 mb-4 text-white text-sm outline-none focus:border-obsidian-accent"
              value={manualUrl}
              onChange={e => setManualUrl(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowUrlInput(false)} className="px-4 py-2 rounded bg-white/5 hover:bg-white/10 transition-colors">Cancelar</button>
              <button onClick={handleManualAuth} className="px-4 py-2 rounded bg-obsidian-accent text-white font-semibold hover:brightness-110 transition-all">Sincronizar</button>
            </div>
          </div>
        </div>
      )}

      {/* Sidebar */}
      <div 
        className={`${sidebarOpen ? 'w-64' : 'w-0'} bg-obsidian-sidebar flex flex-col transition-all duration-300 overflow-hidden border-r border-white/10 shrink-0 relative`}
      >
        {/* User Info / Header */}
        <div className="h-14 flex items-center justify-between px-4 border-b border-white/10 shrink-0 select-none">
          <span className="font-semibold text-sm tracking-wider uppercase text-white/70">GugaNotes</span>
          <div className="flex gap-2">
            <button onClick={createNewFile} className="text-white/50 hover:text-white transition-colors" title="Nova Nota">
              <FileText size={16} />
            </button>
            <button onClick={() => {
              const name = prompt('Nome ou caminho do novo Mapa Mental (use / para subpastas):');
              if (name) {
                const finalName = name.startsWith('/') ? name : `/${name}`;
                const fullPath = finalName.endsWith('.canvas') ? finalName : `${finalName}.canvas`;
                fs.writeFile(fullPath, JSON.stringify(createEmptyCanvas())).then(() => {
                  loadFiles();
                  openFile(fullPath);
                });
              }
            }} className="text-white/50 hover:text-white transition-colors" title="Novo Mapa Mental">
              <FolderClosed size={16} />
            </button>
          </div>
        </div>

        {/* File Explorer */}
        <div className="flex-1 overflow-y-auto py-2">
          <div className="px-3 py-1 flex items-center gap-2 text-white/50 hover:text-white cursor-pointer transition-colors rounded mx-1 text-sm">
            <FolderClosed size={16} />
            <span>Vault Local</span>
          </div>
          
          {files.map(file => {
            const parts = file.split('/').filter(Boolean);
            const fileName = parts.pop();
            const folderPath = parts.join(' / ');
            
            return (
              <div 
                key={file}
                className={`px-3 py-1 mt-1 flex items-center justify-between cursor-pointer rounded mx-1 text-sm group ${activeFile === file ? 'text-obsidian-accent bg-white/5' : 'text-white/70 hover:bg-white/5'}`}
              >
                <div className="flex flex-col flex-1 truncate" onClick={() => openFile(file)}>
                  <div className="flex items-center gap-2">
                    <FileText size={16} className="shrink-0" />
                    <span className="truncate">{fileName}</span>
                  </div>
                  {folderPath && (
                    <span className="text-[10px] text-white/30 ml-6 truncate">{folderPath}</span>
                  )}
                </div>
                <button 
                  onClick={(e) => { e.stopPropagation(); deleteFile(file); }}
                  className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-400 hover:bg-white/10 rounded transition-all shrink-0 ml-2"
                  title="Excluir nota"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="p-3 border-t border-white/10 flex items-center gap-2 shrink-0">
          <button 
            onClick={handleSync}
            disabled={isSyncing}
            className="flex-1 flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 p-2 rounded text-xs transition-colors disabled:opacity-50"
          >
            {isSyncing ? <RefreshCw size={14} className="animate-spin" /> : <Cloud size={14} />} 
            {isSyncing ? 'Sincronizando...' : 'Sync com Drive'}
          </button>
          <button 
            className="p-2 hover:bg-white/10 rounded transition-colors"
            onClick={() => alert("As configurações serão adicionadas em uma versão futura.\n\nNo momento, suas notas estão sendo salvas de forma segura no cofre local e Google Drive.")}
            title="Configurações"
          >
            <Settings size={14} />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        {/* Topbar */}
        <div className="h-12 flex items-center px-3 border-b border-white/5 shrink-0 select-none">
          <button 
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 hover:bg-white/10 rounded transition-colors"
          >
            <Menu size={18} />
          </button>
          
          {/* Tabs */}
          <div className="flex flex-1 items-end ml-2 overflow-x-auto gap-1 h-full pt-2">
            {openFiles.map(path => (
              <div 
                key={path}
                onClick={() => openFile(path)}
                className={`px-3 py-1.5 text-xs rounded-t-md flex items-center gap-2 cursor-pointer whitespace-nowrap min-w-max transition-colors ${activeFile === path ? 'bg-[#181818] text-white border-t border-x border-white/10' : 'bg-black/20 text-white/50 hover:bg-white/5 border-t border-x border-transparent hover:border-white/5'}`}
              >
                <FileText size={12} className={activeFile === path ? "text-obsidian-accent" : "text-white/40"} /> 
                {path.split('/').pop()?.replace('.md', '').replace('.canvas', '')}
                <button 
                  onClick={(e) => closeFile(e, path)}
                  className="ml-1 p-0.5 rounded hover:bg-white/10 transition-colors opacity-70 hover:opacity-100"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Editor Area */}
        <div className="flex-1 flex flex-col min-h-0 relative">
          {activeFile ? (
            <div className={`flex flex-col h-full mx-auto w-full ${activeFile.endsWith('.canvas') ? 'max-w-full' : 'max-w-4xl px-8 lg:px-12 pt-8'}`}>
              
              {/* Header Title Area */}
              <div className={`flex flex-col shrink-0 ${activeFile.endsWith('.canvas') ? 'px-8 pt-6' : ''}`}>
                <div className="flex items-center justify-between mb-4">
                  <input 
                    type="text" 
                    className="w-full bg-transparent text-4xl font-bold border-none outline-none placeholder:text-white/20"
                    value={renameInput}
                    onChange={(e) => setRenameInput(e.target.value)}
                    onBlur={handleRename}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleRename(); }}
                    title="Clique para renomear"
                  />
                  <div className="flex items-center gap-2 text-xs text-white/50 shrink-0 bg-[#181818]/80 px-3 py-1.5 rounded-full border border-white/5">
                    {saveStatus === 'saving' && <><RefreshCw size={14} className="animate-spin text-obsidian-accent" /> Salvando...</>}
                    {saveStatus === 'saved' && <><CheckCircle size={14} className="text-green-500" /> Salvo</>}
                    {saveStatus === 'idle' && <><Save size={14} /> Atualizado</>}
                    
                    <button 
                      onClick={() => setIsEditing(!isEditing)} 
                      className="ml-2 p-1.5 hover:bg-white/10 hover:text-white rounded-full transition-colors text-white/80"
                      title={isEditing ? 'Visualizar (Preview)' : 'Editar'}
                    >
                      {isEditing ? <Eye size={16} /> : <Pencil size={16} />}
                    </button>
                  </div>
                </div>

                {/* Markdown Formatting Toolbar */}
                {!activeFile.endsWith('.canvas') && isEditing && (
                  <div className="flex flex-wrap items-center gap-1.5 mb-4 p-1.5 bg-[#181818]/80 backdrop-blur-md rounded-lg border border-white/10 shadow-lg w-fit transition-all hover:bg-[#181818]">
                    <button onClick={() => insertText('**', '**')} className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors" title="Negrito"><Bold size={16} /></button>
                    <button onClick={() => insertText('*', '*')} className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors" title="Itálico"><Italic size={16} /></button>
                    <button onClick={() => insertText('~~', '~~')} className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors" title="Riscado"><Strikethrough size={16} /></button>
                    <div className="w-[1px] h-5 bg-white/10 mx-1"></div>
                    <button onClick={() => insertText('## ', '')} className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors" title="Título H2"><Heading2 size={16} /></button>
                    <button onClick={() => insertText('> ', '')} className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors" title="Citação"><Quote size={16} /></button>
                    <div className="w-[1px] h-5 bg-white/10 mx-1"></div>
                    <button onClick={async () => {
                      try {
                        const { open } = await import('@tauri-apps/plugin-dialog');
                        const selected = await open({
                          multiple: false,
                          filters: [{ name: 'Images', extensions: ['png', 'jpeg', 'jpg', 'gif', 'webp'] }]
                        });
                        if (selected && typeof selected === 'string') {
                          const path = await saveImageFromPath(selected);
                          const originalName = selected.split(/[/\\]/).pop() || 'image';
                          insertText(`![${originalName}](${path})`);
                        }
                      } catch (err) {
                        console.error('Erro ao importar imagem', err);
                        alert('Erro ao importar imagem.');
                      }
                    }} className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors" title="Inserir Imagem do PC"><ImageIcon size={16} /></button>
                    <div className="w-[1px] h-5 bg-white/10 mx-1"></div>
                    <button onClick={() => insertText('- ', '')} className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors" title="Lista"><List size={16} /></button>
                    <button onClick={() => insertText('1. ', '')} className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors" title="Lista Numerada"><ListOrdered size={16} /></button>
                    <div className="w-[1px] h-5 bg-white/10 mx-1"></div>
                    <button onClick={() => insertText('`', '`')} className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors" title="Código Inline"><Code size={16} /></button>
                    <button onClick={() => insertText('```\n', '\n```')} className="w-8 h-8 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors" title="Bloco de Código"><TerminalSquare size={16} /></button>
                    <div className="w-[1px] h-5 bg-white/10 mx-1"></div>
                    <button onClick={() => insertText('[[', ']]')} className="px-3 h-8 flex items-center justify-center gap-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-md text-xs font-semibold transition-colors" title="WikiLink"><Link2 size={14} /> Link</button>
                    <button onClick={() => insertText('- [ ] ', '')} className="px-3 h-8 flex items-center justify-center gap-1.5 text-obsidian-accent hover:text-white hover:bg-obsidian-accent/50 rounded-md text-xs font-semibold transition-colors" title="Checklist"><ListTodo size={14}/> Tarefa</button>
                  </div>
                )}
              </div>
              
              {/* Content Area */}
              <div className="flex-1 min-h-0 relative">
                {activeFile.endsWith('.canvas') ? (
                  <div className="w-full h-full">
                    <CanvasEditor 
                      content={fileContent} 
                      onSave={saveFile} 
                      openFile={openFile}
                      files={files}
                      saveImageFile={saveImageFile}
                      saveImageFromPath={saveImageFromPath}
                      readBinaryFile={(path) => fs.readBinaryFile(path)}
                    />
                  </div>
                ) : isEditing ? (
                  <div className="relative w-full h-full">
                    <textarea 
                      ref={textareaRef}
                      className="w-full h-full bg-transparent text-lg text-white/90 border-none outline-none resize-none placeholder:text-white/20 leading-relaxed font-mono pb-20"
                      placeholder="Comece a escrever suas ideias geniais aqui..."
                      value={fileContent}
                      onChange={handleTextareaChange}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={handleTextareaDrop}
                    />
                    {autocompleteCoords && (
                      <div 
                        className="absolute bg-obsidian-sidebar border border-white/20 rounded-md shadow-2xl z-50 min-w-[200px] overflow-hidden"
                        style={{ top: autocompleteCoords.top, left: autocompleteCoords.left }}
                      >
                        <div className="px-3 py-1.5 text-xs text-white/50 bg-black/40 font-semibold border-b border-white/10">Vincular a...</div>
                        {autocompleteOptions.map(opt => (
                          <div 
                            key={opt} 
                            className="px-4 py-2 hover:bg-obsidian-accent cursor-pointer text-sm transition-colors text-white"
                            onClick={() => insertAutocomplete(opt)}
                          >
                            📄 {opt}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div 
                    className="w-full h-full overflow-y-auto pb-20 prose prose-invert prose-p:my-2 prose-headings:my-4 prose-a:text-obsidian-accent hover:prose-a:text-[#8831a3] max-w-none text-white/80"
                    onClick={handlePreviewClick}
                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(
                      parseMarkdownToHtml(fileContent),
                      { ADD_TAGS: ['input'], ADD_ATTR: ['checked', 'type', 'disabled', 'data-target'] }
                    ) }}
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-white/30">
              Selecione ou crie uma nota para começar.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Componente raiz que decide qual interface renderizar
function App() {
  const isTauri = '__TAURI_INTERNALS__' in window;
  return isTauri ? <TauriApp /> : <BrowserFallback />;
}

export default App;
