import { describe, expect, it } from 'vitest';
import { workoutRequest } from '../src/components/ai/workoutRequest';

const form = { focus: 'Upper Body Hypertrophy', durationMinutes: 50, equipment: 'Standard Gym' };
/** Everything a message asks for goes through a form with values no message below asks for */
const other = { focus: 'FORM', durationMinutes: 77, equipment: 'FORM' };
const focus = (text: string) => workoutRequest(`Generate ${text}`, other)!.focus;
const minutes = (text: string) => workoutRequest(`Generate ${text}`, other)!.durationMinutes;
const equipment = (text: string) => workoutRequest(`Generate ${text}`, other)!.equipment;

describe('TI-3 F14 what a message to the coach asks for', () => {
  it.each([
    ['Generate a 30 minute leg workout', 'Legs', 30, 'Standard Gym'],
    ['Generate a chest and triceps workout, 1 hour', 'Chest and triceps', 60, 'Standard Gym'],
    ['Generate a back workout with dumbbells only', 'Back', 50, 'Dumbbells Only'],
    ['Generate a 20 min full body workout at home', 'Full body', 20, 'Home & Bodyweight'],
    ['Generate a workout for me', 'Upper Body Hypertrophy', 50, 'Standard Gym']
  ])('F14a %s', (text, focus, durationMinutes, equipment) => {
    const before = { ...form };
    expect(workoutRequest(text, form)).toEqual({ focus, durationMinutes, equipment });
    expect(form).toEqual(before);
  });

  it('F14c only the messages that created a workout before do so now', () => {
    for (const text of ['What should I train today?', 'I want a 30 minute leg workout', 'Adjust duration to 45 mins', '']) {
      expect(workoutRequest(text, form), text).toBeNull();
    }
    for (const text of ['GENERATE one', 'Create workout', 'my workout for today please']) {
      expect(workoutRequest(text, form), text).toEqual(form);
    }
  });

  it.each([
    ['a LEG day', 'Legs'],
    ['back, biceps and abs', 'Back, biceps and core'],
    ['push pull legs', 'Push, pull and legs'],
    ['a lower back workout', 'Lower back'],
    ['pecs, chest and delts', 'Chest and shoulders'],
    ['total-body training', 'Full body'],
    ['forearms and calves', 'Forearms and calves'],
    ['a workout, I am back at the gym', 'FORM'],
    ["a workout, I'm back", 'FORM'],
    ['a workout to get back into shape', 'FORM'],
    ['something with push-ups and pull-ups', 'FORM'],
    ['a workout to push me', 'FORM'],
    ['a charming scored workout', 'FORM'],
    ['chest, no legs', 'Chest'],
    ['no legs, chest and back', 'Chest and back'],
    ['a workout with no legs, arms or core', 'FORM'],
    ['a full body workout without arms', 'Full body'],
    ['a workout for back but not chest', 'Back'],
    ['upper body except shoulders and arms', 'Upper body'],
    ['upper body, skip my chest', 'Upper body'],
    ["a workout, don't skip legs", 'Legs'],
    ["back, I don't want to train legs", 'Back'],
    ['a chest workout, my legs are sore', 'Chest'],
    ['chest, legs are still a bit sore', 'Chest'],
    ['chest and my legs are tired', 'Chest'],
    ['a workout, my legs, back and arms are sore', 'FORM'],
    ['a chest workout, I hurt my lower back', 'Chest'],
    ['a workout for sore legs and a strong core', 'Core'],
    ["I'm tired, a short leg workout", 'Legs']
  ])('focus: %s', (text, expected) => expect(focus(text)).toBe(expected));

  // Round 2: a body part counts only when it is clearly asked for
  it.each([
    // QA's and the reviewer's wordings
    ['Generate a workout, everything but legs', 'FORM'],
    ["Generate a workout that isn't legs", 'FORM'],
    ['Generate a workout. I trained chest yesterday', 'FORM'],
    ['I did legs yesterday, generate a back workout', 'Back'],
    ['Generate a workout to get my strength back', 'FORM'],
    ['Generate a workout for me and my friend back home', 'FORM'],
    ['Generate a workout for a bad shoulder', 'FORM'],
    ['Generate a workout, keep it light on the shoulders', 'FORM'],
    ['I have a bad back, generate an arm workout', 'Arms'],
    ['generate a workout that avoids back', 'FORM'],
    // More of the same kinds
    ['Generate a workout with nothing but legs', 'Legs'],
    ['Generate anything but arms', 'FORM'],
    ['Generate a workout, legs are off limits', 'FORM'],
    ["Generate a chest workout, I can't train legs", 'Chest'],
    ['Generate legs instead of chest', 'Legs'],
    ['Generate a workout, not just legs', 'FORM'],
    ['I trained legs, chest and back. Generate a workout', 'FORM'],
    ['Generate a leg workout because I did chest yesterday', 'Legs'],
    ['I did chest yesterday so generate a leg workout', 'Legs'],
    ['I did chest yesterday and want legs, generate it', 'Legs'],
    ["Generate a workout after yesterday's leg day", 'FORM'],
    ["I've just hit chest, generate a back session", 'Back'],
    ['Tomorrow is leg day, generate a push workout', 'Push'],
    ['Generate a leg workout for tomorrow', 'Legs'],
    ['Generate a workout, I have big arms', 'FORM'],
    ['Generate a workout, my shoulder is injured', 'FORM'],
    ["I'm back and ready, generate a workout", 'FORM'],
    ['Generate a routine to bring my old shape back, please', 'FORM'],
    ['Generate a workout with back to back sets', 'FORM'],
    ['Generate an upper body workout, my legs need rest', 'Upper body'],
    ['Generate a workout, give my legs a rest', 'FORM'],
    ['Generate a lower back friendly workout', 'FORM'],
    // Still understood
    ['Generate a workout for my chest and back at home', 'Chest and back'],
    ['Generate a leg workout with 3 minutes rest', 'Legs'],
    ['Generate back', 'Back'],
    ['Generate a 30 min back and biceps session', 'Back and biceps'],
    ['Generate chest + back', 'Chest and back'],
    ['Generate a workout: legs and glutes, 40 min', 'Legs and glutes'],
    ['Generate a workout. Focus on my back', 'Back'],
    ['Generate a leg workout with no warm-up', 'Legs'],
    ['Generate no more than 30 minutes of legs', 'Legs'],
    ['Generate a no equipment leg workout', 'Legs'],
    ['Generate a workout for today, chest', 'Chest']
  ])('B2 focus: %s', (text, expected) => expect(workoutRequest(text, other)!.focus).toBe(expected));

  it.each([
    ['generate a workout with zero leg exercises', 'FORM'],
    ['generate a leg-free workout', 'FORM'],
    ['I hate leg day. generate a workout', 'FORM'],
    ['generate a workout, please omit shoulders', 'FORM'],
    ['generate a workout that protects my lower back', 'FORM'],
    ['Generate a barbell-free leg workout', 'Legs'],
    ['generate a workout for runners with strong legs', 'FORM'],
    ['generate a workout I can do lying on my back', 'FORM'],
    ['generate a 1.5h back and shoulders workout', 'Back and shoulders'],
    ['Please generate a back-focused workout', 'Back'],
    ['Generate a workout, skipping arms, focusing on back', 'Back'],
    ['generate a workout, hit my core harder than last time', 'Core']
  ])('D1b focus: %s', (text, expected) => expect(workoutRequest(text, other)!.focus).toBe(expected));

  it('D1b a barbell-free workout does not ask for the full gym, and 1.5h is 90 minutes', () => {
    expect(equipment('a barbell-free leg workout')).toBe('FORM');
    expect(minutes('a 1.5h back and shoulders workout')).toBe(90);
  });

  it.each([
    ['Generate a leg workout 45m', 45],
    ['Generate a workout, 1h 15m', 75],
    ['Generate a workout with 100m sprints', 77],
    ['Generate a workout where I run 100m', 77],
    ['Yesterday I did 90 minutes. Generate a workout', 77]
  ])('B2 minutes: %s', (text, expected) => expect(workoutRequest(text, other)!.durationMinutes).toBe(expected));

  it('B2 equipment used another time is not asked for', () => {
    expect(equipment('a workout, I trained at home yesterday')).toBe('FORM');
  });

  it.each([
    ['a 30-min workout', 30],
    ['45 mins of legs', 45],
    ['45min', 45],
    ['1 hour', 60],
    ['1-hour legs', 60],
    ['legs, I have an hour', 60],
    ['1.5 hours', 90],
    ['1 h 15 min', 75],
    ['1h15', 75],
    ['1 hour and 10 minutes', 70],
    ['a leg workout of 1 h 15 min', 75],
    ['a workout of an hour', 60],
    ['three quarters of an hour', 77],
    ['half an hour', 30],
    ['an hour and a half', 90],
    ['30\u201345 minutes', 45],
    ['a workout with 10 min rest', 77],
    ['a 10 minute warm-up and 40 minutes of legs', 40],
    ['10 minutes of light cardio', 77],
    ['1 hour 3 sets', 60],
    ['5 minutes', 77],
    ['4 hours', 77],
    ['300 minutes', 77],
    ['3 sets of 12', 77]
  ])('minutes: %s', (text, expected) => expect(minutes(text)).toBe(expected));

  it.each([
    ['legs with a barbell and dumbbells', 'Standard Gym'],
    ['legs in a full gym', 'Standard Gym'],
    ["legs, I'm at the gym", 'Standard Gym'],
    ['legs with dumbbells at home', 'Dumbbells Only'],
    ['legs with dumbbells, no machines or cables', 'Dumbbells Only'],
    ['legs, no barbells, dumbbells only', 'Dumbbells Only'],
    ["legs with dumbbells, I don't have a barbell", 'Dumbbells Only'],
    ['a bodyweight workout', 'Home & Bodyweight'],
    ['legs with no equipment', 'Home & Bodyweight'],
    ['legs without any equipment', 'Home & Bodyweight'],
    ['legs in my hotel room', 'Home & Bodyweight'],
    ['legs with resistance bands', 'Home & Bodyweight'],
    ['legs in my home gym', 'FORM'],
    ['legs, no machines', 'FORM']
  ])('equipment: %s', (text, expected) => expect(equipment(text)).toBe(expected));

  it('reads a very long message quickly', () => {
    const start = Date.now();
    workoutRequest(`generate ${'my legs, back and arms or '.repeat(4000)}`, form);
    workoutRequest(`generate ${'no the my any '.repeat(4000)}`, form);
    expect(Date.now() - start).toBeLessThan(3000);
  });
});
