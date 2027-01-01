/** TI-3 D1a: what the built server tells the AI for a typed request. Needs `npm run build` first. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'http';
import { getIdToken } from 'firebase/auth';
import { EMULATORS, RunningServer, closeAll, newMember, openApp, startServer } from './qa-support';
import { workoutRequest } from '../src/components/ai/workoutRequest';

const PLAN = {
  name: 'Pull', targetFocus: 'Pull', durationMinutes: 30, rationale: 'r', warmupTip: 'w',
  exercises: [{ exerciseId: 'lat_pulldown', exerciseName: 'Lat Pulldown', sets: 3, repMin: 8, repMax: 10, restSeconds: 90, coachingNote: 'n' }]
};
const FORM = { focus: 'Upper Body Hypertrophy', durationMinutes: 50, equipment: 'Standard Gym' };

describe.skipIf(!EMULATORS)('TI-3 D1a typed requests on the running server', () => {
  let gemini: http.Server;
  let withAI: RunningServer;
  let withoutAI: RunningServer;
  let prompts: string[] = [];
  let answer = JSON.stringify(PLAN);

  beforeAll(async () => {
    gemini = http.createServer(async (req, res) => {
      let raw = '';
      for await (const c of req) raw += c;
      prompts.push(JSON.parse(raw).contents[0].parts[0].text);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: answer }] }, finishReason: 'STOP' }] }));
    });
    await new Promise<void>(r => gemini.listen(0, '127.0.0.1', () => r()));
    withAI = await startServer({ GEMINI_API_KEY: 'qa-not-a-key', GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${(gemini.address() as any).port}` });
    withoutAI = await startServer();
  });
  afterAll(async () => {
    await closeAll();
    await withAI?.stop();
    await withoutAI?.stop();
    gemini.closeAllConnections();
    gemini.close();
  });

  /** A new member each time, because requests are limited per person */
  const ask = async (server: RunningServer, body: any) => {
    prompts = [];
    const app = await openApp();
    const member = await newMember();
    await app.signInQuietly(member.email, member.password);
    const res = await fetch(`${server.url}/api/ai/workout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getIdToken(app.auth.currentUser!)}` },
      body: JSON.stringify({ ...body, context: {} })
    });
    return { status: res.status, plan: (await res.json()) as any };
  };

  it('a chat request reaches the AI in the athlete\'s own words, and is not logged', async () => {
    const request = 'Generate a QAWORDS "leg-free" workout';
    const { status, plan } = await ask(withAI, { ...FORM, request });
    expect(status).toBe(200);
    expect(plan.exercises).toEqual(PLAN.exercises);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain(`own words, as a quoted string: ${JSON.stringify(request)}\n`);
    expect(prompts[0]).toContain('- Target Focus: Upper Body Hypertrophy\n- Duration: 50 minutes\n- Equipment Available: Standard Gym\n');
    expect(withAI.output()).not.toContain('QAWORDS');
  });

  it('the Plan form, a number, an object and blank text add nothing', async () => {
    await ask(withAI, FORM);
    const plain = prompts[0];
    expect(plain).not.toContain('own words');
    for (const request of [5, { a: 1 }, ['x'], null, '   ']) {
      expect((await ask(withAI, { ...FORM, request })).status).toBe(200);
      expect(prompts).toEqual([plain]);
    }
  });

  it('10,000 characters become 500', async () => {
    expect((await ask(withAI, { ...FORM, request: 'z'.repeat(10_000) })).status).toBe(200);
    expect(prompts[0]).toContain(`"${'z'.repeat(500)}"`);
  });

  it('when the AI answers nonsense, the parsed values are used and nothing typed is logged', async () => {
    answer = 'QAWORDS is not JSON';
    try {
      const request = 'Generate a 30 minute leg workout QAWORDS';
      const { status, plan } = await ask(withAI, { ...workoutRequest(request, FORM), request });
      expect(status).toBe(200);
      expect(plan.durationMinutes).toBe(30);
      expect(plan.exercises[0].exerciseId).toBe('barbell_back_squat');
      expect(withAI.output()).toContain('fallback engaged');
      expect(withAI.output()).not.toContain('QAWORDS');
    } finally {
      answer = JSON.stringify(PLAN);
    }
  });

  it('without a key the parsed values are used, whatever the request is', async () => {
    for (const request of ['Generate a 30 minute leg workout', 5, { a: 1 }, 'z'.repeat(10_000)]) {
      const { status, plan } = await ask(withoutAI, { focus: 'Legs', durationMinutes: 30, equipment: 'Standard Gym', request });
      expect(status).toBe(200);
      expect(plan).toMatchObject({ durationMinutes: 30 });
      expect(plan.exercises[0].exerciseId).toBe('barbell_back_squat');
    }
    const { plan } = await ask(withoutAI, { focus: 'Triceps', durationMinutes: 45, equipment: 'Standard Gym' });
    expect(plan.exercises.map((e: any) => e.exerciseId)).toContain('overhead_cable_triceps_extension');
  });
});
