import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import crypto from 'crypto';

vi.mock('../config/env.js', () => ({
  config: { PAGBANK_TOKEN: 'pagbank-test-token', PREMIUM_PRICE_CENTS: 990 },
  getBackendAvailability: () => true
}));

const mockVerifyPayment = vi.fn();
vi.mock('../services/pagbank.js', () => ({
  verifyPayment: (...args: any[]) => mockVerifyPayment(...args)
}));

const mockRpc = vi.fn();
const mockSelect = vi.fn();
const mockEq = vi.fn();
const mockSingle = vi.fn();

vi.mock('../config/supabase.js', () => ({
  getAdminSupabase: () => ({
    rpc: (...args: any[]) => mockRpc(...args),
    from: (table: string) => {
      if (table === 'payment_transactions') {
        return { select: mockSelect };
      }
      return {};
    }
  })
}));

describe('Webhook Tests', () => {
  let consoleLogSpy: any;
  let consoleErrorSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyPayment.mockResolvedValue(null);
    mockSingle.mockResolvedValue({ data: null, error: { message: 'not found' } });
    mockRpc.mockResolvedValue({ data: false, error: null });
    mockSelect.mockReturnValue({ eq: mockEq });
    mockEq.mockReturnValue({ eq: mockEq, single: mockSingle });
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleLogSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });

  function getSignature(body: string) {
    return crypto.createHash('sha256').update(`pagbank-test-token-${body}`).digest('hex');
  }

  it('assinatura válida é aceita e webhook PAID válido chama process_payment uma vez', async () => {
    const bodyObj = { id: 'order_123', reference_id: 'libido-premium_user1_local1' };
    const rawBody = JSON.stringify(bodyObj);
    const signature = getSignature(rawBody);
    mockVerifyPayment.mockResolvedValue({
      id: 'order_123',
      reference_id: 'libido-premium_user1_local1',
      charges: [{ status: 'PAID', amount: { value: 990 } }]
    });
    mockSingle.mockResolvedValue({ data: { amount: 9.90, status: 'WAITING' }, error: null });
    mockRpc.mockResolvedValue({ data: true, error: null });
    const res = await request(app)
      .post('/api/webhook/pagbank')
      .set('x-authenticity-token', signature)
      .set('Content-Type', 'application/json')
      .send(rawBody);
    expect(res.status).toBe(200);
    expect(mockVerifyPayment).toHaveBeenCalledWith('order_123');
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith('process_payment', {
      p_user_id: 'user1',
      p_payment_id: 'order_123',
      p_provider: 'pagbank',
      p_status: 'PAID',
      p_amount: 9.90
    });
  });

  it('assinatura inválida não ativa sem reconsulta PagBank', async () => {
    const rawBody = JSON.stringify({ id: 'order_123' });
    const res = await request(app)
      .post('/api/webhook/pagbank')
      .set('x-authenticity-token', 'invalid_signature')
      .set('Content-Type', 'application/json')
      .send(rawBody);
    expect(res.status).toBe(200);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('raw body diferente não ativa sem transação válida', async () => {
    const bodyObj = { id: 'order_123' };
    const rawBody = JSON.stringify(bodyObj);
    const signature = getSignature(rawBody);
    const changedRawBody = JSON.stringify({ id: 'order_123', extra: true });
    const res = await request(app)
      .post('/api/webhook/pagbank')
      .set('x-authenticity-token', signature)
      .set('Content-Type', 'application/json')
      .send(changedRawBody);
    expect(res.status).toBe(200);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('webhook WAITING não ativa Premium', async () => {
    const bodyObj = { id: 'order_waiting' };
    const rawBody = JSON.stringify(bodyObj);
    const signature = getSignature(rawBody);
    mockVerifyPayment.mockResolvedValue({
      id: 'order_waiting',
      reference_id: 'libido-premium_user1_local1',
      charges: [{ status: 'WAITING', amount: { value: 990 } }]
    });
    const res = await request(app)
      .post('/api/webhook/pagbank')
      .set('x-authenticity-token', signature)
      .set('Content-Type', 'application/json')
      .send(rawBody);
    expect(res.status).toBe(200);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('webhook PAID com valor diferente da transacao não ativa Premium', async () => {
    const bodyObj = { id: 'order_diff_val' };
    const rawBody = JSON.stringify(bodyObj);
    const signature = getSignature(rawBody);
    mockVerifyPayment.mockResolvedValue({
      id: 'order_diff_val',
      reference_id: 'libido-premium_user1_local1',
      charges: [{ status: 'PAID', amount: { value: 1000 } }]
    });
    mockSingle.mockResolvedValue({ data: { amount: 9.90, status: 'WAITING' }, error: null });
    const res = await request(app)
      .post('/api/webhook/pagbank')
      .set('x-authenticity-token', signature)
      .set('Content-Type', 'application/json')
      .send(rawBody);
    expect(res.status).toBe(200);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('webhook PAID sem transação registrada não ativa Premium', async () => {
    const bodyObj = { id: 'order_sem_tx' };
    const rawBody = JSON.stringify(bodyObj);
    const signature = getSignature(rawBody);
    mockVerifyPayment.mockResolvedValue({
      id: 'order_sem_tx',
      reference_id: 'libido-premium_user1_local1',
      charges: [{ status: 'PAID', amount: { value: 990 } }]
    });
    mockSingle.mockResolvedValue({ data: null, error: { message: 'not found' } });
    const res = await request(app)
      .post('/api/webhook/pagbank')
      .set('x-authenticity-token', signature)
      .set('Content-Type', 'application/json')
      .send(rawBody);
    expect(res.status).toBe(200);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('webhook duplicado não duplica ativação', async () => {
    const bodyObj = { id: 'order_dupe' };
    const rawBody = JSON.stringify(bodyObj);
    const signature = getSignature(rawBody);
    mockVerifyPayment.mockResolvedValue({
      id: 'order_dupe',
      reference_id: 'libido-premium_user1_local1',
      charges: [{ status: 'PAID', amount: { value: 990 } }]
    });
    mockSingle.mockResolvedValue({ data: { amount: 9.90, status: 'WAITING' }, error: null });
    mockRpc.mockResolvedValue({ data: false, error: null });
    const res = await request(app)
      .post('/api/webhook/pagbank')
      .set('x-authenticity-token', signature)
      .set('Content-Type', 'application/json')
      .send(rawBody);
    expect(res.status).toBe(200);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(consoleLogSpy).toHaveBeenCalledWith(expect.stringContaining('ignorado ou duplicado'));
  });

  it('token não aparece em logs, Authorization não aparece em logs, payload completo não aparece em logs', async () => {
    const bodyObj = { id: 'order_log' };
    const rawBody = JSON.stringify(bodyObj);
    const signature = getSignature(rawBody);
    mockVerifyPayment.mockResolvedValue({
      id: 'order_log',
      reference_id: 'libido-premium_user1_local1',
      charges: [{ status: 'PAID', amount: { value: 990 } }]
    });
    mockSingle.mockResolvedValue({ data: { amount: 9.90, status: 'WAITING' }, error: null });
    mockRpc.mockResolvedValue({ data: true, error: null });
    await request(app)
      .post('/api/webhook/pagbank')
      .set('x-authenticity-token', signature)
      .set('Content-Type', 'application/json')
      .send(rawBody);
    const allLogs = consoleLogSpy.mock.calls.flat().join(' ') + ' ' + consoleErrorSpy.mock.calls.flat().join(' ');
    expect(allLogs).not.toContain('pagbank-test-token');
    expect(allLogs).not.toContain(signature);
    expect(allLogs).not.toContain(rawBody);
  });
});
