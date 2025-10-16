import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class BillingService {
  api = (window as any).env?.API_BASE_URL || 'http://localhost:4242'; // optional runtime override

  async post<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(`${this.api}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error((await res.json()).message || 'Request failed');
    return res.json();
  }

  async get<T>(path: string, params?: Record<string, string>): Promise<T> {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    const res = await fetch(`${this.api}${path}${qs}`);
    if (!res.ok) throw new Error((await res.json()).message || 'Request failed');
    return res.json();
  }
}
