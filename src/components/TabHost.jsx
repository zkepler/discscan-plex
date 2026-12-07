import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { TabActiveContext } from '@/lib/tabActive';
import { stopAllCameraStreams } from '@/lib/cameraStreams';

// Each tab is its own chunk, so the first screen does not wait for the scanner
// or the Plex library to download.
const Collection = lazy(() => import('@/pages/Collection'));
const Scan = lazy(() => import('@/pages/Scan'));
const PlexLibrary = lazy(() => import('@/pages/PlexLibrary'));
const History = lazy(() => import('@/pages/History'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));

const TABS = [
  { path: '/', Component: Collection },
  { path: '/scan', Component: Scan },
  { path: '/plex', Component: PlexLibrary },
  { path: '/history', Component: History },
  { path: '/settings', Component: SettingsPage },
];

const Loading = () => (
  <div className="flex justify-center py-16">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
  </div>
);

// Every tab stays mounted; only the active one is visible, so scroll position
// and typed input survive switching tabs.
export default function TabHost() {
  const { pathname } = useLocation();
  const [visited, setVisited] = useState(() => new Set([pathname]));
  const positions = useRef({});
  const last = useRef(pathname);

  useEffect(() => {
    setVisited((prev) => (prev.has(pathname) ? prev : new Set(prev).add(pathname)));
  }, [pathname]);

  // Changing tabs always turns the camera off, whatever the scanner was doing.
  useEffect(() => {
    stopAllCameraStreams();
  }, [pathname]);

  useEffect(() => {
    const remember = () => {
      positions.current[pathname] = window.scrollY;
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, [pathname]);

  useLayoutEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    window.scrollTo({ top: positions.current[pathname] || 0, left: 0, behavior: 'auto' });
  }, [pathname]);

  return (
    <div>
      {TABS.filter(({ path }) => visited.has(path)).map(({ path, Component }) => {
        const isActive = path === pathname;
        return (
          <motion.div
            key={path}
            initial={false}
            animate={{ opacity: isActive ? 1 : 0, y: isActive ? 0 : 8 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            style={{
              display: isActive ? 'block' : 'none',
              pointerEvents: isActive ? 'auto' : 'none',
              willChange: 'opacity, transform',
            }}
            aria-hidden={!isActive}
          >
            <TabActiveContext.Provider value={isActive}>
              <Suspense fallback={<Loading />}>
                <Component />
              </Suspense>
            </TabActiveContext.Provider>
          </motion.div>
        );
      })}
    </div>
  );
}