import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processMeeting, checkBackendHealth } from '../services/api';

describe('API Client Service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('processMeeting makes POST request and returns JSON response', async () => {
    const mockResponse = {
      meetingId: 'test-123',
      title: 'Sprint Planning',
      tasks: [],
    };

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const payload = { meeting: { title: 'Sprint Planning' } };
    const result = await processMeeting(payload);

    expect(global.fetch).toHaveBeenCalledWith('/api/meetings/process', expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }));
    expect(result).toEqual(mockResponse);
  });

  it('processMeeting throws error when response is not ok', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: 'meeting.transcript is required' }),
    });

    await expect(processMeeting({})).rejects.toThrow('meeting.transcript is required');
  });

  it('checkBackendHealth returns health data on success', async () => {
    const mockHealth = { status: 'ok', nodeEnv: 'development' };
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => mockHealth,
    });

    const result = await checkBackendHealth();
    expect(result).toEqual(mockHealth);
  });

  it('checkBackendHealth catches network error gracefully', async () => {
    global.fetch = vi.fn().mockRejectedValueOnce(new Error('Connection refused'));

    const result = await checkBackendHealth();
    expect(result).toEqual({
      status: 'offline',
      error: 'Connection refused',
    });
  });
});
