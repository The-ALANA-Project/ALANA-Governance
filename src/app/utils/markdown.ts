const BULLET_CHARS = '•●▪◦‣·∙○■';
const LINE_START_BULLET = new RegExp(`^([ \\t]*)[${BULLET_CHARS}][ \\t]*`);
const INLINE_BULLET = new RegExp(`[ \\t]+[${BULLET_CHARS}][ \\t]+`, 'g');

/**
 * Turns pasted or imported bullet characters ("• item") into real Markdown list items so each
 * one renders on its own line. Handles both one-bullet-per-line text and bullets run together
 * on a single line. Text inside fenced code blocks is left untouched.
 */
export function normalizeBullets(markdown: string): string {
  let inFence = false;
  return markdown
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence || !LINE_START_BULLET.test(line)) return line;
      const converted = line.replace(LINE_START_BULLET, '$1- ');
      return converted.replace(INLINE_BULLET, '\n- ');
    })
    .join('\n');
}
