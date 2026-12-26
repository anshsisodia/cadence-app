import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { app } from '../src/index.js';
import { prisma } from '../src/lib/prisma.js';

const TEST_EMAIL = `cadence-test-${Date.now()}@example.com`;
const TEST_PASSWORD = 'StrongTestPassword123!';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@cadence.local';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'AdminChangeMe123!';

describe('Cadence API integration tests', () => {
  let userId = '';
  let accessToken = '';
  let refreshToken = '';
  let createdMistakeId = '';
  let conversationId = '';

  afterAll(async () => {
    if (userId) {
      await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it('GET /api/v1/health pings PostgreSQL and returns safe integration flags', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db).toBe('ok');
    expect(res.body.integrations).toBeDefined();
    expect(typeof res.body.integrations.openaiChat.configured).toBe('boolean');
  });

  it('GET /api/v1/integrations/status exposes capability flags with zero secrets', async () => {
    const res = await request(app).get('/api/v1/integrations/status');
    expect(res.status).toBe(200);
    const bodyStr = JSON.stringify(res.body);
    expect(bodyStr).not.toContain('sk-');
    expect(res.body.integrations.azurePronunciation).toBeDefined();
  });

  it('registers, logs in, refreshes token, and returns /auth/me', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      fullName: 'Cadence Test Learner',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.accessToken).toBeTruthy();
    expect(reg.body.refreshToken).toBeTruthy();
    expect(reg.body.user.email).toBe(TEST_EMAIL);
    expect(reg.body.user.passwordHash).toBeUndefined();
    userId = reg.body.user.id;

    const login = await request(app).post('/api/v1/auth/login').send({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
    });
    expect(login.status).toBe(200);
    accessToken = login.body.accessToken;
    refreshToken = login.body.refreshToken;

    const refreshed = await request(app).post('/api/v1/auth/refresh').send({ refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.accessToken).toBeTruthy();
    accessToken = refreshed.body.accessToken;
    refreshToken = refreshed.body.refreshToken;

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(TEST_EMAIL);
    expect(me.body.profile.fullName).toBe('Cadence Test Learner');
    expect(me.body.subscription.planTier).toBe('FREE');
  });

  it('saves onboarding steps, runs initial assessment, and generates learning plan', async () => {
    const step = await request(app)
      .post('/api/v1/onboarding/step')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        step: 3,
        objectives: ['Speaking Fluency', 'Job Interviews'],
        currentLevel: 'B1',
        dailyTargetMinutes: 20,
      });
    expect(step.status).toBe(200);
    expect(step.body.goals).toHaveLength(2);

    const assess = await request(app)
      .post('/api/v1/onboarding/assessment')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        transcript: 'I am working here since three years and I want to improve my confidence.',
        durationSeconds: 12,
      });
    expect(assess.status).toBe(201);
    expect(assess.body.report.pronunciationScore).toBeNull();
    expect(assess.body.assessment.phoneticAvailable).toBe(false);

    const complete = await request(app)
      .post('/api/v1/onboarding/complete')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(complete.status).toBe(200);
    expect(complete.body.profile.onboardingCompleted).toBe(true);
    expect(complete.body.learningPlan.isActive).toBe(true);
  });

  it('analyzes speaking session, persists mistakes, and toggles mastered state', async () => {
    const analyze = await request(app)
      .post('/api/v1/speaking/analyze')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        transcript: 'I am working here since three years. Um, let us discuss about the launch.',
        durationSeconds: 15,
        sessionType: 'FREE_PRACTICE',
        topic: 'Career Check-in',
      });
    expect(analyze.status).toBe(201);
    expect(analyze.body.assessment.pronunciationScore).toBeNull();
    expect(analyze.body.assessment.pronunciationStatus).toBe('PROVIDER_NOT_CONFIGURED');
    expect(analyze.body.mistakes.length).toBeGreaterThanOrEqual(1);
    createdMistakeId = analyze.body.mistakes[0].id;

    const list = await request(app)
      .get('/api/v1/mistakes?savedForRevision=true')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body.mistakes.some((m: { id: string }) => m.id === createdMistakeId)).toBe(true);

    const patched = await request(app)
      .patch(`/api/v1/mistakes/${createdMistakeId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ isMastered: true, incrementPractice: true });
    expect(patched.status).toBe(200);
    expect(patched.body.mistake.isMastered).toBe(true);
    expect(patched.body.mistake.practiceCount).toBe(1);
  });

  it('honestly returns null phonetic scores for pronunciation attempts when Azure is unset', async () => {
    const res = await request(app)
      .post('/api/v1/pronunciation/attempt')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        targetText: 'I would appreciate a quick update.',
        recognizedText: 'I would appreciate a quick update',
        attemptType: 'SENTENCE',
      });
    expect(res.status).toBe(201);
    expect(res.body.phonetic.available).toBe(false);
    expect(res.body.phonetic.pronunciationScore).toBeNull();
    expect(res.body.scoreType).toBe('transcript_match_only');
    expect(res.body.attempt.phoneticAvailable).toBe(false);
  });

  it('returns 503 INTEGRATION_NOT_CONFIGURED for AI tutor reply when OPENAI_API_KEY is unset (zero fake AI reply)', async () => {
    const conv = await request(app)
      .post('/api/v1/tutor/conversations')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Coffee Chat Practice',
        topic: 'Daily small talk',
        mode: 'TEXT',
        difficulty: 'BEGINNER',
      });
    expect(conv.status).toBe(201);
    conversationId = conv.body.conversation.id;

    const msg = await request(app)
      .post(`/api/v1/tutor/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ content: 'Hi! Can we practice talking about my weekend?' });

    if (!process.env.OPENAI_API_KEY?.trim()) {
      expect(msg.status).toBe(503);
      expect(msg.body.error.code).toBe('INTEGRATION_NOT_CONFIGURED');

      // User message must still be preserved in conversation history
      const detail = await request(app)
        .get(`/api/v1/tutor/conversations/${conversationId}`)
        .set('Authorization', `Bearer ${accessToken}`);
      expect(detail.status).toBe(200);
      expect(detail.body.conversation.messages).toHaveLength(1);
      expect(detail.body.conversation.messages[0].role).toBe('USER');
    }
  });

  it('returns 503 INTEGRATION_NOT_CONFIGURED for billing checkout when payments are unset (no hardcoded success)', async () => {
    const plans = await request(app).get('/api/v1/billing/plans');
    expect(plans.status).toBe(200);
    expect(plans.body.plans).toHaveLength(2);

    const checkout = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ interval: 'MONTHLY' });

    if (plans.body.freeAccessMode) {
      expect(checkout.status).toBe(400);
      expect(checkout.body.error.code).toBe('FREE_ACCESS_MODE');
    } else if (!plans.body.paymentConfigured) {
      expect(checkout.status).toBe(503);
      expect(checkout.body.error.code).toBe('INTEGRATION_NOT_CONFIGURED');
    }
  });

  it('enforces admin RBAC: rejects USER with 403 and allows ADMIN with 200', async () => {
    const forbidden = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.accessToken;

    const overview = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.totals.users).toBeGreaterThanOrEqual(2);
    expect(overview.body.totals.totalCourses).toBeGreaterThanOrEqual(1);
    expect(overview.body.totals.revenueByCurrency).toBeDefined();
    expect(typeof overview.body.totals.revenueByCurrency).toBe('object');

    const selfDemote = await request(app)
      .patch(`/api/v1/admin/users/${adminLogin.body.user.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'USER' });
    expect(selfDemote.status).toBe(400);
    expect(selfDemote.body.error.code).toBe('CANNOT_DEMOTE_SELF');
  });

  it('serves dashboard, courses, roleplays, IELTS prompts, analytics, and gamification', async () => {
    const [dash, courses, roleplays, ielts, analytics, gamification] = await Promise.all([
      request(app).get('/api/v1/dashboard').set('Authorization', `Bearer ${accessToken}`),
      request(app).get('/api/v1/learn/courses').set('Authorization', `Bearer ${accessToken}`),
      request(app).get('/api/v1/practice/roleplays').set('Authorization', `Bearer ${accessToken}`),
      request(app).get('/api/v1/practice/ielts/prompts').set('Authorization', `Bearer ${accessToken}`),
      request(app).get('/api/v1/progress/analytics').set('Authorization', `Bearer ${accessToken}`),
      request(app).get('/api/v1/progress/gamification').set('Authorization', `Bearer ${accessToken}`),
    ]);

    expect(dash.status).toBe(200);
    expect(dash.body.weeklyProgress).toHaveLength(7);

    expect(courses.status).toBe(200);
    expect(courses.body.courses.length).toBeGreaterThan(0);

    expect(roleplays.status).toBe(200);
    expect(roleplays.body.scenarios.length).toBeGreaterThanOrEqual(13);

    expect(ielts.status).toBe(200);
    expect(ielts.body.disclaimer.toLowerCase()).toContain('not official');

    expect(analytics.status).toBe(200);
    expect(analytics.body.averages.pronunciation).toBeNull();

    expect(gamification.status).toBe(200);
    expect(gamification.body.dailyChallenges).toHaveLength(3);
  });
});
