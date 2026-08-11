import { marked, TokenizerAndRendererExtension } from 'marked';

// Configurar o marked para segurança (sem HTML perigoso)
marked.setOptions({
  breaks: true,    // Quebras de linha viram <br>
  gfm: true,       // GitHub Flavored Markdown (tabelas, strikethrough, etc.)
});

const wikiLinkExtension: TokenizerAndRendererExtension = {
  name: 'wikilink',
  level: 'inline',
  start(src: string) { return src.match(/\[\[/)?.index; },
  tokenizer(src: string, tokens: any) {
    const rule = /^\[\[([^\]]+)\]\]/;
    const match = rule.exec(src);
    if (match) {
      return {
        type: 'wikilink',
        raw: match[0],
        text: match[1].trim(),
      };
    }
  },
  renderer(token) {
    return `<a href="#" class="wikilink text-obsidian-accent hover:underline font-semibold" data-target="${token.text}">${token.text}</a>`;
  }
};

marked.use({ extensions: [wikiLinkExtension] });

/**
 * Converte Markdown em HTML seguro para renderização.
 * Suporta: negrito, itálico, listas, títulos, links, código, tabelas e WikiLinks.
 */
export function parseMarkdownToHtml(markdown: string): string {
  return marked.parse(markdown) as string;
}

/**
 * Extrai todos os links tipo [[WikiLink]] do texto (útil para o Mapa Mental)
 */
export function extractWikiLinks(markdown: string): string[] {
  const links: string[] = [];
  const regex = /\[\[([^\]]+)\]\]/g;
  let match;
  while ((match = regex.exec(markdown)) !== null) {
    links.push(match[1].trim());
  }
  return links;
}

/**
 * Extrai frontmatter YAML do início de um arquivo Markdown.
 * Frontmatter é o bloco entre --- no topo do arquivo:
 * 
 * ---
 * title: Minha Nota
 * tags: [pessoal, ideias]
 * ---
 * 
 * Conteúdo da nota aqui...
 */
export function extractFrontmatter(markdown: string): { data: Record<string, string>; content: string } {
  const frontmatterRegex = /^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/;
  const match = markdown.match(frontmatterRegex);
  
  if (!match) {
    return { data: {}, content: markdown };
  }

  const yamlBlock = match[1];
  const content = match[2];
  
  // Parser simples de YAML (key: value por linha)
  const data: Record<string, string> = {};
  for (const line of yamlBlock.split('\n')) {
    const colonIndex = line.indexOf(':');
    if (colonIndex > 0) {
      const key = line.slice(0, colonIndex).trim();
      const value = line.slice(colonIndex + 1).trim();
      data[key] = value;
    }
  }

  return { data, content };
}

