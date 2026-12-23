import { type VFS } from '@nimbus-sh/core/vfs/vfs.js';
/** Attachment sanitizer: unacceptable parts become content-addressed VFS references,
 *  small text inlines, accepted media passes through, persisted history is never mutated. */

import { describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import type { ModelMessage } from 'ai';
import * as v from 'valibot';
import {
  fitPinnedImages,
  FITTED_MEDIA_TYPE,
  type ImageFitter,
  acceptedMediaForModel,
  sanitizeAttachmentsForModel,
  pinnedUpload,
  placeUpload,
  uploadPart,
  type MediaModality,
} from '../src/prompting/attachment-sanitizer';
import { PLATFORM_LIMITS } from '../src/platform-limits';
import { sha256Hex } from '../src/safety/argument-digest';

import { SPILL_DIRS, TurnContextBudget } from '../src/context-budget';
import { shownEntries } from '../src/read-models/files';
import { WORKSPACE_ROOT } from '../src/vfs/workspace-path';
import { createMemoryVFS } from './helpers';
import { KinuError, renderCauseChain } from '../src/obs/index';

interface CountingVfs {
  vfs: VFS;
  writes: () => number;
}

function countingVfs(): CountingVfs {
  const inner = createMemoryVFS(new Database(':memory:'));
  let writes = 0;

  return {
    vfs: {
      ...inner,
      readFile: (p) => inner.readFile(p),
      writeFile: (p, d) => {
        writes += 1;

        return inner.writeFile(p, d);
      },
      readdir: (p) => inner.readdir(p),
      stat: (p) => inner.stat(p),
      unlink: (p) => inner.unlink(p),
      mkdir: (p, o) => inner.mkdir(p, o),
    },
    writes: () => writes,
  };
}

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 1, 2, 3, 250]);

const PDF_DATA_URL = `data:application/pdf;base64,${btoa(String.fromCharCode(...PDF_BYTES))}`;

const PNG_DATA_URL = `data:image/png;base64,${btoa('fake-png-bytes')}`;

function pdfMessage(): ModelMessage {
  return {
    role: 'user',
    content: [
      { type: 'file', data: PDF_DATA_URL, mediaType: 'application/pdf', filename: 'resume.pdf' },
      { type: 'text', text: 'I have shared the resume.' },
    ],
  };
}

const accepts = (...media: MediaModality[]) => new Set<MediaModality>(media);

const TextPartsSchema = v.array(v.object({
  type: v.literal('text'),
  text: v.string(),
}));

function textParts(message: ModelMessage): v.InferOutput<typeof TextPartsSchema> {
  return v.parse(TextPartsSchema, message.content);
}

function messageString(message: ModelMessage): string {
  return v.parse(v.string(), message.content);
}

function savedPath(text: string): string {
  const path = /saved to (\S+)/.exec(text)?.[1];

  if (!path) throw new Error('Expected replacement text to contain a saved attachment path');

  return path;
}

describe('sanitizeAttachmentsForModel', () => {
  test('replaces a PDF for a text-only model with a VFS reference and writes the exact bytes once', async () => {
    const { vfs, writes } = countingVfs();
    const input: ModelMessage[] = [pdfMessage(), { role: 'assistant', content: 'Got it.' }];
    const before = JSON.stringify(input);

    const out = await sanitizeAttachmentsForModel(input, { accepts: accepts(), vfs });

    expect(out).toHaveLength(2);
    expect(JSON.stringify(input)).toBe(before);
    expect(out[1]).toBe(input[1]);

    const content = textParts(out[0]);
    expect(content).toHaveLength(2);
    const [replacement, text] = content;
    expect(replacement.type).toBe('text');
    expect(replacement.text).toContain('resume.pdf');
    expect(replacement.text).toContain('application/pdf');
    expect(replacement.text).toContain(`${PDF_BYTES.length} bytes`);
    expect(text.text).toBe('I have shared the resume.');

    const path = savedPath(replacement.text);
    expect(path).toStartWith('.offloaded/');
    const stored = await vfs.readFile(path);
    expect(stored instanceof Uint8Array ? Array.from(stored) : stored).toEqual(Array.from(PDF_BYTES));
    expect(writes()).toBe(1);
  });

  test('is byte-stable across runs: same content → same path → same replacement text, VFS write skipped', async () => {
    const { vfs, writes } = countingVfs();
    const policy = { accepts: accepts(), vfs };
    const first = await sanitizeAttachmentsForModel([pdfMessage()], policy);
    const second = await sanitizeAttachmentsForModel([pdfMessage()], policy);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(writes()).toBe(1);
    expect((await vfs.readdir(SPILL_DIRS.offloaded)).map(({ name }) => name)).toHaveLength(1);
  });

  test('a spill path that does not hold the attachment bytes is not reused', async () => {
    // KINU-016: the address is a cryptographic digest and reuse verifies the bytes behind it.
    const { vfs, writes } = countingVfs();
    const policy = { accepts: accepts(), vfs };
    const first = await sanitizeAttachmentsForModel([pdfMessage()], policy);
    const path = savedPath(textParts(first[0])[0].text);
    expect(writes()).toBe(1);

    await vfs.writeFile(path, new Uint8Array([9, 9, 9]));

    const again = await sanitizeAttachmentsForModel([pdfMessage()], policy);
    // Still byte-stable for the prompt-cache prefix...
    expect(savedPath(textParts(again[0])[0].text)).toBe(path);
    // ...and resolves to the attachment, not the impostor.
    const stored = await vfs.readFile(path);
    expect(stored instanceof Uint8Array ? Array.from(stored) : stored).toEqual(Array.from(PDF_BYTES));
  });

  test('passes images through for image-capable models and replaces them for text-only ones', async () => {
    const { vfs } = countingVfs();

    const message: ModelMessage = {
      role: 'user',
      content: [
        { type: 'file', data: PNG_DATA_URL, mediaType: 'image/png', filename: 'chart.png' },
        { type: 'file', data: PNG_DATA_URL, mediaType: 'image/png' },
      ],
    };

    const kept = await sanitizeAttachmentsForModel([message], { accepts: accepts('image'), vfs });
    expect(kept[0]).toBe(message);

    const replaced = await sanitizeAttachmentsForModel([message], { accepts: accepts(), vfs });
    const parts = textParts(replaced[0]);
    expect(parts.every((p) => p.type === 'text')).toBe(true);
    expect(parts[0].text).toContain('.offloaded/');
    expect(parts[1].text).toContain('.offloaded/');
  });

  test('an SVG never goes out as an image: the image modality carries raster pictures, and the model reads the markup', async () => {
    const { vfs } = countingVfs();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>';
    const url = `data:image/svg+xml;base64,${btoa(svg)}`;

    const message: ModelMessage = {
      role: 'user',
      content: [
        { type: 'file', data: url, mediaType: 'image/svg+xml', filename: 'logo.svg' },
        { type: 'file', data: url, mediaType: 'image/svg+xml' },
      ],
    };

    const out = await sanitizeAttachmentsForModel([message], { accepts: accepts('image', 'pdf'), vfs });
    const parts = textParts(out[0]);

    expect(parts.map((part) => part.text.includes(svg))).toEqual([true, true]);
  });

  test('passes PDFs through untouched for pdf-capable models', async () => {
    const { vfs, writes } = countingVfs();
    const message = pdfMessage();
    const out = await sanitizeAttachmentsForModel([message], { accepts: accepts('image', 'pdf'), vfs });
    expect(out[0]).toBe(message);
    expect(writes()).toBe(0);
  });

  test('inlines small text/* attachments verbatim instead of a VFS round-trip', async () => {
    const { vfs, writes } = countingVfs();
    const body = '# Notes\nplain markdown under 8KB';

    const message: ModelMessage = {
      role: 'user',
      content: [{
        type: 'file',
        data: `data:text/markdown;base64,${btoa(body)}`,
        mediaType: 'text/markdown',
        filename: 'notes.md',
      }],
    };

    const out = await sanitizeAttachmentsForModel([message], { accepts: accepts('image'), vfs });
    const part = textParts(out[0])[0];
    expect(part.type).toBe('text');
    expect(part.text).toContain('notes.md');
    expect(part.text).toContain(body);
    expect(writes()).toBe(0);
  });

  test('large text/* attachments get the VFS treatment', async () => {
    const { vfs, writes } = countingVfs();
    const body = 'x'.repeat(9 * 1024);

    const message: ModelMessage = {
      role: 'user',
      content: [{
        type: 'file',
        data: `data:text/plain;base64,${btoa(body)}`,
        mediaType: 'text/plain',
        filename: 'dump.txt',
      }],
    };

    const out = await sanitizeAttachmentsForModel([message], { accepts: accepts('image'), vfs });
    const part = textParts(out[0])[0];
    expect(part.text).toContain('.offloaded/');
    expect(part.text).not.toContain(body);
    expect(writes()).toBe(1);
  });

  test('remote-URL parts are referenced, never fetched or stored', async () => {
    const { vfs, writes } = countingVfs();

    const message: ModelMessage = {
      role: 'user',
      content: [{ type: 'file', data: new URL('https://example.com/a.pdf'), mediaType: 'application/pdf' }],
    };

    const out = await sanitizeAttachmentsForModel([message], { accepts: accepts(), vfs });
    const part = textParts(out[0])[0];
    expect(part.type).toBe('text');
    expect(part.text).toContain('https://example.com/a.pdf');
    expect(writes()).toBe(0);
  });

  test('string and tool messages pass through by reference', async () => {
    const { vfs } = countingVfs();

    const input: ModelMessage[] = [
      { role: 'system', content: 'be helpful' },
      { role: 'user', content: 'plain text' },
      { role: 'tool', content: [{ type: 'tool-result', toolCallId: 'c1', toolName: 'shell', output: { type: 'text', value: 'ok' } }] },
    ];

    const out = await sanitizeAttachmentsForModel(input, { accepts: accepts(), vfs });
    expect(out[0]).toBe(input[0]);
    expect(out[1]).toBe(input[1]);
    expect(out[2]).toBe(input[2]);
  });
});

// Oversize accepted content is spilled the same way: content-addressed, bounded head, resolvable address.
describe('message-borne bulk (pasted text and oversize accepted documents)', () => {
  const HUGE_PASTE = `PASTE-HEAD ${'p'.repeat(20_000)} PASTE-TAIL`;

  test('a giant pasted user message keeps a bounded head plus the address of the whole', async () => {
    const { vfs, writes } = countingVfs();
    const budget = new TurnContextBudget();
    const input: ModelMessage[] = [{ role: 'user', content: HUGE_PASTE }];

    const out = await sanitizeAttachmentsForModel(input, { accepts: accepts('image'), vfs, budget });
    const text = messageString(out[0]);

    expect(text).not.toContain(HUGE_PASTE);
    expect(text).toContain('PASTE-HEAD');
    expect(text).toContain(`${HUGE_PASTE.length} bytes`);
    const path = savedPath(text);
    expect(path).toStartWith('.offloaded/');
    expect(new TextDecoder().decode(v.parse(v.instance(Uint8Array), await vfs.readFile(path)))).toBe(HUGE_PASTE);
    expect(writes()).toBe(1);
    expect(budget.snapshot().trips).toEqual({ pasted_text: 1 });
    expect(budget.snapshot().referenced).toBe(1);
  });

  test('the same treatment reaches a text PART of a multi-part user message', async () => {
    const { vfs } = countingVfs();

    const input: ModelMessage[] = [{
      role: 'user',
      content: [{ type: 'text', text: 'here is the log:' }, { type: 'text', text: HUGE_PASTE }],
    }];

    const output = await sanitizeAttachmentsForModel(input, { accepts: accepts('image'), vfs });
    const parts = textParts(output[0]);
    expect(parts).toHaveLength(2);
    expect(parts[0].text).toBe('here is the log:');
    expect(parts[1].text).toContain('.offloaded/');
  });

  test('ordinary messages inline untouched — the root must not starve on normal material', async () => {
    const { vfs, writes } = countingVfs();
    const budget = new TurnContextBudget();
    const stackTrace = 'Error: boom\n' + '    at frame\n'.repeat(200);

    const input: ModelMessage[] = [
      { role: 'user', content: 'fix the auth bug' },
      { role: 'user', content: [{ type: 'text', text: stackTrace }] },
    ];

    const out = await sanitizeAttachmentsForModel(input, { accepts: accepts('image'), vfs, budget });
    expect(out[0]).toBe(input[0]);
    expect(out[1]).toBe(input[1]);
    expect(writes()).toBe(0);
    expect(budget.active).toBe(false);
  });

  test('a spilled paste is byte-stable across turns — same bytes, same path, same text', async () => {
    const { vfs, writes } = countingVfs();
    const policy = { accepts: accepts('image'), vfs };
    const input: ModelMessage[] = [{ role: 'user', content: HUGE_PASTE }];
    const first = await sanitizeAttachmentsForModel(input, policy);
    const second = await sanitizeAttachmentsForModel(input, policy);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(writes()).toBe(1);
  });

  test('the replacement is itself under budget, so a re-sanitized history is a fixed point', async () => {
    const { vfs, writes } = countingVfs();
    const policy = { accepts: accepts('image'), vfs };
    const once = await sanitizeAttachmentsForModel([{ role: 'user', content: HUGE_PASTE }], policy);
    const twice = await sanitizeAttachmentsForModel(once, policy);
    expect(twice[0]).toBe(once[0]);
    expect(writes()).toBe(1);
  });

  test("an accepted PDF past what the model's step leaves is spilled; one that fits still rides inline", async () => {
    const { vfs } = countingVfs();
    const budget = new TurnContextBudget();

    const bigPdf: ModelMessage = {
      role: 'user',
      content: [{
        type: 'file',
        data: new Uint8Array(2 * 1024 * 1024),
        mediaType: 'application/pdf',
        filename: 'thesis.pdf',
      }],
    };

    // Priced by its bytes as text where its pages cannot be counted: 2 MiB is about 524k tokens, past a 100k window.
    const policy = { accepts: accepts('image', 'pdf'), vfs, budget, window: { contextWindow: 100_000, modelOutputLimit: 8_000 } };

    const spilled = await sanitizeAttachmentsForModel([bigPdf], policy);
    const part = textParts(spilled[0])[0];
    expect(part.type).toBe('text');
    expect(part.text).toContain('thesis.pdf');
    expect(part.text).toContain('.offloaded/');
    expect(budget.snapshot().trips).toEqual({ attachment: 1 });

    const small = pdfMessage();
    expect((await sanitizeAttachmentsForModel([small], policy))[0]).toBe(small);
  });

  test('an oversize accepted IMAGE stays inline — a file it cannot see is not a reference', async () => {
    const { vfs, writes } = countingVfs();

    const bigImage: ModelMessage = {
      role: 'user',
      content: [{ type: 'file', data: new Uint8Array(4 * 1024 * 1024), mediaType: 'image/png' }],
    };

    const out = await sanitizeAttachmentsForModel([bigImage], { accepts: accepts('image', 'pdf'), vfs });
    expect(out[0]).toBe(bigImage);
    expect(writes()).toBe(0);
  });
});

describe("the owner's uploads keep their own names, in /uploads", () => {
  /** A file uploaded as a chat attachment is, and the message that names it. */
  const upload = async (vfs: VFS, filename: string, bytes: Uint8Array, mediaType = 'application/pdf'): Promise<ModelMessage> => ({
    role: 'user',
    content: [uploadPart({ filename, mediaType, ...await placeUpload({ vfs }, filename, mediaType, bytes) }), { type: 'text', text: 'here' }],
  });

  /** Where the message's file part says its upload is. */
  const savedAs = (message: ModelMessage): string => v.parse(
    v.object({ kinu: v.object({ upload: v.string() }) }),
    Array.isArray(message.content) ? message.content.find((part) => part.type === 'file')?.providerOptions : undefined,
  ).kinu.upload;

  test('kept once under its name, which the sanitizer names in place of the part, storing nothing again', async () => {
    const { vfs, writes } = countingVfs();
    const admitted = await upload(vfs, 'resume.pdf', PDF_BYTES);
    const kept = writes();

    expect(savedAs(admitted)).toBe('/uploads/resume.pdf');
    const stored = await vfs.readFile('/uploads/resume.pdf');
    expect(stored instanceof Uint8Array ? Array.from(stored) : stored).toEqual(Array.from(PDF_BYTES));

    const first = await sanitizeAttachmentsForModel([admitted], { accepts: accepts(), vfs });
    const again = await sanitizeAttachmentsForModel([admitted], { accepts: accepts(), vfs });

    // Named twice: as it was sent, pinned by its digest, and the editable file under its name.
    expect(textParts(first[0])[0]?.text).toContain(pinnedUpload(sha256Hex(PDF_BYTES), 'application/pdf'));
    expect(textParts(first[0])[0]?.text).toContain('/uploads/resume.pdf');
    expect(JSON.stringify(again)).toBe(JSON.stringify(first));
    expect(writes()).toBe(kept);
  });

  test('a name holding other bytes takes the next copy; the same bytes are the same file', async () => {
    const { vfs } = countingVfs();
    const other = new Uint8Array([...PDF_BYTES, 7]);
    const saved = async (bytes: Uint8Array): Promise<string> => savedAs(await upload(vfs, 'resume.pdf', bytes));

    expect([await saved(PDF_BYTES), await saved(other), await saved(PDF_BYTES), await saved(other)])
      .toEqual(['/uploads/resume.pdf', '/uploads/resume (2).pdf', '/uploads/resume.pdf', '/uploads/resume (2).pdf']);
  });

  test('a name keeps no folder, separator or control character, and an empty one is named by its type', async () => {
    const { vfs } = countingVfs();
    const saved = async (filename: string): Promise<string> => savedAs(await upload(vfs, filename, PDF_BYTES));

    expect(await saved('../../etc/my\u0007 cv.pdf')).toBe('/uploads/my cv.pdf');
    expect(await saved('C:\\Users\\a\\..')).toBe('/uploads/upload.pdf');
  });

  test('what is offloaded by its digest instead is hidden in the Files tab until asked for, and is no platform state', () => {
    const name = SPILL_DIRS.offloaded.split('/')[0] ?? '';

    expect(shownEntries([{ name, type: 'dir' }], WORKSPACE_ROOT, false)).toEqual([]);
    expect(shownEntries([{ name, type: 'dir' }], WORKSPACE_ROOT, true)).toEqual([{ name, type: 'dir', hidden: true }]);
  });

  test('an upload the model takes as it is still names where it was saved, just before it', async () => {
    const { vfs } = countingVfs();
    const bytes = new TextEncoder().encode('fake-png-bytes');
    const admitted = await upload(vfs, 'screen.png', bytes, 'image/png');
    const [out] = await sanitizeAttachmentsForModel([admitted], { accepts: accepts('image'), vfs });
    const parts = Array.isArray(out?.content) ? out.content : [];

    expect(parts.map((part) => part.type)).toEqual(['text', 'file', 'text']);
    expect(parts[0]).toEqual({ type: 'text', text: '[Attachment screen.png (image/png) saved to /uploads/screen.png, shown below]' });
    // Its bytes are read from the file plane: the message names the path only.
    expect(parts[1]?.type === 'file' ? Array.from(new Uint8Array(v.parse(v.instance(Uint8Array), parts[1].data))) : null).toEqual(Array.from(bytes));
    expect(JSON.stringify(admitted)).not.toContain('fake-png-bytes');
  });

  test("a 20 MB PDF the model accepts goes by its path when it passes the model's step, and the message never holds it", async () => {
    const { vfs } = countingVfs();
    const big = new Uint8Array(20 * 1024 * 1024);
    const admitted = await upload(vfs, 'catalog.pdf', big);
    const [out] = await sanitizeAttachmentsForModel([admitted], { accepts: accepts('image', 'pdf'), vfs, window: { contextWindow: 200_000, modelOutputLimit: 32_000 } });

    expect(JSON.stringify(admitted).length).toBeLessThan(1_000);
    expect(textParts(out)[0]?.text).toContain(pinnedUpload(sha256Hex(big), 'application/pdf'));
    expect(textParts(out)[0]?.text).toContain(`${String(big.length)} bytes`);
  });

  test("a step's second pass over a shaped history changes nothing, and a file the model is not shown is never read", async () => {
    const { vfs } = countingVfs();
    const read: string[] = [];

    const reading: VFS = {
      ...vfs,
      readFile: async (path) => {
        read.push(path);

        return await vfs.readFile(path);
      },
    };

    const image = await upload(vfs, 'screen.png', new TextEncoder().encode('fake-png-bytes'), 'image/png');
    const pdf = await upload(vfs, 'deck.pdf', PDF_BYTES);
    const policy = { accepts: accepts('image'), vfs: reading };
    const once = await sanitizeAttachmentsForModel([image, pdf], policy);
    const twice = await sanitizeAttachmentsForModel(once, policy);

    expect(twice).toEqual(once);
    // Once, and the bytes it was attached with: the pinned copy, never the file the name now holds.
    expect(read).toEqual([pinnedUpload(sha256Hex(new TextEncoder().encode('fake-png-bytes')), 'image/png')]);
  });

  test('one upload is bounded wherever it lands', async () => {
    const { vfs } = countingVfs();
    const bound = PLATFORM_LIMITS['upload.file_bytes'].value;

    await expect(placeUpload({ vfs }, 'huge.bin', 'application/octet-stream', new Uint8Array(bound + 1))).rejects.toMatchObject({ code: 'bad_input' });
  });

  test('an upload deleted since it was sent is still shown as it was attached', async () => {
    const { vfs } = countingVfs();
    const admitted = await upload(vfs, 'gone.pdf', PDF_BYTES);
    const before = await sanitizeAttachmentsForModel([admitted], { accepts: accepts('pdf'), vfs });

    await vfs.unlink('/uploads/gone.pdf');
    const after = await sanitizeAttachmentsForModel([admitted], { accepts: accepts('pdf'), vfs });

    expect(after).toEqual(before);
  });

  test('a part from before attachments were pinned names a file deleted since as gone, not read', async () => {
    const { vfs } = countingVfs();
    const { path } = await placeUpload({ vfs }, 'gone.pdf', 'application/pdf', PDF_BYTES);
    const unpinned: ModelMessage = { role: 'user', content: [uploadPart({ filename: 'gone.pdf', mediaType: 'application/pdf', path })] };

    await vfs.unlink(path);
    const [out] = await sanitizeAttachmentsForModel([unpinned], { accepts: accepts('pdf'), vfs });

    expect(textParts(out)[0]?.text).toBe('[Attachment gone.pdf (application/pdf) was saved to /uploads/gone.pdf; it is no longer there]');
  });
});

// Owner report 2026-11-25: three phone photos (1.7-2.5 MB) made every step of a workspace's chat exceed its isolate's
// memory, since each step sent them at full size; a model reads a 12 MP photo at about 3.6 MP.
describe('an image is shown at the size a model reads', () => {
  const PHOTO = new Uint8Array(2_400_000).map((_, at) => at % 251);
  const SMALL = new Uint8Array([1, 2, 3]);
  /** A fitter that shrinks anything over a megabyte, as the Images service shrinks a photo over Claude's native size. */
  const fit: ImageFitter = async (bytes) => (bytes.byteLength > 1_000_000 ? { bytes: SMALL, mediaType: FITTED_MEDIA_TYPE } : null);

  /** What each step sends of the message's image, and its type. */
  const sent = async (vfs: VFS, message: ModelMessage): Promise<{ bytes: number; mediaType: string | undefined }> => {
    const [out] = await sanitizeAttachmentsForModel([message], { accepts: accepts('image'), vfs });
    const part = Array.isArray(out?.content) ? out.content.find((each) => each.type === 'file') : undefined;
    const data = part?.type === 'file' ? part.data : undefined;

    return { bytes: data instanceof Uint8Array ? data.byteLength : -1, mediaType: part?.type === 'file' ? part.mediaType : undefined };
  };

  const attached = async (vfs: VFS, files: { readonly fit?: ImageFitter }, bytes: Uint8Array): Promise<ModelMessage> => ({
    role: 'user',
    content: [uploadPart({ filename: 'IMG_5482.jpeg', mediaType: 'image/jpeg', ...await placeUpload({ vfs, ...files }, 'IMG_5482.jpeg', 'image/jpeg', bytes) })],
  });

  test('a photo larger than a model reads is sent fitted every step; one that fits, and the file to work on, as attached', async () => {
    const { vfs } = countingVfs();
    const photo = await attached(vfs, { fit }, PHOTO);

    expect(await sent(vfs, photo)).toEqual({ bytes: SMALL.byteLength, mediaType: FITTED_MEDIA_TYPE });
    expect(await sent(vfs, photo)).toEqual({ bytes: SMALL.byteLength, mediaType: FITTED_MEDIA_TYPE });
    expect((await vfs.readFile('/uploads/IMG_5482.jpeg')).byteLength).toBe(PHOTO.byteLength);

    const { vfs: fits } = countingVfs();
    const small = await attached(fits, { fit }, SMALL);

    expect(await sent(fits, small)).toEqual({ bytes: SMALL.byteLength, mediaType: 'image/jpeg' });
  });

  test('a photo the image service refuses to fit is kept, and shown as attached', async () => {
    const { vfs } = countingVfs();
    const photo = await attached(vfs, { fit: async () => { throw new Error('IMAGES_TRANSFORM_ERROR 9422'); } }, PHOTO);

    expect(await sent(vfs, photo)).toEqual({ bytes: PHOTO.byteLength, mediaType: 'image/jpeg' });
    expect((await vfs.readFile('/uploads/IMG_5482.jpeg')).byteLength).toBe(PHOTO.byteLength);
  });

  test('a photo attached before images were fitted is sent fitted once the workspace fits its pins', async () => {
    const { vfs } = countingVfs();
    const before = await attached(vfs, {}, PHOTO);

    expect(await sent(vfs, before)).toEqual({ bytes: PHOTO.byteLength, mediaType: 'image/jpeg' });
    expect(await fitPinnedImages({ vfs }, fit)).toBe(1);
    expect(await sent(vfs, before)).toEqual({ bytes: SMALL.byteLength, mediaType: FITTED_MEDIA_TYPE });
    expect(await fitPinnedImages({ vfs }, fit)).toBe(0);
  });
});

describe('the spill-directory mkdir failure is classified, not substring-matched', () => {
  function vfsWhoseMkdirThrows(failure: Error): VFS {
    const inner = createMemoryVFS(new Database(':memory:'));

    return {
      ...inner,
      readFile: (p) => inner.readFile(p),
      writeFile: (p, d) => inner.writeFile(p, d),
      mkdir: async () => { throw failure; },
    };
  }

  test('an EEXIST-shaped mkdir failure is tolerated and the sanitize flow proceeds', async () => {
    const vfs = vfsWhoseMkdirThrows(Object.assign(new Error('EEXIST: file already exists'), { code: 'EEXIST' }));
    const out = await sanitizeAttachmentsForModel([pdfMessage()], { accepts: accepts(), vfs });
    const stored = await vfs.readFile(savedPath(textParts(out[0])[0].text));
    expect(stored instanceof Uint8Array ? Array.from(stored) : stored).toEqual(Array.from(PDF_BYTES));
  });

  test('a parent-directory mkdir failure propagates with its cause, not as a later writeFile error', async () => {
    const cause = Object.assign(new Error('parent directory does not exist'), { code: 'ENOENT' });
    const vfs = vfsWhoseMkdirThrows(cause);

    try {
      await sanitizeAttachmentsForModel([pdfMessage()], { accepts: accepts(), vfs });
    } catch (err) {
      if (!(err instanceof KinuError)) throw err;
      expect(err.cause).toBe(cause);
      expect(renderCauseChain(err)).toContain('parent directory does not exist');

      return;
    }

    throw new Error('expected a classified KinuError');
  });
});

describe('acceptedMediaForModel', () => {
  test('workers-ai (openai-compatible wire) is capped to image even if the catalog claims pdf', () => {
    expect([...acceptedMediaForModel({ spec: 'workers-ai/@cf/meta/llama-4-scout-17b-16e-instruct', catalogInputModalities: ['text', 'image', 'pdf'] })])
      .toEqual(['image']);
  });

  test('a text-only catalog model accepts no media at all (the glm-5.2 case)', () => {
    expect(acceptedMediaForModel({ spec: 'workers-ai/@cf/zai-org/glm-5.2', catalogInputModalities: ['text'] }).size).toBe(0);
  });

  test('anthropic/openai models that genuinely accept PDFs pass them', () => {
    const anthropic = acceptedMediaForModel({ spec: 'anthropic/claude-opus-4-7', catalogInputModalities: ['text', 'image', 'pdf'] });
    expect(anthropic.has('pdf')).toBe(true);
    expect(anthropic.has('image')).toBe(true);
    expect(acceptedMediaForModel({ spec: 'anthropic/claude-opus-4-7' }).has('pdf')).toBe(true);
  });

  // The SufficientKoala audit: the gateway serves an author's model over the author's own API, and its PDFs were refused.
  test("a gateway's Claude or GPT route accepts what the author's own API does; its chat route only images", () => {
    const pdf = (spec: string) => acceptedMediaForModel({ spec, catalogInputModalities: ['text', 'image', 'pdf'] }).has('pdf');

    expect(['my-gateway/anthropic/claude-opus-4.7', 'my-gateway/openai/gpt-6.1', 'my-gateway/workers-ai/@cf/zai-org/glm-5.3'].map(pdf))
      .toEqual([true, true, false]);
  });

  test('unknown providers/models fall back to the conservative text+image default', () => {
    expect([...acceptedMediaForModel({ spec: 'some-catalog-provider/model' })]).toEqual(['image']);
    expect([...acceptedMediaForModel({})]).toEqual(['image']);
  });
});
