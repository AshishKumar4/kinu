import { requireOptionalNativeModule, type NativeModule } from 'expo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { detachPromise } from 'kinu';

type Phase = 'off' | 'opening' | 'listening';

declare class KinuNative extends NativeModule<{ heard: (said: { text: string }) => void; dictation: (now: { phase: Phase; problem: string | null }) => void }> {
  readonly canDictate: boolean;
  startDictation(names: readonly string[]): Promise<void>;
  stopDictation(): Promise<void>;
  lookAt(file: string, title: string): Promise<void>;
}

/** Absent where the app is looked at in a browser. */
export const native = requireOptionalNativeModule<KinuNative>('KinuNative');

/** Writes what is said into the draft as it is said, after what was typed. The phone hears it alone. */
export function useDictation({ names, draft, onDraft }: { names: readonly string[]; draft: string; onDraft: (draft: string) => void }) {
  const [phase, setPhase] = useState<Phase>('off');
  const [problem, setProblem] = useState<string | null>(null);
  const before = useRef('');
  const write = useRef(onDraft);

  write.current = onDraft;

  useEffect(() => {
    if (native === null) return undefined;
    const heard = native.addListener('heard', ({ text }) => { write.current(before.current + text); });

    const moved = native.addListener('dictation', (now) => {
      setPhase(now.phase);
      setProblem(now.problem);
    });

    return () => {
      heard.remove();
      moved.remove();
      detachPromise(() => native?.stopDictation());
    };
  }, []);

  const stop = useCallback(() => { detachPromise(() => native?.stopDictation()); }, []);

  const toggle = () => {
    if (phase !== 'off') {
      stop();

      return;
    }

    before.current = draft === '' || /\s$/u.test(draft) ? draft : `${draft} `;
    setPhase('opening');
    detachPromise(() => native?.startDictation(names));
  };

  return { can: native?.canDictate === true, listening: phase !== 'off', problem, toggle, stop };
}
