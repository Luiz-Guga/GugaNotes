import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, TextInput, ScrollView, TouchableOpacity, SafeAreaView, StatusBar, Alert, ActivityIndicator, BackHandler, Image } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import * as ImagePicker from 'expo-image-picker';
import { Buffer } from 'buffer';
import { MobileFS } from './storage';
import { MobileAuthProvider } from './auth';
import { SyncEngine, GoogleDriveSync, GUGANOTES_CONFIG, parseCanvas, createEmptyCanvas } from '@guganotes/core';
import Markdown from 'react-native-markdown-display';

// Finaliza a sessão do WebBrowser se ela estiver aberta
WebBrowser.maybeCompleteAuthSession();

const fs = new MobileFS();
const auth = new MobileAuthProvider();
const googleDrive = new GoogleDriveSync(auth);
const syncEngine = new SyncEngine(googleDrive, fs);

const markdownStyles = {
  body: { color: '#ccc', fontSize: 16, lineHeight: 24 },
  heading1: { color: '#fff', fontSize: 24, fontWeight: 'bold', marginTop: 10, marginBottom: 10 },
  heading2: { color: '#eee', fontSize: 20, fontWeight: 'bold' },
  link: { color: '#68217a', textDecorationLine: 'underline', fontWeight: 'bold' },
  paragraph: { marginTop: 5, marginBottom: 5 },
};

const markdownRules = (fsInstance: any) => ({
  image: (node: any) => {
    let src = node.attributes.src;
    if (src && src.startsWith('/assets/')) {
      src = `${fsInstance.getBaseDir()}${src}`;
    }
    return (
      <Image 
        key={node.key} 
        source={{ uri: src }} 
        style={{ width: '100%', height: 200, resizeMode: 'contain', marginVertical: 10 }} 
      />
    );
  }
});

function MobileCanvasTextNode({ node, updateCanvasNode }: any) {
  const [isEditing, setIsEditing] = useState(false);
  const text = node.data?.text || '';

  if (isEditing) {
    return (
      <TextInput 
        style={{ color: '#ccc', fontSize: 16, minHeight: 60 }}
        multiline
        value={text}
        onChangeText={(txt) => updateCanvasNode(node.id, { text: txt })}
        onBlur={() => setIsEditing(false)}
        autoFocus
        placeholder="Texto..."
        placeholderTextColor="#555"
      />
    );
  }

  return (
    <TouchableOpacity onPress={() => setIsEditing(true)}>
      {text ? (
        <Markdown style={markdownStyles} rules={markdownRules(fs)}>
          {text.replace(/\[\[(.*?)\]\]/g, '[$1](wikilink://$1)')}
        </Markdown>
      ) : (
        <Text style={{ color: '#888', fontStyle: 'italic', fontSize: 16 }}>Tocar para editar...</Text>
      )}
    </TouchableOpacity>
  );
}

function MobileCanvasChecklistItem({ item, updateItemText, toggleItem }: any) {
  const [isEditing, setIsEditing] = useState(false);
  
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: 8 }}>
      <TouchableOpacity onPress={toggleItem} style={{ marginTop: 2 }}>
        <Text style={{ fontSize: 18, marginRight: 8, color: '#ccc' }}>
          {item.checked ? '☑️' : '⬜'}
        </Text>
      </TouchableOpacity>
      
      {isEditing ? (
        <TextInput
          style={{ flex: 1, color: '#ccc', fontSize: 16, minHeight: 40 }}
          multiline
          value={item.text}
          onChangeText={updateItemText}
          onBlur={() => setIsEditing(false)}
          autoFocus
          placeholder="Tarefa..."
          placeholderTextColor="#555"
        />
      ) : (
        <TouchableOpacity style={{ flex: 1, opacity: item.checked ? 0.5 : 1 }} onPress={() => setIsEditing(true)}>
          {item.text ? (
            <Markdown style={{...markdownStyles, body: {...markdownStyles.body, textDecorationLine: item.checked ? 'line-through' : 'none'}}} rules={markdownRules(fs)}>
              {item.text}
            </Markdown>
          ) : (
            <Text style={{ color: '#888', fontStyle: 'italic', fontSize: 16 }}>Tocar para editar...</Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

export default function App() {
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [files, setFiles] = useState<string[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'idle'>('idle');
  const [isEditing, setIsEditing] = useState(true);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Configuração do Google Auth para Mobile (Expo)
  const [request, response, promptAsync] = Google.useAuthRequest({
    clientId: GUGANOTES_CONFIG.GOOGLE_CLIENT_ID,
    scopes: [GUGANOTES_CONFIG.GOOGLE_DRIVE_SCOPE],
  });

  useEffect(() => {
    // Interceptar Token OAuth
    if (response?.type === 'success' && response.authentication?.accessToken) {
      const expiresIn = response.authentication.expiresIn ?? 3600;
      auth.setToken(response.authentication.accessToken, Number(expiresIn)).then(() => {
        // Retomar a sincronização após o login bem-sucedido
        executeSync();
      });
    }
  }, [response]);

  useEffect(() => {
    loadFiles();
  }, []);

  useEffect(() => {
    const backAction = () => {
      if (sidebarOpen) {
        setSidebarOpen(false);
        return true;
      }
      if (activeFile) {
        setActiveFile(null);
        setFileContent('');
        return true;
      }
      return false;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, [sidebarOpen, activeFile]);

  const loadFiles = async () => {
    const list = await fs.listFiles('/');
    setFiles(list);
    if (list.length > 0 && !activeFile) {
      openFile(list[0]);
    }
  };

  const openFile = async (path: string) => {
    try {
      setActiveFile(path);
      const content = await fs.readFile(path);
      setFileContent(content);
      setSaveStatus('idle');
    } catch (e) {
      console.warn('Erro ao abrir arquivo:', e);
      setActiveFile(null);
      setFileContent('');
      await loadFiles();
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
        setTimeout(() => setSaveStatus('idle'), 2000);
      }, 500);
    }
  };

  const updateCanvasNode = (nodeId: string, newData: any) => {
    try {
      const data = parseCanvas(fileContent);
      const nodeIndex = data.nodes.findIndex(n => n.id === nodeId);
      if (nodeIndex > -1) {
        data.nodes[nodeIndex].data = { ...data.nodes[nodeIndex].data, ...newData };
        saveFile(JSON.stringify(data, null, 2));
      }
    } catch (e) {
      console.error(e);
    }
  };

  const deleteFile = async (path: string) => {
    const fileName = path.replace('/', '');
    Alert.alert(
      'Excluir Nota',
      `Tem certeza que deseja deletar "${fileName}"?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { 
          text: 'Excluir', 
          style: 'destructive',
          onPress: async () => {
            await fs.deleteFile(path);
            if (activeFile === path) {
              setActiveFile(null);
              setFileContent('');
            }
            await loadFiles();
          }
        }
      ]
    );
  };

  const handleRename = () => {
    if (!activeFile) return;
    
    const parts = activeFile.split('/').filter(Boolean);
    const oldFileName = parts.pop();
    const folderPath = parts.join('/');
    const oldNameNoExt = oldFileName?.replace('.md', '') || '';
    
    Alert.prompt(
      'Renomear Nota',
      'Digite o novo nome ou caminho:',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Renomear',
          onPress: async (newName: string | undefined) => {
            if (!newName || !newName.trim()) return;
            
            let finalName = newName.trim();
            const originalExt = activeFile?.endsWith('.canvas') ? '.canvas' : '.md';
            if (!finalName.endsWith('.md') && !finalName.endsWith('.canvas')) {
              finalName += originalExt;
            }
            
            if (finalName === oldFileName) return;
            
            const newPath = folderPath ? `/${folderPath}/${finalName}` : `/${finalName}`;
            
            try {
              await fs.writeFile(newPath, fileContent);
              await fs.deleteFile(activeFile);
              setActiveFile(newPath);
              await loadFiles();
            } catch (e: any) {
              const errorMsg = typeof e === 'string' ? e : (e?.message || String(e));
              Alert.alert('Erro', 'Não foi possível renomear: ' + errorMsg);
            }
          }
        }
      ],
      'plain-text',
      oldNameNoExt
    );
  };

  const createNewFile = async () => {
    const now = new Date();
    const timestamp = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}h${String(now.getMinutes()).padStart(2,'0')}`;
    const defaultName = `Nota_${timestamp}`;
    
    let defaultPath = '';
    if (activeFile && activeFile.includes('/')) {
      const parts = activeFile.split('/');
      parts.pop();
      defaultPath = parts.join('/') + '/';
      if (defaultPath.startsWith('/')) defaultPath = defaultPath.slice(1);
    }
    
    Alert.prompt(
      'Nova Nota',
      'Nome ou caminho (use / para subpastas):',
      [
        { text: 'Cancelar', style: 'cancel' },
        { 
          text: 'Criar', 
          onPress: async (userInput: string | undefined) => {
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
            setSidebarOpen(false);
          }
        }
      ],
      'plain-text',
      defaultPath + defaultName
    );
  };

  const insertImage = async () => {
    if (!activeFile || activeFile.endsWith('.canvas')) {
      Alert.alert('Aviso', 'Abra uma nota de texto para inserir uma imagem.');
      return;
    }

    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    
    if (permissionResult.granted === false) {
      Alert.alert('Permissão negada', 'É necessário permitir acesso à galeria para inserir imagens.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.8,
      base64: true,
    });

    if (!result.canceled && result.assets[0].base64) {
      const asset = result.assets[0];
      const ext = asset.uri.split('.').pop() || 'jpeg';
      const fileName = `assets/${Date.now()}_img.${ext}`;
      
      const buffer = Buffer.from(asset.base64, 'base64');
      await fs.writeBinaryFile(`/${fileName}`, new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength));
      
      const textToInsert = `\n![Imagem](/${fileName})\n`;
      const newContent = fileContent + textToInsert;
      saveFile(newContent);
      setIsEditing(true);
    }
  };

  const createNewMap = async () => {
    Alert.prompt(
      'Novo Mapa Mental',
      'Nome ou caminho (use / para subpastas):',
      [
        { text: 'Cancelar', style: 'cancel' },
        { 
          text: 'Criar', 
          onPress: async (userInput: string | undefined) => {
            if (!userInput) return;
            const name = userInput.startsWith('/') ? userInput : `/${userInput}`;
            const finalName = name.endsWith('.canvas') ? name : `${name}.canvas`;
            
            await fs.writeFile(finalName, JSON.stringify(createEmptyCanvas()));
            await loadFiles();
            openFile(finalName);
            setSidebarOpen(false);
          }
        }
      ],
      'plain-text',
      ''
    );
  };

  const executeSync = async () => {
    try {
      setIsSyncing(true);
      const stats = await syncEngine.runSync();
      await loadFiles();
      const msg = `⬆️ ${stats.uploaded} enviados  ⬇️ ${stats.downloaded} baixados` + 
        (stats.conflicts > 0 ? `  ⚠️ ${stats.conflicts} conflitos` : '');
      Alert.alert('Sucesso', msg);
    } catch (e: any) {
      const errorMsg = typeof e === 'string' ? e : (e?.message || String(e));
      Alert.alert('Erro na Sincronização', errorMsg);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSync = async () => {
    try {
      setIsSyncing(true);
      await auth.login(); // Vai tentar retornar token se existir
      await executeSync(); // Se não der erro, sincroniza
    } catch (e: any) {
      const errorMsg = typeof e === 'string' ? e : (e?.message || String(e));
      if (errorMsg.includes('Aguardando autenticação')) {
        setIsSyncing(false);
        promptAsync(); // Abre navegador
        return;
      }
      setIsSyncing(false);
      Alert.alert('Erro', errorMsg);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#181818" />
      
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.menuButton} onPress={() => setSidebarOpen(!sidebarOpen)}>
          <Text style={styles.iconText}>☰</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.headerTitleContainer} onPress={handleRename} disabled={!activeFile}>
          <Text style={styles.title}>{activeFile ? activeFile.split('/').pop()?.replace('.md', '') : 'GugaNotes'}</Text>
          {activeFile && (
            <Text style={styles.saveStatusText}>
              {saveStatus === 'saving' ? '⏳ Salvando...' : saveStatus === 'saved' ? '✅ Salvo' : '✏️ Tocar para renomear'}
            </Text>
          )}
        </TouchableOpacity>
        <View style={styles.headerRight}>
          {activeFile && isEditing && !activeFile.endsWith('.canvas') && (
            <TouchableOpacity style={styles.iconButton} onPress={insertImage}>
              <Text style={styles.iconText}>🖼️</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.iconButton} onPress={() => setIsEditing(!isEditing)} disabled={!activeFile}>
            <Text style={styles.iconText}>{isEditing ? '👁️' : '✏️'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconButton} onPress={handleSync} disabled={isSyncing}>
            {isSyncing ? <ActivityIndicator color="#68217a" size="small" /> : <Text style={styles.iconText}>☁️</Text>}
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Content Area */}
      <View style={styles.contentArea}>
        
        {/* Sidebar Overlay */}
        {sidebarOpen && (
          <View style={styles.sidebar}>
            <Text style={styles.sidebarTitle}>Vault Local</Text>
            {files.map(file => {
              const parts = file.split('/').filter(Boolean);
              const fileName = parts.pop();
              const folderPath = parts.join(' / ');
              
              return (
                <View key={file} style={styles.fileItemContainer}>
                  <TouchableOpacity style={styles.fileItem} onPress={() => { openFile(file); setSidebarOpen(false); }}>
                    <Text style={[styles.fileText, activeFile === file && styles.fileTextActive]} numberOfLines={1}>
                      📄 {fileName}
                    </Text>
                    {folderPath ? (
                      <Text style={styles.fileFolderPath} numberOfLines={1}>{folderPath}</Text>
                    ) : null}
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => deleteFile(file)} style={styles.deleteButton}>
                    <Text style={styles.deleteButtonText}>🗑️</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
            <TouchableOpacity style={styles.newFileButton} onPress={createNewFile}>
              <Text style={styles.newFileText}>📝 Nova Nota</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.newFileButton, { marginTop: 8 }]} onPress={createNewMap}>
              <Text style={styles.newFileText}>📁 Novo Mapa Mental</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Editor */}
        <ScrollView style={styles.editorContainer}>
          {activeFile ? (
            activeFile.endsWith('.canvas') ? (
              <View style={styles.previewContainer}>
                {parseCanvas(fileContent).nodes.map(node => {
                  if (node.type === 'checklist') {
                    const items = node.data?.checklist || [];
                    return (
                      <View key={node.id} style={styles.canvasNodeCard}>
                        <Text style={styles.canvasNodeTitle}>📋 Checklist</Text>
                        {items.map(item => (
                          <MobileCanvasChecklistItem 
                            key={item.id} 
                            item={item} 
                            toggleItem={() => {
                              const newItems = items.map((i: any) => i.id === item.id ? { ...i, checked: !i.checked } : i);
                              updateCanvasNode(node.id, { checklist: newItems });
                            }}
                            updateItemText={(txt: string) => {
                              const newItems = items.map((i: any) => i.id === item.id ? { ...i, text: txt } : i);
                              updateCanvasNode(node.id, { checklist: newItems });
                            }}
                          />
                        ))}
                      </View>
                    );
                  }

                  if (node.type === 'image') {
                    const srcUrl = node.data?.file || node.data?.url || '';
                    const fileUri = srcUrl.startsWith('/assets/') ? `${fs.getBaseDir()}${srcUrl}` : srcUrl;
                    return (
                      <View key={node.id} style={styles.canvasNodeCard}>
                        <Image source={{ uri: fileUri }} style={{ width: '100%', height: 150, resizeMode: 'cover', borderRadius: 4 }} />
                      </View>
                    );
                  }

                  return (
                    <TouchableOpacity 
                      key={node.id} 
                      style={styles.canvasNodeCard}
                      onPress={() => {
                        if (node.type === 'file' && node.data?.file) {
                          const match = files.find(f => f.endsWith(`/${node.data!.file}`));
                          if (match) openFile(match);
                        }
                      }}
                      activeOpacity={node.type === 'file' ? 0.7 : 1}
                    >
                      {node.type === 'file' && <Text style={styles.canvasNodeTitle}>📄 {node.data?.file}</Text>}
                      {node.type === 'text' && (
                        <MobileCanvasTextNode node={node} updateCanvasNode={updateCanvasNode} />
                      )}
                      {!['file', 'text', 'checklist', 'image'].includes(node.type) && <Text style={styles.canvasNodeText}>[{node.type}]</Text>}
                    </TouchableOpacity>
                  );
                })}
                {parseCanvas(fileContent).nodes.length === 0 && (
                  <Text style={{color: '#555', textAlign: 'center', marginTop: 20}}>Mapa Mental vazio.</Text>
                )}
              </View>
            ) : isEditing ? (
              <TextInput
                style={styles.editorInput}
                multiline
                value={fileContent}
                onChangeText={saveFile}
                placeholder="Comece a escrever..."
                placeholderTextColor="#555"
                textAlignVertical="top"
              />
            ) : (
              <View style={styles.previewContainer}>
                <Markdown
                  onLinkPress={(url) => {
                    if (url.startsWith('wikilink://')) {
                      const linkName = decodeURIComponent(url.replace('wikilink://', ''));
                      const fileExt = linkName.endsWith('.md') ? linkName : `${linkName}.md`;
                      const match = files.find(f => f.endsWith(`/${fileExt}`) || f === `/${fileExt}`);
                      if (match) {
                        openFile(match);
                        setIsEditing(true); // switch back to edit when opening new note (optional)
                      } else {
                        Alert.alert('Não encontrada', `A nota "${linkName}" não existe. Crie-a primeiro.`);
                      }
                      return false; // impede o comportamento padrao
                    }
                    return true;
                  }}
                  style={markdownStyles}
                  rules={markdownRules(fs)}
                >
                  {fileContent.replace(/\[\[(.*?)\]\]/g, '[$1](wikilink://$1)')}
                </Markdown>
              </View>
            )
          ) : (
            <Text style={{color: '#555', textAlign: 'center', marginTop: 50}}>Crie ou selecione uma nota para começar.</Text>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1e1e1e', // obsidian-bg
  },
  header: {
    height: 60,
    backgroundColor: '#181818', // obsidian-sidebar
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  menuButton: {
    padding: 8,
  },
  syncButton: {
    padding: 8,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: 80,
    paddingRight: 10,
  },
  iconButton: {
    padding: 10,
  },
  iconText: {
    color: '#d4d4d4',
    fontSize: 20,
  },
  previewContainer: {
    padding: 16,
    paddingBottom: 40,
  },
  canvasNodeCard: {
    backgroundColor: '#2a2a2a',
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#444',
  },
  canvasNodeTitle: {
    color: '#68217a',
    fontWeight: 'bold',
    fontSize: 16,
  },
  canvasNodeText: {
    color: '#ccc',
    fontSize: 14,
  },
  title: {
    color: '#d4d4d4',
    fontSize: 16,
    fontWeight: 'bold',
  },
  headerTitleContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveStatusText: {
    color: '#aaa',
    fontSize: 10,
    marginTop: 2,
  },
  contentArea: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 250,
    backgroundColor: '#181818',
    zIndex: 10,
    borderRightWidth: 1,
    borderRightColor: '#333',
    padding: 16,
  },
  sidebarTitle: {
    color: '#888',
    textTransform: 'uppercase',
    fontSize: 12,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  fileItemContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  fileItem: {
    flex: 1,
    marginRight: 8,
  },
  deleteButton: {
    padding: 8,
  },
  deleteButtonText: {
    fontSize: 14,
  },
  fileText: {
    color: '#aaa',
    fontSize: 16,
  },
  fileTextActive: {
    color: '#68217a', // obsidian-accent
    fontWeight: 'bold',
  },
  fileFolderPath: {
    color: '#666',
    fontSize: 10,
    marginLeft: 22,
    marginTop: 2,
  },
  newFileButton: {
    marginTop: 20,
    padding: 12,
    backgroundColor: '#333',
    borderRadius: 8,
    alignItems: 'center',
  },
  newFileText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  editorContainer: {
    flex: 1,
    padding: 20,
  },
  editorInput: {
    flex: 1,
    color: '#d4d4d4',
    fontSize: 16,
    lineHeight: 24,
    fontFamily: 'monospace',
  },
});
