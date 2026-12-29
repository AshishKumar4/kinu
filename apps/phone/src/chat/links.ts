import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext } from 'react';
import { detachPromise } from 'kinu';

/** The workspace a chat is in: a `slate://` or `workspace://` link opens there. */
export const OpenWorkspace = createContext<string | null>(null);

/** Opens what an answer links to: a Kinu app or file on its own screen, anything else in the browser over the app. */
export function useOpenLink(): (url: string) => void {
  const router = useRouter();
  const workspace = useContext(OpenWorkspace);

  return useCallback((url: string) => {
    const [, scheme = '', rest = ''] = /^([a-z][\w+.-]*):\/{0,2}(.*)$/iu.exec(url) ?? [];

    if (scheme === 'http' || scheme === 'https' || scheme === 'mailto') {
      detachPromise(() => WebBrowser.openBrowserAsync(url));
    } else if (workspace !== null && scheme === 'slate') {
      router.push({ pathname: '/w/[name]/app/[slate]', params: { name: workspace, slate: rest.replace(/^\/+|\/+$/gu, '') } });
    } else if (workspace !== null && scheme !== '') {
      router.push({ pathname: '/w/[name]/file', params: { name: workspace, reference: url } });
    }
  }, [router, workspace]);
}
