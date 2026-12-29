import type { UIMessage } from 'ai';
import * as v from 'valibot';
import { RECORDED_AT_METADATA_KEY } from '../session/transcript';

const RecordedAtSchema = v.looseObject({ [RECORDED_AT_METADATA_KEY]: v.number() });

/** When the message's row was recorded, in ms since the epoch; undefined for one the store has not drawn yet (a turn's
 *  live answer, a message only just sent). */
export function messageTime(message: UIMessage): number | undefined {
  const parsed = v.safeParse(RecordedAtSchema, message.metadata);

  return parsed.success ? parsed.output[RECORDED_AT_METADATA_KEY] : undefined;
}
