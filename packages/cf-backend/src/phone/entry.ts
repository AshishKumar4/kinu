/**
 * What the app takes from Kinu, and nothing else reaches the phone: the web client's own hooks and account calls, and
 * the read models both draw from. `scripts/phone-bundle.ts` builds this into one module; the app imports it as `kinu`.
 */

export { ApiError, posted, refusal, request, respond } from '@/lib/http';

export { keepOn } from '@kinu.run/core/utils/kept';

export { nameServer, serverHeaders, serverUrl } from '@kinu.run/core/utils/server-address';

export { useChatOwner, type SendAdmission } from '@/hooks/use-chat-owner';

export { useChatThread } from '@/hooks/use-chat-thread';

export { useActorChat, useKinu } from '@/hooks/use-kinu';

export { useWorkspaceRpc, type ConnectionStatus } from '@/hooks/use-workspace-rpc';

export { useFilteredRoster, useRosterActivity, useWorkspaceRoster, WorkspaceRosterProvider } from '@/hooks/use-workspace-roster';

export { lastValue, useAsyncResource, useReloadWhenMoved, type AsyncResource } from '@/hooks/use-async-resource';

export { useConversationUiState, usePlanApprovedMode } from '@/hooks/use-conversation-ui-state';

export { usePendingAttachments, type ShownAttachment } from '@/hooks/use-pending-attachments';

export { useQueuedSends } from '@/hooks/use-queued-sends';

export { useSteerActions } from '@/hooks/use-steer-actions';

export { useTurnAnnotations } from '@/hooks/use-turn-annotations';

export { useWakeLastOpened, wakeAhead } from '@/hooks/use-wake-ahead';

export { uploadAttachment, uploadHref, uploadOfPart } from '@/lib/attachments-api';


export { useLabelledStep } from '@/hooks/use-labelled-step';


export type { WorkspaceRpc } from '@/lib/workspace-rpc';

export * as account from '@/lib/user-api';

export { getWornTheme, setAccountTheme } from '@/lib/user-api';

export * as drive from '@/lib/drive-api';

export * as mail from '@/lib/mail-api';

export * as shared from '@/lib/shared-api';

export * as explore from '@/lib/explore-api';

export * as limits from '@/lib/limits-api';

export {
  classifyProgrammaticTurn, clockTime, describeToolCall, drawnText, endedMidWork, fmtUsd, groupMessageParts, isPlaceholderMission,
  liveTailRow, mark, needsOnboarding, ownerAsks, partInput, partOutput, partProgramEffects, phaseCalls, phaseTitle, callFailed, readFailureText, redactPayload,
  redactSecrets, rollUpTurn, rowText, segmentBySteers, slatesChanged, splicesSeenOn, summarizeToolCall, systemEventTurn, THEME_TOKENS, DEFAULT_THEME, THEME_LABELS, THEME_NAMES, threadLiveTail, timeAgo, toolCallRunning,
  ADVISOR_SEVERITY_LABEL, countOf, eventSourceLabel, eventVariantLabel, extractPreviewUrl, isBuiltinToolName, isSteeredMessage, keptAdvisorNote, MAIN_AGENT, messageSignalId, parseDrainedEvents, parseProvisionError, slateUiSegments, ASK_OWNER_TOOL, revealMisrepresenting, PLANE, formatContextWindow, providerName,
  APP_ROUTES, MARK, PREVIEW_ENTRY_PATH, workspaceRoute, answerTree, messageTime, promoteSlateLinks, slatePreview, CLAUDE_CRED_KEY, CODEX_CRED_KEY, galleryPicturePath, limitHeading, limitWindowText, SPEND_SOURCE_LABEL, usageTotal, watchingLine, taskSettled, taskTreePhase, toolRunSummary, turnFailure, turnFailureFacts, workspaceDisplayTitle, writtenTitles,
} from '@kinu.run/core';

export type {
  AccountMemoryProposal, JsonValue, AgentTaskTree, ExploreItem, LimitReading, LimitWindow, MailMessageView, MailThreadSummary, MailView, AnyToolPart, ExecutorInfo, FileDiff, ListedBackgroundJob, MemoryEntry, ModelMenuEntry, ReviewAnnotation, ShellApprovalMode, SlateSummary, TriggerView, WorkspaceWork, PendingConsent, PlanReview, ReasoningEffort, AskedQuestions, AskingAgent, BackgroundJob, ClassifiedProgrammaticTurn, InlineSteer, RunStep, SubagentActivityEvent, Transcript, OwnerAnswer, OwnerAsk, OwnerQuestion, PanelAgent, PartBlock, PendingAction, RosterEntry, SignalCard, ThemeName, WorkMode,
} from '@kinu.run/core';

export { getToolName, isToolUIPart, type FileUIPart, type UIMessage } from 'ai';

export { detachPromise } from '@kinu.run/core/obs';

