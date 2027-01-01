import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  TrainingRadar,
  MuscleExposureData,
  AIWorkoutPlan,
  AIMessage,
  MuscleId,
  PlanRequest,
  UserProfile
} from '../../types';
import { api } from '../../lib/api';
import { formatTimeSinceTraining, getMuscleBroName } from '../../lib/muscleMath';
import { ArrowDown, ArrowUp, Bookmark, Loader2, Play, RotateCcw } from 'lucide-react';
import { RECOVERY_LOOK } from '../bodymap/recoveryLook';
import { repRange, restText } from '../ui/format';
import { planRequestFor } from './workoutRequest';
import { MAKE_IT_45, currentReplies, unansweredText } from './unanswered';
import { btn, card, chip, field, label, muted, pageTitle, sectionTitle, segment, segments, selectField } from '../ui/styles';

interface AITrainerProps {
  radar: TrainingRadar;
  musclesData: Record<MuscleId, MuscleExposureData>;
  userProfile?: UserProfile;
  onStartGeneratedWorkout: (plan: AIWorkoutPlan) => void;
  onSaveTemplate: (plan: AIWorkoutPlan) => void;
  /** Phones show the chat or the planner, one at a time */
  onViewChange?: (view: 'chat' | 'tools') => void;
}

// Clean and reliable message formatter that completely strips asterisks and formats clean text
const CoachMessageContent: React.FC<{ content: string }> = ({ content }) => {
  if (!content) return null;

  // Strip all asterisks completely so no bold/italic markdown stars or text-in-asterisks ever appear
  const sanitized = content
    .replace(/\*{1,3}([^*]+?)\*{1,3}/g, '$1')
    .replace(/\*/g, '');

  const rawLines = sanitized.split('\n');

  return (
    <div className="space-y-1.5 text-sm leading-relaxed max-w-prose">
      {rawLines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }

        const isBullet = trimmed.startsWith('•') || trimmed.startsWith('- ');
        if (isBullet) {
          const itemText = trimmed.replace(/^[•\-]\s*/, '');
          return (
            <div key={idx} className="flex items-start gap-2 pl-1 my-0.5">
              <span className="w-1 h-1 mt-2 rounded-full bg-current shrink-0" aria-hidden="true" />
              <div className="flex-1">{itemText}</div>
            </div>
          );
        }

        return (
          <p key={idx} className="my-0.5">
            {trimmed}
          </p>
        );
      })}
    </div>
  );
};

/** A generated workout: what is in it, start it or keep it as a routine */
const PlanCard: React.FC<{
  plan: AIWorkoutPlan;
  onStart: () => void;
  onSave: () => void;
  onClear?: () => void;
  startId?: string;
}> = ({ plan, onStart, onSave, onClear, startId }) => (
  <section className="rounded-xl border border-slate-300 dark:border-slate-700 p-4" aria-label={plan.name}>
    <div className="flex items-start justify-between gap-2">
      <h3 className={sectionTitle}>{plan.name}</h3>
      {onClear && (
        <button type="button" onClick={onClear} className={`${btn.quiet} -mt-2 -mr-2`}>
          Clear
        </button>
      )}
    </div>
    <p className={`text-sm ${muted}`}>
      About {plan.durationMinutes} min.{plan.warmupTip ? ` Warm-up: ${plan.warmupTip}` : ''}
    </p>
    <ol className="mt-3 divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
      {plan.exercises.map((ex, i) => (
        <li key={i} className="py-2 flex items-baseline justify-between gap-3 text-sm">
          <span className="min-w-0">
            <span className="font-medium">{ex.exerciseName}</span>
            <span className={`block text-xs tabular-nums ${muted}`}>
              {ex.sets} {ex.sets === 1 ? 'set' : 'sets'} of {repRange(ex.repMin, ex.repMax)} {ex.repMax === 1 ? 'rep' : 'reps'}, rest {restText(ex.restSeconds)}
            </span>
          </span>
          {Boolean(ex.suggestedWeightKg && ex.suggestedWeightKg > 0) && (
            <span className="shrink-0 font-medium tabular-nums">{ex.suggestedWeightKg} kg</span>
          )}
        </li>
      ))}
    </ol>
    <div className="mt-3 flex gap-2">
      <button id={startId} type="button" onClick={onStart} className={`${btn.primary} flex-1`}>
        <Play className="w-4 h-4 fill-current" /> Start workout
      </button>
      <button type="button" onClick={onSave} className={btn.secondary} title="Save it to your routines">
        <Bookmark className="w-4 h-4" /> Save
      </button>
    </div>
  </section>
);

const planReplies = ({ durationMinutes }: PlanRequest) => [
  ...(durationMinutes === 45 ? [] : [MAKE_IT_45]),
  'Which muscles are neglected?'
];

export const AITrainer: React.FC<AITrainerProps> = ({
  radar,
  musclesData,
  userProfile,
  onStartGeneratedWorkout,
  onSaveTemplate,
  onViewChange
}) => {
  const getDefaultWelcome = useCallback((): AIMessage => {
    const firstName = userProfile?.name?.trim().split(/\s+/)[0];
    const readyMuscles = radar.recoveredMuscles.slice(0, 3).map(m => getMuscleBroName(m.name).toLowerCase()).join(', ');

    return {
      id: 'msg_welcome',
      sender: 'assistant',
      timestamp: new Date().toISOString(),
      text: `Hi${firstName ? ` ${firstName}` : ''}, ready to train?\n\n${readyMuscles ? `Recovered today: ${readyMuscles}. ` : ''}A good fit is ${radar.suggestedFocusToday.title}.\n\nTell me how you feel or what you want to train.`,
      suggestedActions: [
        'What should I train today?',
        'How was my last workout?',
        'Did I hit any PRs recently?',
        'Generate a workout for today'
      ]
    };
  }, [radar.suggestedFocusToday.title, radar.recoveredMuscles, userProfile?.name]);

  const [messages, setMessages] = useState<AIMessage[]>([getDefaultWelcome()]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const isAskingRef = useRef(false); // at once, so a double tap can't ask twice
  const [requestFailed, setRequestFailed] = useState(false);

  // Auto-scroll and user scroll tracking refs & state
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const doScroll = () => {
      if (messagesContainerRef.current) {
        messagesContainerRef.current.scrollTo({
          top: messagesContainerRef.current.scrollHeight,
          behavior
        });
      }
    };
    doScroll();
    requestAnimationFrame(() => {
      doScroll();
      setTimeout(doScroll, 60);
    });
  }, []);

  const handleScroll = () => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const { scrollTop, scrollHeight, clientHeight } = container;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    const nearBottom = distanceFromBottom <= 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottomBtn(distanceFromBottom > 160);
  };

  // Restore persisted chat history on mount
  useEffect(() => {
    let isMounted = true;
    api.getChatHistory().then((saved) => {
      if (!isMounted) return;
      if (Array.isArray(saved) && saved.length > 0) {
        setMessages(saved);
      } else {
        setMessages([getDefaultWelcome()]);
      }
      setTimeout(() => scrollToBottom('auto'), 80);
    }).catch(() => {});

    return () => { isMounted = false; };
  }, [getDefaultWelcome, scrollToBottom]);

  // Auto-scroll down when new messages are added or coach is typing, or when trainer has written something
  useEffect(() => {
    if (messages.length === 0) return;
    scrollToBottom('smooth');
  }, [messages, isLoading, scrollToBottom]);

  // Helper to append message and automatically persist to vault and backend
  const appendMessage = (newMsg: AIMessage) => {
    setMessages(prev => {
      const updated = [...prev, newMsg];
      api.saveChatHistory(updated).catch(() => {});
      return updated;
    });
  };

  // Quick Workout Generator options
  const [customFocus, setCustomFocus] = useState(radar.suggestedFocusToday.title);
  const [customDuration, setCustomDuration] = useState(50);
  const [customEquipment, setCustomEquipment] = useState('Standard Gym');
  const [isGeneratingWorkout, setIsGeneratingWorkout] = useState(false);
  const [activePlanPreview, setActivePlanPreview] = useState<AIWorkoutPlan | null>(null);
  const [mobileSubTab, setMobileSubTab] = useState<'chat' | 'tools'>('chat');

  useEffect(() => onViewChange?.(mobileSubTab), [mobileSubTab]);

  const [generateFailed, setGenerateFailed] = useState(false);

  const FOCUS_PRESETS = [
    { name: 'Push', focus: 'Push (Chest & Triceps)' },
    { name: 'Pull', focus: 'Pull (Back & Biceps)' },
    { name: 'Legs', focus: 'Legs & Calves' },
    { name: 'Upper body', focus: 'Upper Body Hypertrophy' },
    { name: 'Shoulders', focus: 'Shoulders & Arms' },
    { name: 'Full body', focus: 'Full Body Functional' }
  ];

  const handleClearChat = async () => {
    const fresh = [getDefaultWelcome()];
    setMessages(fresh);
    await api.clearChatHistory();
    await api.saveChatHistory(fresh);
    isNearBottomRef.current = true;
    setShowScrollBottomBtn(false);
    scrollToBottom('smooth');
  };

  const handleSendMessage = (textToSend?: string) => {
    const text = (textToSend || inputMessage).trim();
    if (!text || isAskingRef.current) return;

    const userMsg: AIMessage = {
      id: `msg_user_${Date.now()}`,
      sender: 'user',
      timestamp: new Date().toISOString(),
      text
    };

    // Auto-scroll on user send
    isNearBottomRef.current = true;
    setShowScrollBottomBtn(false);
    appendMessage(userMsg);
    setInputMessage('');
    void answer(text, messages);
  };

  /** Asks again for the message that got no answer. It is already in the chat, so it is not added again. */
  const handleRetry = () => {
    const text = unansweredText(messages);
    if (text === null) return;
    messagesContainerRef.current?.focus({ preventScroll: true }); // the Retry button goes away
    void answer(text, messages.slice(0, -1));
  };

  /** Adds the coach's answer to `text`. When it fails nothing is added, and the chat offers Retry. */
  const answer = async (text: string, earlier: AIMessage[]) => {
    if (isAskingRef.current) return;
    isAskingRef.current = true;
    setIsLoading(true);
    setRequestFailed(false);

    try {
      // What the message leaves out comes from the form, which itself stays as it was
      const form = { focus: customFocus, durationMinutes: customDuration, equipment: customEquipment };
      const request = planRequestFor(text, earlier, form);
      if (request) {
        const plan = await api.generateAIWorkout(request);
        setActivePlanPreview(plan);

        const aiMsg: AIMessage = {
          id: `msg_ai_${Date.now()}`,
          sender: 'assistant',
          timestamp: new Date().toISOString(),
          text: `Here is a plan for ${plan.name} (${plan.durationMinutes} min):\n\n${plan.rationale}`,
          recommendedWorkout: plan,
          planRequest: request,
          suggestedActions: planReplies(request)
        };
        appendMessage(aiMsg);
      } else {
        const response = await api.askAICoach(text, earlier);
        const aiMsg: AIMessage = {
          id: `msg_ai_${Date.now()}`,
          sender: 'assistant',
          timestamp: new Date().toISOString(),
          text: response.reply,
          suggestedActions: response.suggestedActions || [
            'What should I train today?',
            'Generate a workout for me'
          ]
        };
        appendMessage(aiMsg);
      }
    } catch (err) {
      console.error(err);
      setRequestFailed(true);
    } finally {
      isAskingRef.current = false;
      setIsLoading(false);
    }
  };

  const handleGenerateWorkoutDirectly = async () => {
    setIsGeneratingWorkout(true);
    setGenerateFailed(false);
    try {
      const request = { focus: customFocus, durationMinutes: customDuration, equipment: customEquipment };
      const plan = await api.generateAIWorkout(request);
      setActivePlanPreview(plan);

      const aiMsg: AIMessage = {
        id: `msg_ai_${Date.now()}`,
        sender: 'assistant',
        timestamp: new Date().toISOString(),
        text: `Here is a plan for ${plan.name} (~${plan.durationMinutes} min).\n\n${plan.rationale}`,
        recommendedWorkout: plan,
        planRequest: request,
        suggestedActions: planReplies(request)
      };
      appendMessage(aiMsg);
    } catch (err) {
      console.error(err);
      setGenerateFailed(true);
    } finally {
      setIsGeneratingWorkout(false);
    }
  };

  // Only the latest suggestions: older ones are about something already answered
  const lastWithActions = messages.reduce((last, m, i) => (m.sender === 'assistant' && m.suggestedActions ? i : last), -1);
  const noAnswer = !isLoading && unansweredText(messages) !== null;

  const recoveryLists = [
    {
      title: 'Ready to train',
      muscles: radar.recoveredMuscles.slice(0, 4),
      empty: 'Nothing is fully recovered yet.'
    },
    {
      title: 'Let these rest',
      muscles: radar.highExposureMuscles,
      empty: 'No muscle needs rest right now.'
    }
  ];

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className={pageTitle}>Coach</h1>
          <p className={`text-sm max-[359px]:hidden ${muted}`}>AI advice based on your workouts</p>
        </div>
        <button type="button" onClick={handleClearChat} className={btn.quiet} title="Clear this conversation and start again">
          <RotateCcw className="w-4 h-4" />
          New chat
        </button>
      </div>

      <div className={`${segments} mt-3 w-full lg:hidden`} role="group" aria-label="Coach view">
        <button onClick={() => setMobileSubTab('chat')} aria-pressed={mobileSubTab === 'chat'} className={`${segment(mobileSubTab === 'chat')} flex-1`}>
          Chat
        </button>
        <button onClick={() => setMobileSubTab('tools')} aria-pressed={mobileSubTab === 'tools'} className={`${segment(mobileSubTab === 'tools')} flex-1`}>
          Plan a workout
        </button>
      </div>

      <div className="mt-3 lg:mt-5 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem] gap-6 items-start">
        {/* Fills the screen down to the tab bar, so the message box is always in view */}
        <div
          className={`${card} relative flex-col min-h-80 h-[calc(100dvh-17rem)] md:h-[calc(100dvh-20rem)] lg:h-[calc(100dvh-16.5rem)] overflow-hidden ${
            mobileSubTab === 'tools' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div ref={messagesContainerRef} tabIndex={-1} onScroll={handleScroll} className="flex-1 px-4 sm:px-6 pt-4 pb-6 focus:outline-hidden overflow-y-auto overscroll-contain space-y-5" aria-live="polite">
            {messages.map((msg, index) => {
              const isAssistant = msg.sender === 'assistant';
              return isAssistant ? (
                <div key={msg.id} className="space-y-3">
                  <CoachMessageContent content={msg.text} />
                  {msg.recommendedWorkout && (
                    <div className="max-w-md">
                      <PlanCard
                        plan={msg.recommendedWorkout}
                        startId="start-ai-workout-from-chat-btn"
                        onStart={() => onStartGeneratedWorkout(msg.recommendedWorkout!)}
                        onSave={() => onSaveTemplate(msg.recommendedWorkout!)}
                      />
                    </div>
                  )}
                  {index === lastWithActions && !isLoading && (
                    <div className="flex flex-wrap gap-2">
                      {currentReplies(msg.suggestedActions).map((action, aIdx) => (
                        <button
                          key={aIdx}
                          onClick={() => handleSendMessage(action)}
                          className="min-h-10 px-3.5 py-2 rounded-2xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-left hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-700 transition-colors duration-150 cursor-pointer"
                        >
                          {action}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-br-md bg-blue-600 text-white text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">
                    {msg.text}
                  </div>
                </div>
              );
            })}

            {isLoading && (
              <p className={`flex items-center gap-2 text-sm ${muted}`}>
                <Loader2 className="w-4 h-4 animate-spin" />
                Looking at your workouts…
              </p>
            )}

            {noAnswer && (
              <div role="alert" className="py-1.5 pl-4 pr-1.5 flex items-center justify-between gap-3 rounded-xl text-sm bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
                <p className="py-1.5">
                  {requestFailed ? "Couldn't reach the coach. Check your connection and try again." : 'This message has no answer yet.'}
                </p>
                <button type="button" onClick={handleRetry} className={`${btn.secondary} shrink-0`}>
                  <RotateCcw className="w-4 h-4" /> Retry
                </button>
              </div>
            )}
          </div>

          {showScrollBottomBtn && (
            <button
              type="button"
              onClick={() => {
                isNearBottomRef.current = true;
                setShowScrollBottomBtn(false);
                scrollToBottom('smooth');
              }}
              className="absolute bottom-[5.25rem] left-4 z-20 w-11 h-11 rounded-full flex items-center justify-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 shadow-lg shadow-slate-950/20 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors duration-150 cursor-pointer"
              title="Latest messages"
              aria-label="Latest messages"
            >
              <ArrowDown className="w-5 h-5" />
            </button>
          )}

          <form
            onSubmit={e => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="p-3 flex items-center gap-2 border-t border-slate-200 dark:border-slate-800"
          >
            <input
              type="text"
              value={inputMessage}
              onChange={e => setInputMessage(e.target.value)}
              placeholder="Ask about your training"
              aria-label="Message to the coach"
              className={field}
              disabled={isLoading}
            />
            <button type="submit" disabled={isLoading || !inputMessage.trim()} className={`${btn.primary} w-11 px-0! shrink-0`} aria-label="Send">
              <ArrowUp className="w-5 h-5" />
            </button>
          </form>
        </div>

        <div className={`space-y-6 ${mobileSubTab === 'chat' ? 'hidden lg:block' : 'block'}`}>
          <section className={`${card} p-4 sm:p-5`} aria-labelledby="plan-workout-title">
            <h2 id="plan-workout-title" className={sectionTitle}>Plan a workout</h2>

            <label htmlFor="plan-focus" className={`${label} mt-3`}>What to train</label>
            <input
              id="plan-focus"
              type="text"
              value={customFocus}
              onChange={e => setCustomFocus(e.target.value)}
              placeholder="For example, chest and triceps"
              className={field}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {FOCUS_PRESETS.map(({ name, focus }) => (
                <button key={focus} type="button" aria-pressed={customFocus === focus} onClick={() => setCustomFocus(focus)} className={chip(customFocus === focus)}>
                  {name}
                </button>
              ))}
            </div>

            <label htmlFor="plan-equipment" className={`${label} mt-4`}>Equipment</label>
            <select id="plan-equipment" value={customEquipment} onChange={e => setCustomEquipment(e.target.value)} className={selectField}>
              <option value="Standard Gym">Full gym</option>
              <option value="Dumbbells Only">Dumbbells and a bench</option>
              <option value="Home & Bodyweight">At home, bodyweight and bands</option>
            </select>

            <label htmlFor="plan-duration" className={`${label} mt-4 flex justify-between`}>
              Length
              <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{customDuration} min</span>
            </label>
            <input
              id="plan-duration"
              type="range"
              min="30"
              max="90"
              step="5"
              value={customDuration}
              onChange={e => setCustomDuration(parseInt(e.target.value))}
              className="block w-full h-10 cursor-pointer"
            />

            <button onClick={handleGenerateWorkoutDirectly} disabled={isGeneratingWorkout} className={`${btn.primary} mt-2 w-full`}>
              {isGeneratingWorkout ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Planning…
                </>
              ) : (
                'Create workout'
              )}
            </button>
            {generateFailed && (
              <p role="alert" className="mt-2 text-sm text-rose-700 dark:text-rose-400">
                Couldn't create a workout. Check your connection and try again.
              </p>
            )}

            {activePlanPreview && (
              <div className="mt-4">
                <PlanCard
                  plan={activePlanPreview}
                  onStart={() => onStartGeneratedWorkout(activePlanPreview)}
                  onSave={() => onSaveTemplate(activePlanPreview)}
                  onClear={() => setActivePlanPreview(null)}
                />
              </div>
            )}
          </section>

          <section className="px-1" aria-label="Recovery today">
            {recoveryLists.map(({ title, muscles, empty }) => (
              <div key={title} className="mb-5 last:mb-0">
                <h2 className={sectionTitle}>{title}</h2>
                {muscles.length > 0 ? (
                  <ul className="mt-1 divide-y divide-slate-200 dark:divide-slate-800">
                    {muscles.map(m => (
                      <li key={m.muscleId} className="py-2 flex justify-between gap-3 text-sm">
                        <span className="flex items-center gap-2 font-medium">
                          {/* The same colour as on the body map */}
                          <span className={`w-2.5 h-2.5 shrink-0 rounded-full ${RECOVERY_LOOK[(musclesData[m.muscleId] || m).freshnessStatus].dotClass}`} />
                          {getMuscleBroName(m.name)}
                        </span>
                        <span className={muted}>{formatTimeSinceTraining(m.daysSinceTraining, m.lastTrainedAt, new Date(), true)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={`mt-1 text-sm ${muted}`}>{empty}</p>
                )}
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
};
