import { Injectable, signal } from '@angular/core';
import {
  AgentChatMessage,
  TaskAgentLastQuerySnapshot,
  TaskAgentPendingAction,
} from './task-agent.model';

const createMessageId = (): string =>
  `msg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

@Injectable({ providedIn: 'root' })
export class TaskAgentSessionService {
  readonly messages = signal<AgentChatMessage[]>([]);
  readonly pendingAction = signal<TaskAgentPendingAction | null>(null);
  readonly lastQuerySnapshot = signal<TaskAgentLastQuerySnapshot | null>(null);
  readonly isProcessing = signal(false);

  addUserMessage(content: string): void {
    this._appendMessage('user', content);
  }

  addAssistantMessage(content: string): void {
    this._appendMessage('assistant', content);
  }

  setPendingAction(action: TaskAgentPendingAction | null): void {
    this.pendingAction.set(action);
  }

  setLastQuerySnapshot(snapshot: TaskAgentLastQuerySnapshot | null): void {
    this.lastQuerySnapshot.set(snapshot);
  }

  clearPendingAction(): void {
    this.pendingAction.set(null);
  }

  resetConversation(): void {
    this.messages.set([]);
    this.pendingAction.set(null);
    this.lastQuerySnapshot.set(null);
    this.isProcessing.set(false);
  }

  private _appendMessage(role: AgentChatMessage['role'], content: string): void {
    const trimmed = content.trim();
    if (!trimmed) {
      return;
    }
    this.messages.update((msgs) => [
      ...msgs,
      {
        id: createMessageId(),
        role,
        content: trimmed,
        createdAt: Date.now(),
      },
    ]);
  }
}
