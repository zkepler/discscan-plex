import { useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { useIsMobile } from '@/hooks/use-mobile';
import { isNativeApp } from '@/lib/nativeApp';
import BackButton from '@/components/native/BackButton';

// One surface for every detail overlay.
// Store app on a phone: a pushed full screen with a back button, so the iOS back
// gesture and the browser history line up with what people see.
// Everywhere else: the sheet on phones and the dialog on desktop, exactly as before.
export default function DetailSurface({
  open,
  title,
  slug = 'detail',
  onClose,
  children,
  dialogClassName = 'max-h-[90vh] max-w-lg overflow-y-auto',
}) {
  const isMobile = useIsMobile();
  const fullScreen = isNativeApp() && isMobile;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!fullScreen || !open) return undefined;

    const marker = `native-${slug}`;
    window.history.pushState({ ...(window.history.state || {}), nativeDetail: marker }, '', `#${slug}`);
    const onPop = () => closeRef.current?.();
    window.addEventListener('popstate', onPop);

    return () => {
      window.removeEventListener('popstate', onPop);
      // Leaving by any other route drops the entry we pushed.
      if (window.history.state?.nativeDetail === marker) window.history.back();
    };
  }, [fullScreen, open, slug]);

  if (fullScreen) {
    if (!open) return null;
    return (
      <div className="native-screen fixed inset-0 z-50 flex flex-col bg-background">
        <header className="flex shrink-0 items-center gap-2 border-b border-border/70 bg-background/95 pl-2 pr-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur-xl">
          <BackButton onClick={onClose} />
          <p className="min-w-0 flex-1 truncate font-display text-xl leading-tight">{title}</p>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4">
          {children}
        </div>
      </div>
    );
  }

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={(next) => (!next ? onClose() : null)}>
        <DrawerContent className="max-h-[92dvh] rounded-t-2xl border-x-0 border-b-0 border-border bg-card pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="min-h-0 overflow-y-auto px-5 pb-2">
            <DrawerTitle className="pt-1 pr-2 font-display text-2xl font-normal leading-tight">{title}</DrawerTitle>
            <div className="mt-4">{children}</div>
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : null)}>
      <DialogContent className={dialogClassName}>
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-normal leading-tight">{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}