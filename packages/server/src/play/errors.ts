import path from 'node:path';
import { CommandError, PromptError, SetupError, type ServerMessage } from '@trayful/core';
import { PlaytestError } from './playtestFiles.js';

/**
 * The error to send back for a client message that failed: what was wrong with a
 * command, setup, answer or note as it is, anything else as an invalid message.
 */
export function errorReply(err: unknown, requestId?: string): ServerMessage {
  const message =
    err instanceof CommandError ||
    err instanceof SetupError ||
    err instanceof PromptError ||
    err instanceof PlaytestError
      ? err.message
      : `Invalid message: ${errorText(err)}`;
  return { type: 'error', message, requestId };
}

/**
 * What an error says to whoever caused it: its own message, except for a file-system
 * error from Node, whose message names the full path on the computer Trayful runs on.
 * That path is no business of an agent or a guest elsewhere, and on a hosted server it
 * shows how files are stored, so such an error says only what failed, on which file, and its code.
 */
export function errorText(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const { code, syscall, path: file } = err as NodeJS.ErrnoException;
  if (syscall === undefined) return err.message;
  const which = file ? ` "${path.basename(file)}"` : ' a file';
  return `Trayful could not ${syscall}${which}${code ? ` (${code})` : ''}.`;
}
