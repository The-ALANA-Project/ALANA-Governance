import { useRef, useState, type MutableRefObject } from 'react';
import MDEditor, { commands, type ICommand } from '@uiw/react-md-editor';
import { ImageSquare } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { ACCEPTED_IMAGE_TYPES, MAX_IMAGE_BYTES, prepareImage } from '../utils/images';
import { normalizeBullets } from '../utils/markdown';

/** Continues bullet, numbered and task lists on Enter (and ends the list on an empty item). */
function continueList(e: React.KeyboardEvent<HTMLTextAreaElement>, setValue: (v: string) => void) {
  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
  const ta = e.currentTarget;
  if (ta.selectionStart !== ta.selectionEnd) return;
  const pos = ta.selectionStart;
  const value = ta.value;
  const lineStart = value.lastIndexOf('\n', pos - 1) + 1;
  const match = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?(.*)$/.exec(value.slice(lineStart, pos));
  if (!match) return;
  const [, indent, marker, space, task, rest] = match;
  e.preventDefault();

  const lineEndIdx = value.indexOf('\n', pos);
  const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
  let next: string;
  let caret: number;
  if (!rest.trim() && lineEnd === pos) {
    // Empty item at the end of the line: leave the list.
    next = value.slice(0, lineStart) + value.slice(pos);
    caret = lineStart;
  } else {
    const numbered = /^\d+/.exec(marker);
    const nextMarker = numbered ? `${parseInt(marker, 10) + 1}${marker.slice(-1)}` : marker;
    const insertion = `\n${indent}${nextMarker}${space}${task ? '[ ] ' : ''}`;
    next = value.slice(0, pos) + insertion + value.slice(pos);
    caret = pos + insertion.length;
  }
  setValue(next);
  requestAnimationFrame(() => ta.setSelectionRange(caret, caret));
}

interface ProposalEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Images added while writing, keyed by their local preview URL. Uploaded when the proposal is submitted. */
  pendingImages: MutableRefObject<Map<string, File>>;
}

export function ProposalEditor({ value, onChange, pendingImages }: ProposalEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(original: File) {
    if (!ACCEPTED_IMAGE_TYPES.includes(original.type)) {
      toast.error('Please choose a PNG, JPG, WebP or GIF image.');
      return;
    }
    setBusy(true);
    try {
      const file = await prepareImage(original);
      if (file.size > MAX_IMAGE_BYTES) throw new Error('Image is too large. Please choose one under 2 MB.');
      // Shown instantly from the device; uploaded to IPFS when the proposal is submitted.
      const previewUrl = URL.createObjectURL(file);
      pendingImages.current.set(previewUrl, file);

      const ta = containerRef.current?.querySelector('textarea');
      const pos = ta ? ta.selectionStart : value.length;
      const alt = original.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '');
      const snippet = `${pos > 0 && value[pos - 1] !== '\n' ? '\n\n' : ''}![${alt}](${previewUrl})\n\n`;
      onChange(value.slice(0, pos) + snippet + value.slice(pos));
      toast.success('Image added. It is uploaded when you submit the proposal.');
    } catch (err: any) {
      toast.error(err?.message ?? 'Could not add the image.');
    } finally {
      setBusy(false);
    }
  }

  const uploadCommand: ICommand = {
    name: 'image',
    keyCommand: 'image',
    buttonProps: { 'aria-label': 'Upload image from your device', title: 'Upload image from your device' },
    icon: <ImageSquare size={14} weight="fill" />,
    execute: () => fileInputRef.current?.click(),
  };
  const toolbar = commands.getCommands().map((cmd) => (cmd.name === 'image' ? uploadCommand : cmd));

  function firstImage(files: FileList | null | undefined) {
    return files ? Array.from(files).find((f) => f.type.startsWith('image/')) : undefined;
  }

  return (
    <div ref={containerRef}>
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES.join(',')}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleFile(file);
        }}
      />
      <MDEditor
        value={value}
        onChange={(val) => onChange(val ?? '')}
        height={480}
        preview="live"
        hideToolbar={false}
        visibleDragbar={false}
        commands={toolbar}
        style={{ borderRadius: 0, boxShadow: 'none' }}
        textareaProps={{
          onKeyDown: (e) => continueList(e, onChange),
          onPaste: (e) => {
            const file = firstImage(e.clipboardData.files);
            if (file && !busy) {
              e.preventDefault();
              void handleFile(file);
              return;
            }
            // Pasted "• item" lines (from Docs, Word, etc.) become real Markdown bullets.
            const text = e.clipboardData.getData('text/plain');
            const converted = normalizeBullets(text);
            if (converted !== text) {
              e.preventDefault();
              const ta = e.currentTarget;
              onChange(value.slice(0, ta.selectionStart) + converted + value.slice(ta.selectionEnd));
            }
          },
          onDrop: (e) => {
            const file = firstImage(e.dataTransfer.files);
            if (file && !busy) {
              e.preventDefault();
              void handleFile(file);
            }
          },
        }}
      />
      <p className="border-t border-foreground bg-background px-3 py-2 text-[11px] font-mono text-foreground/60">
        Add images with the image button, by pasting, or by dragging a file into the editor. PNG, JPG, WebP or GIF, up to 2 MB.
      </p>
    </div>
  );
}
