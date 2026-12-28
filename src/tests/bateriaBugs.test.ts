import { describe, it, expect, vi } from 'vitest';
vi.mock('../services/supabase', () => ({ supabase: {
  auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }), onAuthStateChange: vi.fn() },
  channel: vi.fn(() => ({ on: vi.fn().mockReturnThis(), subscribe: vi.fn() })),
  from: vi.fn(),
}}));
import { deveAvisarNovaMensagem } from '../services/alertasSonoros';
import { isUserOnline, parseTimestampUtcMs } from '../utils/presenceText';
import { estaOnline } from '../services/visibilidade';
import { ordenarMensagens, contarNaoLidas, normalizarCreatedAtLeitura, ordenarContatosChat } from '../services/chat';
import { saudacaoPorHorario } from '../utils/saudacao';
import { extrairBundleAtual, deveRecarregar } from '../services/atualizacaoApp';
import { __definirOffsetRelogioParaTeste, agoraRealMs, clampFuturoMs, horaExibicaoMs, sincronizarRelogioServidor } from '../utils/relogio';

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
  it('relogio do aparelho adiantado: clamp usa hora do servidor, nao Date.now()', async () => {
    // Reproduz 28/12: hora real 15:18 -03, aparelho +30min (15:48),
    // mensagem gravada 15:48. Clamp local exibia 15:48; servidor limita.
    const real = Date.UTC(2026, 11, 28, 18, 18);
    const futuro = real + 30 * 60000;
    const fetchFalso = async () => ({ headers: { get: (h: string) => h.toLowerCase() === 'date' ? new Date(real).toUTCString() : null } }) as any;
    const t0 = Date.now();
    await sincronizarRelogioServidor(fetchFalso, true);
    // offset = servidor - aparelho (aparelho de teste ~hora real: offset ~ real-t0)
    expect(Math.abs(agoraRealMs() - real)).toBeLessThan(5000);
    expect(clampFuturoMs(futuro)).toBeLessThanOrEqual(real + 5000);
    expect(horaExibicaoMs(futuro)).toBe('15:18');
    expect(normalizarCreatedAtLeitura(futuro)).toBeLessThanOrEqual(real + 5000);
    const ord = ordenarMensagens([
      { id: 'dois', createdAt: futuro },
      { id: 'beijo', createdAt: real - 13 * 60000 },
    ] as any);
    expect(ord.map(m => m.id)).toEqual(['beijo', 'dois']);
    expect(Math.max(...ord.map(m => m.createdAt))).toBeLessThanOrEqual(real + 5000);
    __definirOffsetRelogioParaTeste(0);
    expect(t0).toBeGreaterThan(0);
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
  it('lista chat cronologica decrescente independente de nao lida, badge mantido', () => {
    // Reteste 28/12: nao lida 15:05 acima da lida 15:48. lastMessageTime
    // da 15:48 e o instante com clamp (leitura ~15:02); ordenar por ele
    // fixava a nao lida no topo. Ordem e pelo instante original.
    const t1505 = Date.UTC(2026, 11, 28, 18, 5);
    const t1548 = Date.UTC(2026, 11, 28, 18, 48);
    const contatos = [
      { id: 'beijo', lastMessageTime: t1505, lastMessageOriginalTime: t1505, unread: 1 },
      { id: 'dois', lastMessageTime: t1505 - 3 * 60000, lastMessageOriginalTime: t1548, unread: 0 },
      { id: 'velha', lastMessageTime: t1505 - 3600000, lastMessageOriginalTime: t1505 - 3600000, unread: 5 },
    ];
    const ord = ordenarContatosChat(contatos);
    expect(ord.map(c => c.id)).toEqual(['dois', 'beijo', 'velha']);
    // Badge nao some nem muda com a ordenacao.
    expect(ord.find(c => c.id === 'beijo')?.unread).toBe(1);
    expect(ord.find(c => c.id === 'velha')?.unread).toBe(5);
    // Nao lida mais recente continua no topo pelo horario, nao pelo badge.
    const ord2 = ordenarContatosChat([
      { id: 'lida', lastMessageTime: t1505, unread: 0 },
      { id: 'naolida', lastMessageTime: t1548, unread: 2 },
    ]);
    expect(ord2.map(c => c.id)).toEqual(['naolida', 'lida']);
  });
  it('ordem lista: ontem 15:48 abaixo de hoje 15:05 e rotulo mostra o dia', () => {
    // Falha apos e0f8ea9: lista exibia so HH:MM, entao conversa de ontem
    // 15:48 abaixo da nao lida de hoje 15:05 parecia fora de ordem.
    const agora = Date.UTC(2026, 11, 28, 18, 30); // 28/12 15:30 -03
    const hoje1505 = Date.UTC(2026, 11, 28, 18, 5);
    const ontem1548 = Date.UTC(2026, 11, 27, 18, 48);
    const ord = ordenarContatosChat([
      { id: 'dois', lastMessageTime: ontem1548, lastMessageOriginalTime: ontem1548, unread: 0 },
      { id: 'beijo', lastMessageTime: hoje1505, lastMessageOriginalTime: hoje1505, unread: 1 },
    ], agora);
    expect(ord.map(c => c.id)).toEqual(['beijo', 'dois']);
    expect(horaExibicaoMs(hoje1505, agora)).toBe('15:05');
    expect(horaExibicaoMs(ontem1548, agora)).toBe('ontem 15:48');
    expect(horaExibicaoMs(Date.UTC(2026, 11, 20, 18, 48), agora)).toBe('20/12 15:48');
    // Carimbo futuro nao fixa acima de mensagem posterior a agora:
    // chave clampada empata em agora e o desempate e estavel.
    const futuro = agora + 18 * 60000;
    const ord2 = ordenarContatosChat([
      { id: 'futuro', lastMessageTime: agora, lastMessageOriginalTime: futuro, unread: 0 },
      { id: 'agora', lastMessageTime: agora, lastMessageOriginalTime: agora, unread: 0 },
    ], agora);
    expect(ord2.map(c => c.id)).toEqual(['futuro', 'agora']);
    expect(horaExibicaoMs(futuro, agora)).toBe('15:30');
  });
});
