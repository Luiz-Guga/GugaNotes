import { useEffect, useCallback, useState, ChangeEvent, useRef } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  addEdge,
  Connection,
  Edge,
  Node,
  NodeTypes,
  Panel,
  ReactFlowProvider,
  useReactFlow,
  Handle,
  Position,
  NodeResizer,
  NodeToolbar
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { CanvasData, parseCanvas, parseMarkdownToHtml } from '@guganotes/core';
import DOMPurify from 'dompurify';

interface CanvasEditorProps {
  content: string;
  onSave: (content: string) => void;
  openFile: (path: string) => void;
  files?: string[];
  saveImageFile?: (file: File) => Promise<string>;
  saveImageFromPath?: (path: string) => Promise<string>;
  readBinaryFile?: (path: string) => Promise<Uint8Array>;
}

import { Type, ListTodo, Image as ImageIcon, FileText, Trash2, Plus } from 'lucide-react';

const COLORS = ['#181818', '#2d2d2d', '#68217a', '#1e3a8a', '#065f46', '#7f1d1d'];

function ColorPicker({ id, selected }: { id: string; selected: boolean }) {
  const { updateNodeData, getNodes } = useReactFlow();
  const node = getNodes().find(n => n.id === id);
  return (
    <NodeToolbar isVisible={selected}>
      <div className="flex gap-1 bg-black/80 p-1 rounded-md border border-white/20">
        {COLORS.map(color => (
          <button
            key={color}
            onClick={() => updateNodeData(id, { color })}
            className={`w-5 h-5 rounded-full border-2 ${node?.data?.color === color ? 'border-white' : 'border-transparent'}`}
            style={{ backgroundColor: color }}
          />
        ))}
      </div>
    </NodeToolbar>
  );
}

const CustomHandles = ({ selected }: { selected?: boolean }) => (
  <>
    <Handle type="target" position={Position.Top} className={`w-3 h-3 bg-obsidian-accent border-2 border-[#1e1e1e] transition-opacity ${selected ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} />
    <Handle type="source" position={Position.Bottom} className={`w-3 h-3 bg-obsidian-accent border-2 border-[#1e1e1e] transition-opacity ${selected ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} />
    <Handle type="target" position={Position.Left} id="left" className={`w-3 h-3 bg-obsidian-accent border-2 border-[#1e1e1e] transition-opacity ${selected ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} />
    <Handle type="source" position={Position.Right} id="right" className={`w-3 h-3 bg-obsidian-accent border-2 border-[#1e1e1e] transition-opacity ${selected ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} />
  </>
);

function MarkdownPreview({ text, readBinaryFile }: { text: string, readBinaryFile?: any }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current || !readBinaryFile) return;
    const images = containerRef.current.querySelectorAll('img');
    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      const src = img.getAttribute('src');
      if (src && src.startsWith('/assets/') && !img.dataset.loaded) {
        readBinaryFile(src)
          .then((bytes: Uint8Array) => {
            const blob = new Blob([bytes]);
            img.src = URL.createObjectURL(blob);
            img.dataset.loaded = 'true';
          })
          .catch(console.error);
      }
    }
  }, [text, readBinaryFile]);

  return (
    <div 
      ref={containerRef}
      className="w-full h-full overflow-y-auto prose prose-invert prose-sm prose-p:my-1 prose-img:m-1 prose-img:rounded-md max-w-none break-words"
      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(parseMarkdownToHtml(text)) }}
    />
  );
}

// Custom Nodes
const TextNode = ({ id, data, selected }: any) => {
  const { updateNodeData } = useReactFlow();
  const [isEditing, setIsEditing] = useState(false);
  const text = data.text || '';

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    updateNodeData(id, { text: e.target.value });
  };

  return (
    <>
      <NodeResizer color="#68217a" isVisible={selected} minWidth={150} minHeight={80} />
      <ColorPicker id={id} selected={selected} />
      <div 
        style={{ backgroundColor: data.color || '#181818' }}
        className="border border-white/10 rounded p-4 text-white shadow-lg w-full h-full flex flex-col overflow-hidden"
        onDoubleClick={() => setIsEditing(true)}
      >
        {isEditing ? (
          <textarea 
            autoFocus
            className="w-full h-full bg-transparent border-none outline-none resize-none text-sm"
            value={text}
            onChange={handleChange}
            onBlur={() => setIsEditing(false)}
            placeholder="Digite algo..."
          />
        ) : (
          <div className="flex-1 w-full h-full cursor-text overflow-hidden">
            {text ? (
              <MarkdownPreview text={text} readBinaryFile={data.readBinaryFile} />
            ) : (
              <div className="text-white/30 text-sm italic">Duplo clique para editar...</div>
            )}
          </div>
        )}
      </div>
      <CustomHandles selected={selected} />
    </>
  );
};

function ChecklistItem({ item, updateItemText, toggleItem, readBinaryFile }: any) {
  const [isEditing, setIsEditing] = useState(false);
  
  return (
    <div className="flex items-start gap-2 mb-2">
      <input 
        type="checkbox" 
        checked={item.checked} 
        onChange={() => toggleItem(item.id)}
        className="cursor-pointer shrink-0 mt-1"
      />
      {isEditing ? (
        <textarea
          autoFocus
          value={item.text}
          onChange={(e) => updateItemText(item.id, e.target.value)}
          onBlur={() => setIsEditing(false)}
          className="bg-transparent border border-white/10 rounded outline-none text-sm flex-1 min-w-0 resize-none p-1 min-h-[30px]"
          placeholder="Tarefa..."
        />
      ) : (
        <div 
          className={`flex-1 min-w-0 cursor-text ${item.checked ? 'opacity-40 grayscale line-through' : ''}`}
          onDoubleClick={() => setIsEditing(true)}
        >
          {item.text ? (
            <MarkdownPreview text={item.text} readBinaryFile={readBinaryFile} />
          ) : (
            <div className="text-sm text-white/30 italic">Duplo clique para editar...</div>
          )}
        </div>
      )}
    </div>
  );
}

const ChecklistNode = ({ id, data, selected }: any) => {
  const { updateNodeData } = useReactFlow();
  const items = data.checklist || [];
  const title = data.title || 'Checklist';

  const toggleItem = (itemId: string) => {
    const newItems = items.map((i: any) => i.id === itemId ? { ...i, checked: !i.checked } : i);
    updateNodeData(id, { checklist: newItems });
  };

  const updateItemText = (itemId: string, text: string) => {
    const newItems = items.map((i: any) => i.id === itemId ? { ...i, text } : i);
    updateNodeData(id, { checklist: newItems });
  };

  const addItem = () => {
    const newItems = [...items, { id: Date.now().toString(), text: '', checked: false }];
    updateNodeData(id, { checklist: newItems });
  };

  return (
    <>
      <NodeResizer color="#68217a" isVisible={selected} minWidth={200} minHeight={150} />
      <ColorPicker id={id} selected={selected} />
      <div 
        style={{ backgroundColor: data.color || '#2d2d2d' }}
        className="border border-white/20 rounded p-4 text-white shadow-lg w-full h-full flex flex-col"
      >
        <div className="flex items-center mb-3 border-b border-white/10 pb-2 shrink-0">
          <span className="text-white/50 mr-2">📋</span>
          <input 
            type="text"
            value={title}
            onChange={(e) => updateNodeData(id, { title: e.target.value })}
            className="font-bold text-sm bg-transparent border-none outline-none w-full text-white/90"
            placeholder="Título do Checklist"
          />
        </div>
        <div className="flex-1 overflow-y-auto nodrag">
          {items.map((item: any) => (
            <ChecklistItem key={item.id} item={item} updateItemText={updateItemText} toggleItem={toggleItem} readBinaryFile={data.readBinaryFile} />
          ))}
          <button onClick={addItem} className="mt-2 text-xs text-obsidian-accent hover:underline">+ Adicionar Item</button>
        </div>
      </div>
      <CustomHandles selected={selected} />
    </>
  );
};

const FileNode = ({ id, data, selected }: any) => {
  return (
    <>
      <ColorPicker id={id} selected={selected} />
      <div 
        style={{ backgroundColor: data.color || '#2a2a2a' }}
        className="border border-[#68217a] rounded p-4 text-white min-w-[150px] shadow-lg cursor-pointer hover:brightness-110 transition-colors"
      >
        <div className="text-sm font-bold text-obsidian-accent">📄 {data.file || 'Arquivo'}</div>
      </div>
      <CustomHandles selected={selected} />
    </>
  );
};

const ImageNode = ({ id, data, selected }: any) => {
  const [blobUrl, setBlobUrl] = useState<string>('');

  useEffect(() => {
    let srcUrl = data.file || data.url || '';
    if (srcUrl.startsWith('/assets/') && data.readBinaryFile) {
      data.readBinaryFile(srcUrl)
        .then((bytes: Uint8Array) => {
          const blob = new Blob([bytes]);
          setBlobUrl(URL.createObjectURL(blob));
        })
        .catch(console.error);
    } else {
      setBlobUrl(srcUrl);
    }
    
    return () => {
      if (blobUrl && blobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [data.file, data.url, data.readBinaryFile]);

  return (
    <>
      <NodeResizer color="#68217a" isVisible={selected} minWidth={100} minHeight={100} keepAspectRatio />
      <div className="bg-transparent border border-[#333] rounded p-1 shadow-lg w-full h-full flex items-center justify-center">
        {blobUrl ? (
          <img src={blobUrl} alt="Canvas Image" className="w-full h-full object-contain rounded pointer-events-none" />
        ) : (
          <div className="text-white/30 text-xs">Carregando...</div>
        )}
      </div>
      <CustomHandles selected={selected} />
    </>
  );
};

const nodeTypes: NodeTypes = {
  text: TextNode,
  file: FileNode,
  image: ImageNode,
  checklist: ChecklistNode,
};

function CanvasEditorInner({ content, onSave, openFile, files = [], saveImageFile, saveImageFromPath, readBinaryFile }: CanvasEditorProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedExistingFile, setSelectedExistingFile] = useState('');
  const lastLoadedContent = useRef<string>('');
  const lastSavedData = useRef<string>('');
  const { getNodes, getEdges } = useReactFlow();

  useEffect(() => {
    if (content === lastLoadedContent.current) return;
    lastLoadedContent.current = content;

    const data = parseCanvas(content);
    
    // Convert CanvasNode to React Flow Node
    const rfNodes: Node[] = data.nodes.map(n => ({
      id: n.id,
      type: n.type,
      position: { x: n.x, y: n.y },
      data: { ...n.data, color: n.color, readBinaryFile } as Record<string, unknown>,
      style: { width: n.width || 250, height: n.height || 250 },
    }));
    
    // Convert CanvasEdge to React Flow Edge
    const rfEdges: Edge[] = data.edges.map(e => ({
      id: e.id,
      source: e.fromNode,
      target: e.toNode,
      sourceHandle: e.fromSide,
      targetHandle: e.toSide,
    }));

    setNodes(rfNodes);
    setEdges(rfEdges);
  }, [content, setNodes, setEdges, readBinaryFile]);

  // Salva toda vez que tem alguma mudanca no flow (arrastar, editar)
  const saveFlow = useCallback(() => {
    const currentNodes = getNodes();
    const currentEdges = getEdges();
    
    const canvasData: CanvasData = {
      nodes: currentNodes.map(n => ({
        id: n.id,
        type: n.type as any,
        x: n.position.x,
        y: n.position.y,
        width: n.width ?? n.measured?.width ?? 250,
        height: n.height ?? n.measured?.height ?? 250,
        color: n.data?.color as string | undefined,
        data: (() => {
          const { readBinaryFile: _, color: __, ...cleanData } = (n.data || {}) as any;
          return cleanData;
        })(),
      })),
      edges: currentEdges.map(e => ({
        id: e.id,
        fromNode: e.source,
        toNode: e.target,
        fromSide: e.sourceHandle as any,
        toSide: e.targetHandle as any,
      })),
    };
    
    const stringified = JSON.stringify(canvasData, null, 2);
    if (stringified === lastSavedData.current) return;
    
    lastSavedData.current = stringified;
    lastLoadedContent.current = stringified; // mark as ours to prevent re-render loop
    onSave(stringified);
  }, [onSave, getNodes, getEdges]);

  // Handle generic state updates continuously but debounced
  useEffect(() => {
    if (nodes.length === 0) return;
    const timeout = setTimeout(() => {
      saveFlow();
    }, 1500);
    return () => clearTimeout(timeout);
  }, [nodes, edges, saveFlow]);

  const onConnect = useCallback(
    (params: Connection | Edge) => {
      setEdges((eds) => addEdge(params, eds));
    },
    [setEdges],
  );

  const handleNodesChange = useCallback((changes: any) => {
    onNodesChange(changes);
  }, [onNodesChange]);



  const onNodeClick = useCallback((_event: any, node: Node) => {
    if (node.type === 'file' && node.data?.file) {
      openFile(node.data.file as string);
    }
  }, [openFile]);

  const deleteSelected = useCallback(() => {
    setNodes((nds) => nds.filter((n) => !n.selected));
    setEdges((eds) => eds.filter((e) => !e.selected));
  }, [setNodes, setEdges]);

  const addTextNode = () => {
    const newNode: Node = {
      id: `node-${Date.now()}`,
      type: 'text',
      position: { x: 100, y: 100 },
      data: { text: '' },
    };
    setNodes((nds) => [...nds, newNode]);
  };

  const addChecklistNode = () => {
    const newNode: Node = {
      id: `node-${Date.now()}`,
      type: 'checklist',
      position: { x: 150, y: 150 },
      data: { checklist: [{ id: '1', text: 'Primeira tarefa', checked: false }] },
    };
    setNodes((nds) => [...nds, newNode]);
  };

  const addImageNode = async () => {
    if (!saveImageFromPath) return;
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const selected = await open({
        multiple: false,
        filters: [{ name: 'Images', extensions: ['png', 'jpeg', 'jpg', 'gif', 'webp'] }]
      });
      if (selected && typeof selected === 'string') {
        const filePath = await saveImageFromPath(selected);
        const newNode: Node = {
          id: `node-${Date.now()}`,
          type: 'image',
          position: { x: 200, y: 150 },
          data: { file: filePath, readBinaryFile },
        };
        setNodes((nds) => [...nds, newNode]);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const addFileNode = () => {
    if (!selectedExistingFile) {
      const nome = prompt("Nome da nota nova:");
      if (!nome) return;
      const finalName = nome.endsWith('.md') || nome.endsWith('.canvas') ? nome : `${nome}.md`;
      createFileNode(finalName);
    } else {
      createFileNode(selectedExistingFile);
    }
  };

  const createFileNode = (filename: string) => {
    const newNode: Node = {
      id: `node-${Date.now()}`,
      type: 'file',
      position: { x: 200, y: 200 },
      data: { file: filename },
    };
    setNodes((nds) => [...nds, newNode]);
    setSelectedExistingFile('');
  };

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const onDrop = useCallback(async (event: React.DragEvent) => {
    event.preventDefault();
    const dropFiles = event.dataTransfer.files;
    if (dropFiles.length > 0) {
      const file = dropFiles[0];
      const name = file.name.toLowerCase();
      const isImage = file.type.startsWith('image/') || name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.gif') || name.endsWith('.webp');
      const type = isImage ? 'image' : 'file';
      
      let filePath = file.name;
      if (type === 'image' && saveImageFile) {
        try {
          filePath = await saveImageFile(file);
        } catch (err) {
          console.error("Erro ao salvar imagem", err);
        }
      }

      const newNode: Node = {
        id: `node-${Date.now()}`,
        type,
        position: { x: event.clientX - 250, y: event.clientY - 100 }, // rough offset
        data: { file: filePath, readBinaryFile },
      };
      setNodes((nds) => [...nds, newNode]);
    }
  }, [setNodes, saveImageFile]);

  return (
    <div style={{ width: '100%', height: '100%' }} onDragOver={onDragOver} onDrop={onDrop}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={handleNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={onNodeClick}
        nodeTypes={nodeTypes}
        fitView
        className="bg-[#1e1e1e]" // obsidian-bg
      >
        <Panel position="bottom-center" className="mb-6 bg-[#1a1a1a]/95 backdrop-blur-xl p-2 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.6)] border border-white/10 flex gap-1 items-center flex-wrap max-w-3xl">
          <button onClick={addTextNode} className="p-2 hover:bg-white/10 rounded-xl text-white/80 hover:text-white text-[11px] font-semibold flex flex-col items-center gap-1 w-16 transition-colors" title="Adicionar Texto">
            <Type size={20} /> Texto
          </button>
          <button onClick={addChecklistNode} className="p-2 hover:bg-white/10 rounded-xl text-white/80 hover:text-white text-[11px] font-semibold flex flex-col items-center gap-1 w-16 transition-colors" title="Adicionar Checklist">
            <ListTodo size={20} /> Tarefas
          </button>
          <button onClick={addImageNode} className="p-2 hover:bg-white/10 rounded-xl text-white/80 hover:text-white text-[11px] font-semibold flex flex-col items-center gap-1 w-16 transition-colors" title="Adicionar Imagem">
            <ImageIcon size={20} /> Imagem
          </button>
          
          <div className="h-10 w-[1px] bg-white/10 mx-2"></div>
          
          <div className="flex items-center gap-2 px-2 bg-black/20 p-2 rounded-xl border border-white/5">
            <select 
              className="bg-[#2d2d2d] border border-white/10 text-white rounded-lg p-1.5 text-xs outline-none min-w-[140px] cursor-pointer hover:border-white/30 transition-colors focus:border-obsidian-accent focus:ring-1 focus:ring-obsidian-accent"
              style={{ colorScheme: 'dark' }}
              value={selectedExistingFile}
              onChange={e => setSelectedExistingFile(e.target.value)}
            >
              <option value="">-- Nova Nota --</option>
              {files.filter(f => f.endsWith('.md')).map(f => (
                <option key={f} value={f}>{f.replace('/', '')}</option>
              ))}
            </select>
            <button onClick={addFileNode} className="p-1.5 px-3 hover:brightness-110 bg-obsidian-accent rounded-lg text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-lg" title={selectedExistingFile ? 'Inserir Nota Selecionada no Mapa' : 'Criar e Inserir Nova Nota'}>
              {selectedExistingFile ? <FileText size={14} /> : <Plus size={14} />}
              {selectedExistingFile ? 'Inserir' : 'Criar'}
            </button>
          </div>

          <div className="h-10 w-[1px] bg-white/10 mx-2"></div>

          <button onClick={deleteSelected} className="p-2 hover:bg-red-500/20 text-red-400/80 hover:text-red-400 rounded-xl text-[11px] font-semibold flex flex-col items-center gap-1 w-16 transition-colors" title="Deletar Itens Selecionados">
            <Trash2 size={20} /> Deletar
          </button>
        </Panel>
        <Controls className="bg-obsidian-sidebar fill-white text-black" />
        <MiniMap 
          nodeColor={(node) => {
            if (node.type === 'file') return '#68217a';
            if (node.type === 'checklist') return '#4a7a21';
            return '#444';
          }}
          maskColor="rgba(0,0,0,0.5)"
          style={{ backgroundColor: '#181818' }}
        />
        <Background color="#333" gap={16} />
      </ReactFlow>
    </div>
  );
}

export function CanvasEditor(props: CanvasEditorProps) {
  return (
    <ReactFlowProvider>
      <CanvasEditorInner {...props} />
    </ReactFlowProvider>
  );
}
