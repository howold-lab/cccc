import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { sendMessage } from "../../services/api/context";
import { fetchLedgerTail } from "../../services/api/messaging";
import type { ChatMessageData, LedgerEvent } from "../../types";
import { newClientId } from "../../utils/clientId";
import { oneLine } from "./plainText";
import { useAge } from "./useAge";
import type { BoardTask } from "./useTaskOverviewData";

/**
 * Focused task context drawer on the task board:
 * shows notes/outcome, checklist steps, recent Group chat context, and a direct decision composer.
 */
export function TaskDetailDrawer({
  entry,
  groupTitle,
  readOnly,
  onClose,
  onOpenGroup,
  onOpenForm,
}: {
  entry: BoardTask;
  groupTitle: string;
  readOnly: boolean;
  onClose: () => void;
  onOpenGroup: (groupId: string) => void;
  onOpenForm?: (groupId: string, taskId: string) => void;
}) {
  const { t } = useTranslation("layout");
  const age = useAge();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { task } = entry;
  const [recent, setRecent] = useState<LedgerEvent[]>([]);
  const [loadingChat, setLoadingChat] = useState(true);
  const [decision, setDecision] = useState("");
  const [sending, setSending] = useState(false);
  const [sentNote, setSentNote] = useState("");
  const [sendError, setSendError] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();
    let stopped = false;
    setLoadingChat(true);
    setRecent([]);
    setDecision("");
    setSentNote("");
    setSendError(false);

    const load = async () => {
      const tail = await fetchLedgerTail(entry.groupId, 16, {
        includeStatuses: false,
        signal: controller.signal,
      }).catch(() => null);
      if (stopped) return;
      if (tail?.ok) {
        const chats = tail.result.events
          .filter((ev) => ev.kind === "chat.message")
          .filter((ev) => String(((ev.data ?? {}) as ChatMessageData).text || "").trim())
          .slice(-5)
          .reverse();
        setRecent(chats);
      }
      setLoadingChat(false);
    };
    void load();
    return () => {
      stopped = true;
      controller.abort();
    };
  }, [entry.groupId, task.id]);

  const checklist = (task.checklist ?? []).filter((item) => String(item.text || "").trim());
  const reason =
    entry.waitingOn === "user"
      ? t("overview.tasks.waitingUser")
      : entry.waitingOn === "actor"
        ? t("overview.tasks.waitingActor")
        : entry.waitingOn === "external"
          ? t("overview.tasks.waitingExternal")
          : entry.blockedBy.length
            ? t("overview.tasks.blockedBy", { ids: entry.blockedBy.join(", ") })
            : "";

  const quickDecisions = [
    t("overview.tasks.drawer.quickContinue"),
    t("overview.tasks.drawer.quickFollowRec"),
    t("overview.tasks.drawer.quickPause"),
    t("overview.tasks.drawer.quickStatus"),
  ];

  const submit = async (raw: string) => {
    const body = raw.trim();
    if (!body || sending || readOnly) return;
    setSending(true);
    setSendError(false);
    setSentNote("");
    const header = `[${task.id}: ${task.title || task.id}]`;
    const fullText = `${header}\n${body}`;
    const to = task.assignee ? [task.assignee] : [];
    const response = await sendMessage(
      entry.groupId,
      fullText,
      to,
      undefined,
      "send",
      newClientId(),
    ).catch(() => null);
    setSending(false);
    if (!response?.ok) {
      setSendError(true);
      return;
    }
    setDecision("");
    setSentNote(
      task.assignee
        ? t("overview.tasks.drawer.sentToAssignee", { group: groupTitle, assignee: task.assignee })
        : t("overview.tasks.drawer.sentToGroup", { group: groupTitle }),
    );
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
      data-task-drawer-backdrop
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={task.title || task.id}
        className="flex h-full w-full max-w-[540px] flex-col"
        onClick={(event) => event.stopPropagation()}
        data-task-drawer
      >
        <header
          className="flex shrink-0 items-center gap-2 px-5 py-3.5"
          data-task-drawer-header
        >
          <span className="rounded px-1.5 py-0.5 font-mono text-[11px] font-medium" data-board-group>
            {task.id}
          </span>
          <span className="truncate rounded-full px-2.5 py-0.5 text-xs" data-board-group>
            {groupTitle}
          </span>
          <span className="rounded-full px-2 py-0.5 text-[11px] font-medium" data-task-drawer-status={entry.column}>
            {t(`overview.tasks.columns.${entry.column}`)}
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => onOpenGroup(entry.groupId)}
              className="text-[var(--color-accent-secondary)] hover:underline"
              data-task-drawer-open-group
            >
              {t("overview.openInGroup")} ›
            </button>
            {onOpenForm ? (
              <button
                type="button"
                onClick={() => onOpenForm(entry.groupId, task.id)}
                className="text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]"
                data-task-drawer-open-form
              >
                {t("overview.tasks.drawer.editForm")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label={t("overview.ask.close")}
              className="rounded-md px-1.5 py-0.5 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]"
              data-task-drawer-close
            >
              ✕
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
          <div>
            <h2 className="text-[17px] font-semibold leading-snug text-[var(--color-text-primary)]">
              {task.title || task.id}
            </h2>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-text-tertiary)]">
              <span>{task.assignee || t("overview.tasks.unassigned")}</span>
              {task.updated_at ? (
                <>
                  <span>·</span>
                  <span>{t("overview.tasks.since", { age: age(task.updated_at) })}</span>
                </>
              ) : null}
              {reason ? (
                <>
                  <span>·</span>
                  <span data-board-reason>{reason}</span>
                </>
              ) : null}
            </p>
          </div>

          {task.outcome ? (
            <section className="grid gap-1.5" data-task-drawer-section>
              <h3 className="text-xs font-medium text-[var(--color-text-tertiary)]">
                {t("overview.tasks.drawer.outcome")}
              </h3>
              <p
                className="whitespace-pre-wrap break-words rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed"
                data-task-drawer-card
              >
                {task.outcome}
              </p>
            </section>
          ) : null}

          <section className="grid gap-1.5" data-task-drawer-section>
            <h3 className="text-xs font-medium text-[var(--color-text-tertiary)]">
              {t("overview.tasks.drawer.context")}
            </h3>
            {task.notes ? (
              <p
                className="whitespace-pre-wrap break-words rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed"
                data-task-drawer-card
              >
                {task.notes}
              </p>
            ) : (
              <p className="text-xs text-[var(--color-text-tertiary)]">
                {t("overview.tasks.drawer.noNotes")}
              </p>
            )}
          </section>

          {checklist.length > 0 ? (
            <section className="grid gap-2" data-task-drawer-section>
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-medium text-[var(--color-text-tertiary)]">
                  {t("overview.tasks.drawer.steps")}
                </h3>
                <span className="ml-auto text-[11.5px] text-[var(--color-text-tertiary)]">
                  {entry.checklistDone}/{entry.checklistTotal}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full" data-board-bar>
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${(entry.checklistDone / entry.checklistTotal) * 100}%` }}
                />
              </div>
              <ul className="grid gap-1.5 rounded-xl p-3" data-task-drawer-card data-task-drawer-steps>
                {checklist.map((item, index) => {
                  const st = item.status || "pending";
                  return (
                    <li
                      key={item.id || `${index}:${item.text}`}
                      className="flex items-start gap-2.5 text-[13px] leading-snug"
                      data-task-step={st}
                    >
                      <span className="mt-[2px] shrink-0 text-xs" aria-hidden="true" data-task-step-icon={st}>
                        {st === "done" ? "✓" : st === "in_progress" ? "●" : "○"}
                      </span>
                      <span className="min-w-0 flex-1 break-words">{item.text}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section className="grid gap-2" data-task-drawer-section>
            <h3 className="text-xs font-medium text-[var(--color-text-tertiary)]">
              {t("overview.tasks.drawer.recentChat")}
            </h3>
            {loadingChat ? (
              <p className="text-xs text-[var(--color-text-tertiary)]">{t("overview.loading")}</p>
            ) : recent.length === 0 ? (
              <p className="text-xs text-[var(--color-text-tertiary)]">
                {t("overview.tasks.drawer.noRecentChat")}
              </p>
            ) : (
              <ul className="grid gap-2" data-task-drawer-chat>
                {recent.map((ev) => {
                  const text = String(((ev.data ?? {}) as ChatMessageData).text || "");
                  return (
                    <li
                      key={String(ev.id)}
                      className="rounded-xl px-3 py-2 text-[12.5px] leading-relaxed"
                      data-task-drawer-card
                    >
                      <div className="mb-0.5 flex items-center gap-2 text-[11px] text-[var(--color-text-tertiary)]">
                        <span className="font-medium text-[var(--color-text-secondary)]">
                          {ev.by === "user" ? t("overview.tasks.drawer.you") : String(ev.by || "")}
                        </span>
                        {ev.ts ? <span>· {age(String(ev.ts))}</span> : null}
                      </div>
                      <p className="line-clamp-3 break-words text-[var(--color-text-secondary)]">
                        {oneLine(text)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <footer className="shrink-0 px-5 py-3.5" data-task-drawer-footer>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {quickDecisions.map((label) => (
              <button
                key={label}
                type="button"
                disabled={readOnly || sending}
                onClick={() => {
                  setDecision(label);
                  inputRef.current?.focus();
                }}
                className="rounded-full border px-2.5 py-0.5 text-[11.5px]"
                data-overview-ask-chip
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              rows={2}
              value={decision}
              disabled={readOnly || sending}
              onChange={(event) => setDecision(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void submit(decision);
                }
              }}
              placeholder={t("overview.tasks.drawer.placeholder", {
                target: task.assignee || groupTitle,
              })}
              className="min-h-[54px] flex-1 resize-none rounded-xl px-3 py-2 text-[13.5px] leading-5 outline-none"
              data-task-drawer-input
            />
            <button
              type="button"
              disabled={readOnly || sending || !decision.trim()}
              onClick={() => void submit(decision)}
              className="shrink-0 rounded-xl px-3.5 py-2 text-xs font-medium"
              data-task-drawer-send
            >
              {sending ? t("overview.sending") : t("overview.tasks.drawer.sendDecision")}
            </button>
          </div>
          {sentNote ? (
            <p className="mt-1.5 text-xs" data-overview-calm data-task-drawer-sent>
              {sentNote}
            </p>
          ) : null}
          {sendError ? (
            <p className="mt-1.5 text-xs text-[var(--color-accent-danger)]">
              {t("overview.sendFailed")}
            </p>
          ) : null}
        </footer>
      </aside>
    </div>
  );
}
