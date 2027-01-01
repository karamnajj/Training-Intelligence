/**
 * Reads the focus, length and equipment out of a message to the coach.
 *
 * The rule for the focus: a body part counts only when it is clearly what is asked for. Anything
 * ruled out, hurt, already trained or unclear is left out, and the form's focus is used when
 * nothing is left. A neutral plan is better than the opposite of what was typed.
 *
 * The AI also gets the message itself, so these values matter most when there is no AI. Unusual
 * wordings that are misread here are accepted (ticket TI-3, D1).
 */

import { AIMessage, PlanRequest } from '../../types';

export interface WorkoutRequest {
  focus: string;
  durationMinutes: number;
  equipment: string;
}

/** Names, and how people write them. Longer names come first, so "lower back" is not read as "back". */
const FOCUS_WORDS: Array<[name: string, words: string]> = [
  ['full body', '(?:full|total|whole)[ -]?body'],
  ['upper body', 'upper[ -]?body'],
  ['lower body', 'lower[ -]?body'],
  ['upper back', 'upper[ -]?back'],
  ['lower back', 'lower[ -]?back'],
  ['back', 'back'],
  ['push', 'push'],
  ['pull', 'pull'],
  ['legs', 'legs?'],
  ['chest', 'chest|pecs?'],
  ['lats', 'lats?'],
  ['shoulders', 'shoulders?|delts?'],
  ['forearms', 'forearms?'],
  ['arms', 'arms?'],
  ['biceps', 'biceps?'],
  ['triceps', 'triceps?'],
  ['glutes', 'glutes?'],
  ['quads', 'quads?|quadriceps'],
  ['hamstrings', 'hamstrings?'],
  ['calves', 'calves|calf'],
  ['core', 'core|abs']
];
const ANY_FOCUS = FOCUS_WORDS.map(([, words]) => words).join('|');

// "Back" is mostly an ordinary word ("get my strength back", "back home"), so it needs the right
// words on both sides, or a word like "workout" after it.
const BACK_BEFORE = `and|or|a|the|my|for|on|of|with|generate|train|hit|work|do|want|focus|target|only|just|more|mostly|mainly|some|then|minutes?|mins?|hours?|heavy|light|hard|quick|short|good|big|strong|${ANY_FOCUS}`;
const BACK_AFTER = String.raw`and (?!forth|better|ready)|or |only|please|today|tonight|tomorrow|with |for |using |in (?:\d|half|an? hour|under|about)`;
const BACK = String.raw`back(?=[ -](?:workout|day|session|training|exercises?|routine|focus|focused|muscles?)\b)|(?<=(?:^|[;,.:/&-] ?|\d ?[hm] |\b(?:${BACK_BEFORE}) ))back(?=$| ?[;,.!?:/&]| (?:${BACK_AFTER}))|(?<=\b(?:${ANY_FOCUS}) (?:and|&) )back(?= at (?:home|the gym)\b)`;
/** Uses of a word that are not about training that body part */
const NOT_FOLLOWED_BY: Record<string, string> = {
  push: String.raw`(?![ -]?ups?\b| (?:me|my|myself|you|your|us|it|hard|harder|through|past|the|to|for|press)\b)`,
  pull: String.raw`(?![ -]?(?:ups?|downs?)\b| (?:me|my|it|off|together|from|the)\b)`,
  legs: String.raw`(?! up\b)`,
  core: String.raw`(?! (?:lifts?|movements?|compounds?)\b)`
};
const CLEAR_FOCUS = new RegExp(
  String.raw`\b(?:${FOCUS_WORDS.map(([name, words]) => (name === 'back' ? BACK : String.raw`(?:${words})\b${NOT_FOLLOWED_BY[name] || ''}`)).join('|')})`,
  'g'
);

const GYM = String.raw`barbells?|cables?|machines?|full gym|(?:at|in) the gym`;
const DUMBBELLS = 'dumbb?ells?';
const HOME = String.raw`(?:at|from) home|home (?:workout|session)|body[ -]?weight|(?:resistance )?bands?|hotel`;
const NO_EQUIPMENT = /\b(?:no|without|(?:don't|dont|do not) have)(?: any)? equipment\b/g;

const ITEM = String.raw`(?:(?:my|the|any) )?\b(?:${[ANY_FOCUS, GYM, DUMBBELLS, HOME].join('|')})\b`;
const JOIN = String.raw`(?: ?, ?(?:and |or |nor )?| (?:and|or|nor|&) | ?\/ ?)`;
const LIST = `${ITEM}(?:${JOIN}${ITEM})*`;

const FILLER =
  '(?:(?:a|an|any|the|my|more|much|too|heavy|direct|train|training|work|working|do|doing|use|using|want|have|need|include|including|hit|hitting|focus|target|to|for|at|on|with|be) )*';
const DOUBLE_NEGATIVE = /\b(?:don't|dont|do not|can't|not|never) (?:skip|avoid|forget|miss|neglect)\b/g;
const NEGATIVE = String.raw`no|zero|not|nothing|without|never|cannot|dont|\w+n't`;
const RULED_OUT = new RegExp(
  String.raw`\b(${NEGATIVE}|skip(?:s|ping|ped)?|avoid(?:s|ing|ed)?|exclud(?:e|es|ing|ed)|omit(?:s|ting|ted)?|hates?|protect(?:s|ing)?|except(?: for)?|besides|minus|less|(?:everything|anything|all) but|(?:instead|rest) of|rather than|apart from|other than|(?:leave|leaves|leaving) out|(?:light|lighter|easy|easier|gentle) on|careful with|rest(?:ing)?(?= my)) (${FILLER}${LIST})`,
  'g'
);
/** "legs are off limits", "my legs need a rest", "lower back friendly" */
const RULED_OUT_AFTER = new RegExp(
  String.raw`${LIST} (?:(?:is|are|should|must|be|need|needs|deserve|could|use|get|to|some|a|day) )*(?:not|isn't|aren't|excluded|off|left out|rest|break|recover|friendly)\b`,
  'g'
);

/** "leg-free", "barbell-free" */
const FREE_OF = new RegExp(String.raw`${ITEM}-free\b`, 'g');
/** Body parts that are only mentioned: "for runners with strong legs", "lying on my back" */
const MENTIONED = new RegExp(
  String.raw`\bwith (?:strong|big|weak|tight|long|short) ${LIST}|\b(?:lying|lie|laying|flat|down) on (?:my|your|the) back\b`,
  'g'
);
/** "harder than last time" is about this workout, not about the last one */
const COMPARED = /\b(?:\w+er|more|less|different) (?:than|from|to) (?:last \w+|yesterday|before)\b/g;

const HURTS = '(?:sore|tired|bad|hurts?|hurting|injured|aching|aches?|painful|pain|injury|injuries|strained)';
const HURTS_BEFORE = new RegExp(
  String.raw`\b${HURTS} (?:(?:in|from|my|the|a) )*${ITEM}(?: (?:and|or|&) ${ITEM})*`,
  'g'
);
const HURTS_AFTER = new RegExp(
  String.raw`(${LIST}) (?:(?:is|are|was|were|feel|feels|feeling|got|have|has|been|still|really|very|a|bit|little|so|too|pretty|quite|super) )*${HURTS}\b`,
  'g'
);

const GAP = ' ; ';

/**
 * "no legs or arms" rules out both, but "no legs, chest and back" asks for chest and back. So
 * what follows a comma belongs to the list only when a later "or" ("and" after "except") says so.
 */
function dropRuledOut(match: string, word: string, list: string): string {
  const comma = list.indexOf(',');
  if (comma < 0) return GAP;
  const joined = new RegExp(`^(?:${NEGATIVE})$`).test(word) ? /\b(?:or|nor)\b/ : /\b(?:or|nor|and)\b|&/;
  return joined.test(list.slice(comma)) ? GAP : GAP + list.slice(comma);
}

/** "legs, back and arms are sore" is one list. In "chest, legs are sore" only the legs are. */
function dropHurting(match: string, list: string): string {
  const parts = list.split(',');
  const last = parts[parts.length - 1];
  const joined = /\b(?:and|or)\b|&/;
  const oneList = joined.test(last) && !parts.slice(0, -1).some(part => joined.test(part));
  let start = oneList ? 0 : list.length - last.length;
  // "chest and my legs are sore"
  const own = list.slice(start).search(/\bmy /);
  if (own > 0) start += own;
  return list.slice(0, start) + GAP;
}

/** Commas inside a list of body parts become "and" first, so "I trained legs, chest and back" stays one statement */
const CLAUSE_END =
  /[.!?](?= |$)|[;:]|,(?= |$)| - | (?:because|since|as|so|but|after|then|while|when|which)(?= )| and (?=(?:i|i'm|i've|we|now|today|want|need|generate|create|make|give|my)\b)/;

/** Training that was done, or that is for another day */
const NOT_NOW =
  /\b(?:trained|did|worked|finished|completed|crushed|killed|smashed|destroyed|was|were|had|yesterday|already|previous(?:ly)?|earlier|ago|recover(?:ing|ed)|coming off|usually|normally|always)\b|\blast (?:night|week|weekend|time|workout|session|month|\w+day)\b|\bi(?:'ve| have)? (?:just |also )?(?:hit|done)\b/;
const isForNow = (clause: string) =>
  !NOT_NOW.test(clause) && (!/\btomorrow\b/.test(clause) || /\b(?:generate|create|make|give)\b/.test(clause));

const ASKS =
  /\b(?:generate|create|make|give|workouts?|session|day|routine|plan|exercises?|want|need|like|focus(?:ed|ing)?|target|hit|train|training|work|do|build|grow|improve|prefer|please|only|just|let's|today|tonight|minutes?|mins?|hours?)\b/;
const JUST_A_LIST = new RegExp(
  String.raw`^(?:(?:and|or|a|an|some|with|for|of|on|more|mostly|mainly|maybe|also|plus|heavy|light|hard|quick|short|good|big|bigger|strong|stronger) )*${LIST}(?: (?:too|mostly|mainly|instead|thanks))?$`
);
const RULED_OUT_SOMEHOW = new RegExp(String.raw`\b(?:${NEGATIVE}|skip\w*|avoid\w*|except|exclud\w*|instead|rather|less)\b`);
const HURT_SOMEHOW = /\b(?:sore|hurts?|hurting|injur\w*|aching|aches?|pain\w*|bad|strain\w*|pulled|doms)\b/;

/** The body parts one statement clearly asks for */
function askedFor(clause: string): string[] {
  if (HURT_SOMEHOW.test(clause) || !(ASKS.test(clause) || JUST_A_LIST.test(clause))) return [];
  const unclearFrom = clause.search(RULED_OUT_SOMEHOW);
  return [...clause.matchAll(CLEAR_FOCUS)]
    .filter(match => unclearFrom < 0 || match.index < unclearFrom)
    .map(([word]) => FOCUS_WORDS.find(([, words]) => new RegExp(`^(?:${words})$`).test(word))![0]);
}

function readFocus(clauses: string[]): string | null {
  const names = [...new Set(clauses.flatMap(askedFor))];
  if (!names.length) return null;
  const focus = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return focus[0].toUpperCase() + focus.slice(1);
}

const MIN = '(?:minutes?|mins?)';
const SPORT = '(?:runs?|sprints?|rows?|swims?|dash|walk|jog)';
const DURATION = new RegExp(
  [
    String.raw`\b(?<half>half(?: an?)?[ -]hour)\b`,
    String.raw`(?<![\d.,])\b(?<hours>\d+(?:[.,]\d+)?|(?<!\b(?:quarters?|half) of )an?|one|two)(?<halfBefore> and a half)?[ -]*(?:hours?|hrs?|h)(?:(?<halfAfter> and a half)\b|[ -]*(?:and )?(?<extra>\d+)[ -]*(?:${MIN}|m)\b|(?<glued>\d\d)\b|\b)`,
    // "45m" is minutes, unless it is a distance
    String.raw`(?<![\d.,])\b(?<minutes>\d+)(?:[ -]*${MIN}\b|(?<!\b${SPORT} (?:for |a |of )?\d+) ?m\b(?! ${SPORT}\b))`
  ].join('|'),
  'g'
);
/** What a length can belong to instead of the workout */
const NOT_THE_WORKOUT = /^[ -]*(?:(?:of|for|a|light|easy|steady|long) )*(?:rest|break|warm|cardio|ago\b)/;

function readMinutes(text: string): number | null {
  for (const match of text.matchAll(DURATION)) {
    if (NOT_THE_WORKOUT.test(text.slice(match.index + match[0].length))) continue;
    const g = match.groups!;
    let minutes: number;
    if (g.half) minutes = 30;
    else if (g.minutes) minutes = Number(g.minutes);
    else {
      const words: Record<string, number> = { a: 1, an: 1, one: 1, two: 2 };
      const hours = words[g.hours] ?? Number(g.hours.replace(',', '.'));
      minutes = Math.round(hours * 60) + (g.halfBefore || g.halfAfter ? 30 : Number(g.extra || g.glued || 0));
    }
    if (minutes >= 10 && minutes <= 180) return minutes;
  }
  return null;
}

function readEquipment(text: string, noEquipment: boolean): string | null {
  // A home gym can hold anything
  const wanted = text.replace(/\bhome gym\b|\bgym at home\b/g, GAP);
  const mentions = (words: string) => new RegExp(String.raw`\b(?:${words})\b`).test(wanted);
  if (mentions(GYM)) return 'Standard Gym';
  if (mentions(DUMBBELLS)) return 'Dumbbells Only';
  if (mentions(HOME) || noEquipment) return 'Home & Bodyweight';
  return null;
}

/** null: not a request for a workout, so it goes to the chat. What the message leaves out comes from the form. */
export function workoutRequest(text: string, form: WorkoutRequest): WorkoutRequest | null {
  const lower = String(text ?? '').toLowerCase();
  if (!['generate', 'create workout', 'workout for today'].some(words => lower.includes(words))) return null;

  const message = lower
    .slice(0, 2000) // Enough for any real request, and keeps a pasted text from slowing the page
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2010-\u2014]/g, '-')
    .replace(/\s*\+\s*/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim();
  const clauses = message
    .replace(NO_EQUIPMENT, GAP)
    .replace(DOUBLE_NEGATIVE, 'do')
    .replace(/\b(?:no|not) (?:more|longer|less) than\b/g, 'about')
    .replace(COMPARED, '')
    .replace(FREE_OF, GAP)
    .replace(MENTIONED, GAP)
    .replace(RULED_OUT, dropRuledOut)
    .replace(RULED_OUT_AFTER, GAP)
    .replace(HURTS_BEFORE, GAP)
    .replace(HURTS_AFTER, dropHurting)
    .replace(new RegExp(LIST, 'g'), list => list.replace(/ ?, ?(?:(?:and|or|nor) )?/g, ' and '))
    .split(CLAUSE_END)
    .map(clause => clause.trim())
    .filter(clause => clause && isForNow(clause));
  return {
    focus: readFocus(clauses) ?? form.focus,
    durationMinutes: readMinutes(clauses.join(GAP)) ?? form.durationMinutes,
    equipment: readEquipment(clauses.join(GAP), message.search(NO_EQUIPMENT) >= 0) ?? form.equipment
  };
}

const LENGTH_CHANGE = /^\s*make it (\d{2,3}) ?min(?:ute)?s?\s*[.!]?\s*$/i;
const CHANGED_LENGTH = /^Make it \d+ minutes, whatever length is mentioned next\.\s*/;

/** What the latest plan in the chat was asked for with, as far as the chat still tells */
function latestPlanRequest(messages: AIMessage[], form: WorkoutRequest): PlanRequest | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const plan = messages[i]?.recommendedWorkout;
    if (!plan) continue;
    if (messages[i].planRequest) return messages[i].planRequest!;
    const before = messages[i - 1];
    return (
      (before?.sender === 'user' && planRequestFor(before.text, messages.slice(0, i - 1), form)) || {
        ...form,
        focus: plan.targetFocus || plan.name || form.focus
      }
    );
  }
  return null;
}

/**
 * What to ask for when this message wants a workout, or null when it goes to the chat. "Make it 45
 * minutes" is the latest plan again with only its length changed. `messages` are the ones before it.
 */
export function planRequestFor(text: string, messages: AIMessage[], form: WorkoutRequest): PlanRequest | null {
  const durationMinutes = Number(LENGTH_CHANGE.exec(String(text ?? ''))?.[1]);
  if (durationMinutes >= 10 && durationMinutes <= 180) {
    const latest = latestPlanRequest(Array.isArray(messages) ? messages : [], form);
    if (!latest) return null;
    const asked = (latest.request || '').replace(CHANGED_LENGTH, '');
    return {
      focus: latest.focus,
      equipment: latest.equipment,
      durationMinutes,
      exactDuration: true,
      request: `Make it ${durationMinutes} minutes, whatever length is mentioned next. ${asked}`.trim()
    };
  }
  const asked = workoutRequest(text, form);
  return asked && { ...asked, request: text };
}
