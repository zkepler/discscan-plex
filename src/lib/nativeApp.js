import { useEffect, useState } from 'react';

// True only inside the iOS/Android store app (the WebView sets one of these).
// The website on computers and phone browsers must keep its current look.
export function isNativeApp() {
  if (typeof window === 'undefined') return false;
  if (window.base44App) return true;
  return new URLSearchParams(window.location.search).get('base44_native') === '1';
}

// Same check, re-read after load so a late bridge still switches the app over.
export function useNativeApp() {
  const [native, setNative] = useState(() => isNativeApp());

  useEffect(() => {
    if (native) return undefined;
    const check = () => {
      if (isNativeApp()) setNative(true);
    };
    check();
    const timer = setTimeout(check, 600);
    window.addEventListener('base44:ready', check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('base44:ready', check);
    };
  }, [native]);

  return native;
}