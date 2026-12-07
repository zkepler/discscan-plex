import { useRef, useState } from 'react';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { parseInventoryCsv, importInventory } from '@/lib/csvImport';
import { clearSyncProgress, reportSyncProgress } from '@/lib/syncProgress';

export default function ImportCsvDialog({ open, onOpenChange, onDone }) {
  const [rows, setRows] = useState([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const inputRef = useRef(null);

  const reset = () => {
    setRows([]);
    setFileName('');
    setError('');
    setResult(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleOpenChange = (next) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const choose = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setError('');
    setResult(null);
    try {
      const parsed = parseInventoryCsv(await file.text());
      setRows(parsed);
      if (!parsed.length) setError('No discs found in that file — it needs a heading row and a Title column.');
    } catch (err) {
      setRows([]);
      setError(err.message);
    }
  };

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const summary = await importInventory(rows, reportSyncProgress);
      setResult(summary);
      await onDone?.();
    } catch (err) {
      setError(err.message);
    } finally {
      clearSyncProgress();
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">Import a CSV</DialogTitle>
          <DialogDescription>
            Rows are matched to a disc by barcode, then by title and year. Matching discs are updated, new titles are
            added.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-1 text-sm">
            <p className="text-foreground">
              {result.updated.toLocaleString()} updated · {result.created.toLocaleString()} added
            </p>
            <p className="text-xs text-muted-foreground">{result.rows} rows read from the file.</p>
          </div>
        ) : (
          <div className="space-y-2">
            <input ref={inputRef} type="file" accept=".csv,.txt,text/csv" onChange={choose} className="hidden" />
            <Button
              variant="outline"
              className="w-full justify-start"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              {fileName || 'Choose a CSV file'}
            </Button>
            {rows.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                {rows.length.toLocaleString()} discs found in this file.
              </p>
            ) : null}
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
          </div>
        )}

        <DialogFooter>
          {result ? (
            <Button onClick={() => handleOpenChange(false)}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={run} disabled={busy || rows.length === 0}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {busy ? 'Importing…' : 'Import'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}