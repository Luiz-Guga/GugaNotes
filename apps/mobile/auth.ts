import { AuthProvider } from '@guganotes/core';
import AsyncStorage from '@react-native-async-storage/async-storage';

export class MobileAuthProvider implements AuthProvider {
  private accessToken: string | null = null;
  private tokenExpiresAt: number = 0;

  private isTokenExpired(): boolean {
    return Date.now() >= (this.tokenExpiresAt - 60_000);
  }

  async getAccessToken(): Promise<string | null> {
    // Restaurar do armazenamento persistente se não temos em memória
    if (!this.accessToken) {
      this.accessToken = await AsyncStorage.getItem('gdrive_token');
      const expiresAt = await AsyncStorage.getItem('gdrive_token_expires_at');
      this.tokenExpiresAt = expiresAt ? Number(expiresAt) : 0;
    }

    // Se expirou, limpar
    if (this.accessToken && this.isTokenExpired()) {
      console.warn('Token do Google expirou. Necessário novo login.');
      await this.logout();
      return null;
    }

    return this.accessToken;
  }

  async login(): Promise<string> {
    if (this.accessToken && !this.isTokenExpired()) return this.accessToken;
    throw new Error('Aguardando autenticação na interface (Expo AuthSession).');
  }

  async logout(): Promise<void> {
    this.accessToken = null;
    this.tokenExpiresAt = 0;
    await AsyncStorage.removeItem('gdrive_token');
    await AsyncStorage.removeItem('gdrive_token_expires_at');
  }

  async setToken(token: string, expiresInSeconds: number = 3600) {
    this.accessToken = token;
    this.tokenExpiresAt = Date.now() + (expiresInSeconds * 1000);
    await AsyncStorage.setItem('gdrive_token', token);
    await AsyncStorage.setItem('gdrive_token_expires_at', String(this.tokenExpiresAt));
  }
}

