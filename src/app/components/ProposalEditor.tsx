import { useRef, useState } from 'react';
import MDEditor, { commands, type ICommand } from '@uiw/react-md-editor';
import { ImageSquare } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { useSignTypedData } from 'wagmi';
import { useAuth } from '../contexts/AuthContext';
import { authorizeGovernanceAction } from '../services/governanceAuthorization';
import { uploadImage } from '../services/governanceService';
import { normalizeBullets } from '../utils/markdown';

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_DIMENSION = 1800;

/** Shrinks large photos so typical phone and camera images fit the upload limit. */
async function prepareImage(file: File): Promise<File> {
  if (file.size <= MAX_BYTES * 0.75 || file.type === 'image/gif') return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
  if (!blob) return file;
  const name = file.name.replace(/\.[^.]+$/, '') + (blob.type === 'image/webp' ? '.webp' : '.png');
  return new File([blob], name, { type: blob.type });
}

async function toBase64(buffer: ArrayBuffer): Promise<string> {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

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
}

export function ProposalEditor({ value, onChange }: ProposalEditorProps) {
  const { address } = useAuth();
  const { signTypedDataAsync } = useSignTypedData();
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function handleFile(original: File) {
    if (!address) return;
    if (!ACCEPTED_TYPES.includes(original.type)) {
      toast.error('Please choose a PNG, JPG, WebP or GIF image.');
      return;
    }
    setUploading(true);
    const toastId = toast.loading('Preparing image…');
    try {
      const file = await prepareImage(original);
      if (file.size > MAX_BYTES) throw new Error('Image is too large. Please choose one under 2 MB.');
      const buffer = await file.arrayBuffer();
      const payload = {
        filename: file.name,
        mimeType: file.type,
        size: file.size,
        sha256: await sha256Hex(buffer),
      };
      toast.loading('Confirm in your wallet to upload…', { id: toastId });
      const authorization = await authorizeGovernanceAction(signTypedDataAsync, 'upload-image', address, payload);
      toast.loading('Uploading image…', { id: toastId });
      const url = await uploadImage(payload, await toBase64(buffer), authorization);

      const ta = containerRef.current?.querySelector('textarea');
      const pos = ta ? ta.selectionStart : value.length;
      const alt = original.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '');
      const snippet = `${pos > 0 && value[pos - 1] !== '\n' ? '\n\n' : ''}![${alt}](${url})\n\n`;
      onChange(value.slice(0, pos) + snippet + value.slice(pos));
      toast.success('Image added to your description.', { id: toastId });
    } catch (err: any) {
      const rejected = err?.name === 'UserRejectedRequestError';
      toast.error(rejected ? 'Image upload cancelled.' : err?.message ?? 'Image upload failed.', { id: toastId });
    } finally {
      setUploading(false);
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
        accept={ACCEPTED_TYPES.join(',')}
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
            if (file && !uploading) {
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
            if (file && !uploading) {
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
