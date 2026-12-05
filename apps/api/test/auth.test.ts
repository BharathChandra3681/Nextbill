import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import { generateSync } from 'otplib';
import type { FastifyInstance } from 'fastify';
import { makeApp, resetDb, TestClient, TEST_EMAIL, TEST_PASSWORD } from './helpers';

let app: FastifyInstance;
beforeAll(async () => {
  app = await makeApp();
});
afterAll(async () => app.close());
beforeEach(resetDb);

describe('health and setup', () => {
  it('reports health without login', async () => {
    const c = new TestClient(app);
    const r = await c.get('/api/health');
    expect(r.statusCode).toBe(200);
    expect(r.json().ok).toBe(true);
  });

  it('requires a session for normal routes', async () => {
    const c = new TestClient(app);
    expect((await c.get('/api/settings/company')).statusCode).toBe(401);
  });

  it('allows /api/setup/user only while no user exists', async () => {
    const c = new TestClient(app);
    expect((await c.get('/api/setup/status')).json()).toEqual({ needsUser: true });
    const r = await c.post('/api/setup/user', {
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      confirm: TEST_PASSWORD,
    });
    expect(r.statusCode).toBe(200);
    const me = (await c.get('/api/auth/me')).json();
    expect(me.user.email).toBe(TEST_EMAIL);
    expect(me.setupComplete).toBe(true); // the company profile is built in
    const again = await new TestClient(app).post('/api/setup/user', {
      email: 'x@example.com',
      password: TEST_PASSWORD,
      confirm: TEST_PASSWORD,
    });
    expect(again.statusCode).toBe(403);
  });

  it('rejects short passwords with a field error', async () => {
    const r = await new TestClient(app).post('/api/setup/user', {
      email: TEST_EMAIL,
      password: 'short',
      confirm: 'short',
    });
    expect(r.statusCode).toBe(400);
    expect(r.json().fields.password).toMatch(/12/);
  });

  it('rejects mutations without the CSRF header', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: TEST_EMAIL, password: 'x' },
    });
    expect(r.statusCode).toBe(403);
  });
});

describe('login', () => {
  beforeEach(async () => {
    await new TestClient(app).post('/api/setup/user', {
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      confirm: TEST_PASSWORD,
    });
  });

  it('logs in and out', async () => {
    const c = new TestClient(app);
    const r = await c.post('/api/auth/login', { email: TEST_EMAIL, password: TEST_PASSWORD });
    expect(r.statusCode).toBe(200);
    expect(r.headers['set-cookie']).toMatch(/HttpOnly/i);
    expect(r.headers['set-cookie']).toMatch(/SameSite=Strict/i);
    expect((await c.get('/api/settings/company')).statusCode).toBe(200);
    await c.post('/api/auth/logout');
    expect((await c.get('/api/settings/company')).statusCode).toBe(401);
  });

  it('locks the account for 15 minutes after 5 wrong passwords', async () => {
    const c = new TestClient(app);
    for (let i = 0; i < 4; i++) {
      expect(
        (await c.post('/api/auth/login', { email: TEST_EMAIL, password: 'wrong password!!' })).statusCode,
      ).toBe(401);
    }
    expect(
      (await c.post('/api/auth/login', { email: TEST_EMAIL, password: 'wrong password!!' })).statusCode,
    ).toBe(423);
    const locked = await c.post('/api/auth/login', { email: TEST_EMAIL, password: TEST_PASSWORD });
    expect(locked.statusCode).toBe(423);
    expect(locked.json().error).toMatch(/15 minutes/);
  });

  it('requires the TOTP code when 2FA is on, and accepts a recovery code once', async () => {
    const c = new TestClient(app);
    await c.post('/api/auth/login', { email: TEST_EMAIL, password: TEST_PASSWORD });
    const { secret } = (await c.post('/api/auth/totp/setup')).json();
    const enable = await c.post('/api/auth/totp/enable', { code: generateSync({ secret }) });
    expect(enable.statusCode).toBe(200);
    const { recoveryCodes } = enable.json();
    expect(recoveryCodes).toHaveLength(10);

    const c2 = new TestClient(app);
    const step1 = await c2.post('/api/auth/login', { email: TEST_EMAIL, password: TEST_PASSWORD });
    expect(step1.json()).toEqual({ totpRequired: true });
    expect((await c2.get('/api/settings/company')).statusCode).toBe(401);
    expect(
      (await c2.post('/api/auth/login', { email: TEST_EMAIL, password: TEST_PASSWORD, code: '000000' }))
        .statusCode,
    ).toBe(401);
    const ok = await c2.post('/api/auth/login', {
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      code: generateSync({ secret }),
    });
    expect(ok.statusCode).toBe(200);

    const c3 = new TestClient(app);
    expect(
      (
        await c3.post('/api/auth/login', {
          email: TEST_EMAIL,
          password: TEST_PASSWORD,
          code: recoveryCodes[0],
        })
      ).statusCode,
    ).toBe(200);
    const c4 = new TestClient(app);
    expect(
      (
        await c4.post('/api/auth/login', {
          email: TEST_EMAIL,
          password: TEST_PASSWORD,
          code: recoveryCodes[0],
        })
      ).statusCode,
    ).toBe(401);
  });
});
