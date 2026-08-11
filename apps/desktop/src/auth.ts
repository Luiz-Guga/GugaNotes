import { AuthProvider, GUGANOTES_CONFIG } from '@guganotes/core';
import { openUrl } from '@tauri-apps/plugin-opener';

const REDIRECT_URI = 'http://localhost:1420';

export class DesktopAuthProvider implements AuthProvider {
  private accessToken: string | null = null;
  private tokenExpiresAt: number = 0; // Timestamp em ms de quando o token expira

  private isTokenExpired(): boolean {
    // Token expirou se passamos do timestamp salvo (com margem de 60s)
    return Date.now() >= (this.tokenExpiresAt - 60_000);
  }

  async getAccessToken(): Promise<string | null> {
    // Tenta restaurar do localStorage se não temos em memória
    if (!this.accessToken) {
      this.accessToken = localStorage.getItem('gdrive_token');
      this.tokenExpiresAt = Number(localStorage.getItem('gdrive_token_expires_at') || '0');
    }
    
    // Se o token expirou, limpar e retornar null para forçar novo login
    if (this.accessToken && this.isTokenExpired()) {
      console.warn('Token do Google expirou. Necessário novo login.');
      this.accessToken = null;
      this.tokenExpiresAt = 0;
      localStorage.removeItem('gdrive_token');
      localStorage.removeItem('gdrive_token_expires_at');
      return null;
    }
    
    return this.accessToken;
  }

  async login(): Promise<string> {
    // Se já temos um token válido, retornamos
    if (this.accessToken && !this.isTokenExpired()) return this.accessToken;

    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${GUGANOTES_CONFIG.GOOGLE_CLIENT_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&response_type=token&scope=${encodeURIComponent(GUGANOTES_CONFIG.GOOGLE_DRIVE_SCOPE)}`;
    
    // Abrir o navegador padrão do usuário
    await openUrl(authUrl);

    // Lança erro para que a UI mostre o campo de colar a URL
    throw new Error('Aguardando autenticação no navegador...');
  }

  async logout(): Promise<void> {
    this.accessToken = null;
    this.tokenExpiresAt = 0;
    localStorage.removeItem('gdrive_token');
    localStorage.removeItem('gdrive_token_expires_at');
  }

  // Método auxiliar chamado pelo App.tsx quando o redirect acontece
  setTokenFromUrl(url: string) {
    const tokenMatch = url.match(/access_token=([^&]+)/);
    const expiresInMatch = url.match(/expires_in=([^&]+)/);
    
    if (tokenMatch) {
      const token = tokenMatch[1];
      const expiresIn = expiresInMatch ? expiresInMatch[1] : '3600';
      
      this.accessToken = token;
      // Calcular timestamp absoluto de expiração
      const expiresInMs = parseInt(expiresIn) * 1000;
      this.tokenExpiresAt = Date.now() + expiresInMs;
      
      localStorage.setItem('gdrive_token', token);
      localStorage.setItem('gdrive_token_expires_at', String(this.tokenExpiresAt));
      
      // Limpa a URL para não deixar o token exposto
      window.history.replaceState({}, document.title, '/');
    }
  }
}

