export interface CanvasNodeData {
  text?: string;
  file?: string;
  url?: string;
  label?: string; // fallback if needed
  checklist?: { id: string; text: string; checked: boolean }[];
}

export interface CanvasNode {
  id: string;
  type: 'text' | 'file' | 'group' | 'link' | 'image' | 'checklist';
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  data?: CanvasNodeData;
}

export interface CanvasEdge {
  id: string;
  fromNode: string;
  fromSide?: 'top' | 'right' | 'bottom' | 'left';
  toNode: string;
  toSide?: 'top' | 'right' | 'bottom' | 'left';
  color?: string;
  label?: string;
}

export interface CanvasData {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

/**
 * Cria um canvas vazio padrão.
 */
export function createEmptyCanvas(): CanvasData {
  return {
    nodes: [],
    edges: [],
  };
}

/**
 * Faz parse seguro de uma string json de canvas
 */
export function parseCanvas(json: string): CanvasData {
  try {
    const data = JSON.parse(json);
    return {
      nodes: Array.isArray(data.nodes) ? data.nodes : [],
      edges: Array.isArray(data.edges) ? data.edges : [],
    };
  } catch (e) {
    return createEmptyCanvas();
  }
}
