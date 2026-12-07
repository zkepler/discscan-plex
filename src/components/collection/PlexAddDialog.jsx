import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useIsMobile } from '@/hooks/use-mobile';
import { useToast } from '@/components/ui/use-toast';
import { FORMATS } from '@/lib/constants';
import { formatBannerStyle } from '@/lib/mediaStyles';
import { formatFromPlex } from '@/lib/plexFormat';
import { emitDisc } from '@/lib/discEvents';
import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';

// Puts a Plex-only title on the shelf as a physical copy. The format is filled in
// from Plex when it knows it, and is always yours to change before saving.
export default function PlexAddDialog({ movie, onClose, onDone }) {
  const isMobile = useIsMobile();
  const { toast } = useToast();
  const [shown, setShown] = useState(null);
  const [form, setForm] = useState({ title: '', year: '', format: '', location: '', notes: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Keep the panel mounted after it closes so the sheet can animate away.
  useEffect(() => {
    if (!movie) return;
    setShown(movie);
    setError('');
    setForm({
      title: movie.title || '',
      year: movie.year ? String(movie.year) : '',
      format: formatFromPlex(movie) || '',
      location: '',
      notes: '',
    });
  }, [movie?.id, movie?.rating_key]);

  if (!shown) return null;

  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  const save = async () => {
    const title = form.title.trim();
    if (!title || !form.format) {
      setError('A title and a format are needed.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const disc = await base44.entities.Disc.create({
        title,
        year: form.year ? Number(form.year) : undefined,
        format: form.format,
        location: form.location.trim() || undefined,
        notes: form.notes.trim() || undefined,
        plex_rating_key: shown.rating_key,
        plex_title: shown.title,
        plex_thumb: shown.thumb || undefined,
      });
      emitDisc({ type: 'create', disc });
      toast({ title: 'Added to your collection', description: title });
      onDone?.();
      onClose();
    } catch (failure) {
      setError(failure?.message || 'Could not save this copy.');
    } finally {
      setSaving(false);
    }
  };

  const body = (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="plex-add-title">Title</Label>
          <Input
            id="plex-add-title"
            value={form.title}
            onChange={(event) => set({ title: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="plex-add-year">Year</Label>
          <Input
            id="plex-add-year"
            type="number"
            inputMode="numeric"
            value={form.year}
            onChange={(event) => set({ year: event.target.value })}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Format</Label>
        <div className="flex flex-wrap gap-1.5">
          {FORMATS.map((format) => (
            <button
              key={format}
              type="button"
              onClick={() => set({ format })}
              className={cn(
                'select-none rounded-md px-2.5 py-1 text-xs font-bold uppercase tracking-[0.12em] transition-colors',
                form.format === format
                  ? formatBannerStyle(format)
                  : 'border border-border text-muted-foreground hover:text-foreground'
              )}
            >
              {format}
            </button>
          ))}
        </div>
        {formatFromPlex(shown) ? (
          <p className="text-xs text-muted-foreground">Plex lists this in your {formatFromPlex(shown)} library.</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="plex-add-location">Where it lives</Label>
        <Input
          id="plex-add-location"
          value={form.location}
          onChange={(event) => set({ location: event.target.value })}
          placeholder="Shelf, room, box"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="plex-add-notes">Notes</Label>
        <Textarea
          id="plex-add-notes"
          value={form.notes}
          onChange={(event) => set({ notes: event.target.value })}
          rows={2}
          placeholder="Condition, edition, anything worth remembering"
        />
      </div>

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={save} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Add to collection
        </Button>
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={!!movie} onOpenChange={(open) => (!open ? onClose() : null)}>
        <DrawerContent className="max-h-[92dvh] rounded-t-2xl border-x-0 border-b-0 border-border bg-card pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="min-h-0 overflow-y-auto px-5 pb-2">
            <DrawerTitle className="pt-1 pr-2 font-display text-2xl font-normal leading-tight">
              Add {shown.title}
            </DrawerTitle>
            <div className="mt-4">{body}</div>
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={!!movie} onOpenChange={(open) => (!open ? onClose() : null)}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogTitle className="pr-6 font-display text-2xl font-normal leading-tight">
          Add {shown.title}
        </DialogTitle>
        {body}
      </DialogContent>
    </Dialog>
  );
}