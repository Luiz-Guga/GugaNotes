# GugaNotes 📝

O **GugaNotes** é um aplicativo de anotações poderoso, de código aberto e focado em privacidade, que combina a flexibilidade da edição em Markdown com a liberdade visual dos Mapas Mentais (Canvas). Projetado para funcionar perfeitamente de forma *Offline-First*, ele salva seus dados localmente e oferece uma sincronização inteligente e nativa com o **Google Drive** para que você possa acessar seu "Cofre" (Vault) de qualquer dispositivo.

Inspirado em ferramentas como Obsidian e Notion, mas focado na simplicidade, leveza e em oferecer uma sincronização em nuvem 100% gratuita sem configurações de servidores complexas.

---

## 🎯 Objetivo da Plataforma

Criar um ecossistema de gestão de conhecimento pessoal onde o usuário seja verdadeiramente dono dos seus dados. No GugaNotes, não há banco de dados na nuvem da empresa controlando seus arquivos; tudo fica salvo em formato de texto limpo (`.md`) no seu próprio dispositivo e na sua própria conta do Google Drive. 

**Funcionalidades Principais:**
- 📝 **Editor Markdown Avançado**: Suporte para formatação rica, *wikilinks* `[[Nota]]`, checkboxes dinâmicas e inserção de imagens.
- 🎨 **Canvas (Mapas Mentais)**: Organize suas ideias visualmente! Conecte notas, textos, imagens e listas de tarefas em um quadro infinito com suporte a *drag and drop*.
- ☁️ **Sincronização com Google Drive**: Sincronização inteligente com resolução de conflitos, sem limites artificiais.
- 📱 **Multiplataforma**: Construído com **Tauri** (para Desktop ultraleve) e **Expo/React Native** (para Mobile).

---

## 🚀 Como Começar (Tutorial Básico)

1. **Seu Cofre (Vault)**: Assim que abrir o aplicativo, uma pasta chamada `GugaNotes_Vault` será criada na sua pasta de Documentos do sistema.
2. **Criando Notas**: Na barra lateral, clique no ícone 📄 para criar uma nota. Você pode usar pastas digitando `Pasta/NomeDaNota`.
3. **Usando o Canvas**: Clique no ícone 📁 para criar um Mapa Mental. Um editor visual se abrirá. Pressione no botão inferior para adicionar textos, imagens ou arrastar outras notas para o mapa. Dê um *duplo-clique* nos cartões para editá-los.
4. **Sincronizando**: Clique no botão ☁️ **Sync com Drive**. Seu navegador irá abrir para você fazer login no Google. Após aceitar, suas notas serão enviadas e baixadas automaticamente!

---

## 🛠️ Pré-requisitos Gerais

Para rodar o projeto localmente ou compilá-lo, você precisará de:
- **Node.js** (versão 18 ou superior)
- **npm** (ou yarn/pnpm)

Dependendo de qual versão (Desktop ou Mobile) você deseja rodar, siga os passos abaixo.

---

## 💻 Instalação: Desktop (Windows e Linux)

A versão para computadores é desenvolvida utilizando **Tauri** (Rust + React).

**Pré-requisitos Extras para Desktop:**
- **Rust**: Instale através do [rustup.rs](https://rustup.rs/).
- Dependências do sistema (Apenas Linux): `sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libssl-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev` (para Ubuntu/Debian).

**Passo a Passo:**

1. Clone o repositório:
   ```bash
   git clone https://github.com/SEU-USUARIO/GugaNotes.git
   cd GugaNotes
   ```

2. Instale as dependências na raiz do projeto (Monorepo):
   ```bash
   npm install
   ```

3. Compile o pacote núcleo (essencial antes de rodar qualquer app):
   ```bash
   cd packages/core
   npm run build
   cd ../..
   ```

4. Rode o aplicativo Desktop em modo desenvolvedor:
   ```bash
   cd apps/desktop
   npm run tauri dev
   ```

5. *(Opcional)* Para gerar o executável final (`.exe` no Windows ou `.AppImage`/`.deb` no Linux):
   ```bash
   npm run tauri build
   ```

---

## 📱 Instalação: Mobile (Android)

A versão Mobile é desenvolvida utilizando **React Native** (através do **Expo**).

**Pré-requisitos Extras para Android:**
- [Expo Go](https://expo.dev/client) instalado no seu celular Android.
- (Para Emulador) Android Studio configurado com um dispositivo virtual (AVD).

**Passo a Passo:**

1. Clone o repositório e instale as dependências (se ainda não fez):
   ```bash
   git clone https://github.com/SEU-USUARIO/GugaNotes.git
   cd GugaNotes
   npm install
   ```

2. Compile o pacote núcleo:
   ```bash
   cd packages/core
   npm run build
   cd ../..
   ```

3. Inicie o servidor do Expo:
   ```bash
   cd apps/mobile
   npx expo start
   ```

4. **Rodando no Celular**: O terminal exibirá um *QR Code*. Abra o aplicativo **Expo Go** no seu Android e escaneie o código. O aplicativo será compilado e abrirá instantaneamente.
5. **Rodando no Emulador**: Com o emulador Android aberto, pressione a tecla `a` no terminal onde o Expo está rodando.

---

## 📂 Estrutura do Projeto (Monorepo)

- `/packages/core`: Coração da lógica do GugaNotes (Algoritmos de Sincronização, Parsers de Markdown/Canvas).
- `/apps/desktop`: Interface para computadores usando React + Tauri + TailwindCSS.
- `/apps/mobile`: Interface mobile nativa utilizando Expo + React Native.

---

> Desenvolvido com dedicação para melhorar sua produtividade! 🚀
