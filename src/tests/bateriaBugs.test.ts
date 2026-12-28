import { describe, it, expect, vi } from 'vitest';
vi.mock('../services/supabase', () => ({ supabase: {
  auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }), onAuthStateChange: vi.fn() },
  channel: vi.fn(() => ({ on: vi.fn().mockReturnThis(), subscribe: vi.fn() })),
  from: vi.fn(),
}}));
import { deveAvisarNovaMensagem } from '../services/alertasSonoros';
import { isUserOnline, parseTimestampUtcMs } from '../utils/presenceText';
import { estaOnline } from '../services/visibilidade';
import { ordenarMensagens, contarNaoLidas, normalizarCreatedAtLeitura } from '../services/chat';
import { saudacaoPorHorario } from '../utils/saudacao';
import { extrairBundleAtual, deveRecarregar } from '../services/atualizacaoApp';

describe('bateria bugs', () => {
  it('toast nova mensagem nao vaza deslogado nem para outra conta', () => {
    const linha = { sender_id: 'a', receiver_id: 'b' };
    expect(deveAvisarNovaMensagem(null, linha)).toBe(false);
    expect(deveAvisarNovaMensagem('c', linha)).toBe(false);
    expect(deveAvisarNovaMensagem('a', linha)).toBe(false);
    expect(deveAvisarNovaMensagem('b', linha)).toBe(true);
  });
  it('online consistente: flag sem presenca recente nao basta, em nenhuma regra', () => {
    const velho = new Date(Date.now() - 60 * 60000).toISOString();
    const novo = new Date(Date.now() - 60000).toISOString();
    expect(isUserOnline({ is_online: true, last_seen: velho })).toBe(false);
    expect(estaOnline({ is_online: true, last_seen: velho })).toBe(false);
    expect(isUserOnline({ is_online: true, last_seen: velho, online_at: novo })).toBe(true);
    expect(estaOnline({ is_online: false, last_seen: novo })).toBe(false);
  });
  it('timestamp sem fuso e UTC e ordenacao/dedupe estavel', () => {
    expect(parseTimestampUtcMs('2026-12-28 15:00:00')).toBe(Date.UTC(2026, 11, 28, 15));
    const msgs = [
      { id: '2', createdAt: 200, to: 'me', status: 'sent' },
      { id: '1', createdAt: 100, to: 'me', status: 'sent' },
      { id: '2', createdAt: 200, to: 'me', status: 'read' },
    ];
    expect(ordenarMensagens(msgs).map(m => m.id)).toEqual(['1', '2']);
    expect(contarNaoLidas(msgs, 'me')).toBe(1);
  });
  it('saudacao por horario local', () => {
    expect(saudacaoPorHorario(new Date(2026, 0, 1, 8))).toBe('Bom dia');
    expect(saudacaoPorHorario(new Date(2026, 0, 1, 15))).toBe('Boa tarde');
    expect(saudacaoPorHorario(new Date(2026, 0, 1, 21))).toBe('Boa noite');
    expect(saudacaoPorHorario(new Date(2026, 0, 1, 2))).toBe('Boa noite');
  });
  it('residual: timestamp futuro nao exibe nem ordena alem de agora', () => {
    const agora = Date.UTC(2026, 11, 28, 18, 18); // 15:18 -03
    const futuro = agora + 30 * 60000; // 15:48 exibido no reteste
    expect(normalizarCreatedAtLeitura(futuro, agora)).toBe(agora);
    expect(normalizarCreatedAtLeitura(agora - 60000, agora)).toBe(agora - 60000);
    const msgs = [
      { id: 'f2', createdAt: futuro + 60000 },
      { id: 'r', createdAt: agora - 60000 },
      { id: 'f1', createdAt: futuro },
    ];
    const ord = ordenarMensagens(msgs as any, agora);
    expect(ord.map(m => m.id)).toEqual(['r', 'f1', 'f2']);
    expect(Math.max(...ord.map(m => m.createdAt))).toBe(agora);
  });
  it('sessao aberta detecta bundle novo e recarrega uma vez', () => {
    const html = '<script type="module" crossorigin src="/assets/index-Bnu-aa10.js"></script>';
    expect(extrairBundleAtual(html)).toBe('assets/index-Bnu-aa10.js');
    expect(extrairBundleAtual('<html></html>')).toBeNull();
    expect(deveRecarregar('assets/index-velho.js', 'assets/index-Bnu-aa10.js', null)).toBe(true);
    expect(deveRecarregar('assets/index-Bnu-aa10.js', 'assets/index-Bnu-aa10.js', null)).toBe(false);
    expect(deveRecarregar('assets/index-velho.js', 'assets/index-Bnu-aa10.js', 'assets/index-Bnu-aa10.js')).toBe(false);
    expect(deveRecarregar(null, 'assets/index-Bnu-aa10.js', null)).toBe(false);
  });
});
