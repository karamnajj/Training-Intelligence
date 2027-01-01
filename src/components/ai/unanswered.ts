import { AIMessage } from '../../types';

/** The last message, if it is the user's and so still without an answer. Then the chat offers Retry. */
export function unansweredText(messages: AIMessage[]): string | null {
  const last = Array.isArray(messages) ? messages[messages.length - 1] : undefined;
  return last?.sender === 'user' && typeof last.text === 'string' && last.text.trim() ? last.text : null;
}

/** Offered under a plan. planRequestFor makes that plan again with this length. */
export const MAKE_IT_45 = 'Make it 45 minutes';

const OLD_REPLIES = ['Start this workout now', 'Adjust duration to 45 mins'];

/** The quick replies to show. Saved chats still hold two that didn't do what they said. */
export const currentReplies = (actions: string[] | undefined): string[] =>
  (Array.isArray(actions) ? actions : []).filter(a => typeof a === 'string' && !OLD_REPLIES.includes(a));
