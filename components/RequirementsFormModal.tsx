"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type AnimationEvent,
} from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2, X } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import {
  DAY_TH,
  buildRequirementsText,
  countFormConstraints,
  emptyRequirementsForm,
  emptyTimedRow,
  findSubjectRoomLockConflicts,
  type DayCode,
  countByCategory,
  firstFilledCategory,
  formOptionsFromUploadState,
  type ParsedUploadState,
  type RequirementsCategory,
  type RequirementsFormState,
  type TimePreset,
  type TimedConstraintRow,
} from "../services/uploadService";

export type RequirementsFormModalProps = {
  open: boolean;
  onClose: () => void;
  onApply: (text: string, form: RequirementsFormState) => void;
  initialForm?: RequirementsFormState;
  /** Tab to show on open; defaults to the first category that has items */
  initialCategory?: RequirementsCategory;
  /** Set when `initialForm` was derived from the free-text AI Prompt */
  importInfo?: { mapped: number; unmapped: number } | null;
  state: ParsedUploadState;
};

const DAYS: DayCode[] = ["MON", "TUE", "WED", "THU", "FRI"];

const fieldClass =
  "mt-1 min-h-[44px] w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-600/50 focus:ring-2 focus:ring-emerald-600/15";

/** Keep a value imported from the prompt selectable even if it is not in the upload. */
function withCurrent(options: string[], current: string | undefined): string[] {
  const v = (current ?? "").trim();
  return v && !options.includes(v) ? [v, ...options] : options;
}

function TimedRowsEditor({
  rows,
  onChange,
  targetLabel,
  targetOptions,
  targetPlaceholder,
  roomOptions,
  disabled,
}: {
  rows: TimedConstraintRow[];
  onChange: (next: TimedConstraintRow[]) => void;
  targetLabel: string;
  targetOptions: string[];
  targetPlaceholder: string;
  /** When set, each row shows a room picker (subject locks) */
  roomOptions?: string[];
  disabled?: boolean;
}) {
  const { t } = useLanguage();

  const update = (id: string, patch: Partial<TimedConstraintRow>) => {
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  return (
    <div className="space-y-3">
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50 px-3 py-3 text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-400">
          {t("reqForm.emptyRows")}
        </p>
      ) : null}
      {rows.map((row) => (
        <div
          key={row.id}
          className="rounded-lg border border-zinc-200/80 bg-zinc-50/60 p-3 dark:border-zinc-700 dark:bg-zinc-900/40"
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {targetLabel}
              </span>
              {targetOptions.length > 0 ? (
                <select
                  value={row.target}
                  disabled={disabled}
                  onChange={(e) => update(row.id, { target: e.target.value })}
                  className={fieldClass}
                >
                  <option value="">{targetPlaceholder}</option>
                  {withCurrent(targetOptions, row.target).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={row.target}
                  disabled={disabled}
                  placeholder={targetPlaceholder}
                  onChange={(e) => update(row.id, { target: e.target.value })}
                  className={fieldClass}
                />
              )}
            </label>
            {roomOptions ? (
              <label className="block sm:col-span-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t("reqForm.roomForSubject")}
                </span>
                <select
                  value={row.room ?? ""}
                  disabled={disabled}
                  onChange={(e) => update(row.id, { room: e.target.value })}
                  className={fieldClass}
                >
                  <option value="">{t("reqForm.roomForSubjectPick")}</option>
                  {withCurrent(roomOptions, row.room).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {t("reqForm.day")}
              </span>
              <select
                value={row.day}
                disabled={disabled}
                onChange={(e) =>
                  update(row.id, { day: e.target.value as DayCode | "" })
                }
                className={fieldClass}
              >
                <option value="">{t("reqForm.dayPick")}</option>
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {DAY_TH[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {t("reqForm.time")}
              </span>
              <select
                value={row.time}
                disabled={disabled}
                onChange={(e) =>
                  update(row.id, { time: e.target.value as TimePreset })
                }
                className={fieldClass}
              >
                <option value="morning">{t("reqForm.time.morning")}</option>
                <option value="afternoon">{t("reqForm.time.afternoon")}</option>
                <option value="all">{t("reqForm.time.all")}</option>
                <option value="custom">{t("reqForm.time.custom")}</option>
              </select>
            </label>
            {row.time === "custom" ? (
              <>
                <label className="block">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    {t("reqForm.startTime")}
                  </span>
                  <input
                    type="time"
                    value={row.startTime}
                    disabled={disabled}
                    onChange={(e) =>
                      update(row.id, { startTime: e.target.value })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    {t("reqForm.endTime")}
                  </span>
                  <input
                    type="time"
                    value={row.endTime}
                    disabled={disabled}
                    onChange={(e) =>
                      update(row.id, { endTime: e.target.value })
                    }
                    className={fieldClass}
                  />
                </label>
              </>
            ) : null}
          </div>
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange(rows.filter((r) => r.id !== row.id))}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              {t("reqForm.remove")}
            </button>
          </div>
        </div>
      ))}
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange([...rows, emptyTimedRow()])}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-700 hover:border-emerald-500/40 hover:bg-emerald-50/40 disabled:opacity-40"
      >
        <Plus className="h-4 w-4" aria-hidden />
        {t("reqForm.addRow")}
      </button>
    </div>
  );
}

export function RequirementsFormModal({
  open,
  onClose,
  onApply,
  initialForm,
  initialCategory,
  importInfo,
  state,
}: RequirementsFormModalProps) {
  const { t } = useLanguage();
  const [form, setForm] = useState<RequirementsFormState>(
    initialForm ?? emptyRequirementsForm()
  );
  const [category, setCategory] = useState<RequirementsCategory>(
    () =>
      initialCategory ??
      firstFilledCategory(initialForm ?? emptyRequirementsForm()) ??
      "teacher"
  );

  const backdropRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(open);
  const [closing, setClosing] = useState(false);
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    if (!open) return;
    setShown(true);
    setClosing(false);
    setIdle(false);
  }, [open]);

  useEffect(() => {
    if (open || !shown) return;
    setClosing(true);
  }, [open, shown]);

  const finishClose = useCallback(() => {
    setShown(false);
    setClosing(false);
    setIdle(false);
    onClose();
  }, [onClose]);

  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
  }, [closing]);

  useEffect(() => {
    if (!open) return;
    const start = initialForm ?? emptyRequirementsForm();
    setForm(start);
    setCategory(initialCategory ?? firstFilledCategory(start) ?? "teacher");
  }, [open, initialForm, initialCategory]);

  useEffect(() => {
    if (!shown) return;
    const body = document.body;
    const html = document.documentElement;
    const scrollY = window.scrollY;
    const prev = {
      bodyOverflow: body.style.overflow,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyWidth: body.style.width,
      htmlOverflow: html.style.overflow,
    };
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    html.style.overflow = "hidden";
    const pageLenis = (
      window as Window & {
        __teambruLenis?: {
          stop: () => void;
          start: () => void;
          virtualScroll?: {
            element: EventTarget;
            onWheel: (event: WheelEvent) => void;
            onTouchStart: (event: TouchEvent) => void;
            onTouchMove: (event: TouchEvent) => void;
            onTouchEnd: (event: TouchEvent) => void;
          };
        };
      }
    ).__teambruLenis;
    pageLenis?.stop();
    // Lenis listens for wheel on window with passive:false, which forces every
    // nested scroller onto the main thread. Drop those listeners while the
    // dialog is open so the list can scroll on the compositor at 144Hz.
    const vs = pageLenis?.virtualScroll;
    const wheelOpts: AddEventListenerOptions = { passive: false };
    if (vs) {
      vs.element.removeEventListener(
        "wheel",
        vs.onWheel as EventListener,
        wheelOpts
      );
      vs.element.removeEventListener(
        "touchstart",
        vs.onTouchStart as EventListener,
        wheelOpts
      );
      vs.element.removeEventListener(
        "touchmove",
        vs.onTouchMove as EventListener,
        wheelOpts
      );
      vs.element.removeEventListener(
        "touchend",
        vs.onTouchEnd as EventListener,
        wheelOpts
      );
    }
    const backdrop = backdropRef.current;
    const blockBackdrop = (event: Event) => {
      event.preventDefault();
    };
    backdrop?.addEventListener("wheel", blockBackdrop, wheelOpts);
    backdrop?.addEventListener("touchmove", blockBackdrop, wheelOpts);

    return () => {
      backdrop?.removeEventListener("wheel", blockBackdrop);
      backdrop?.removeEventListener("touchmove", blockBackdrop);
      if (vs) {
        vs.element.addEventListener(
          "wheel",
          vs.onWheel as EventListener,
          wheelOpts
        );
        vs.element.addEventListener(
          "touchstart",
          vs.onTouchStart as EventListener,
          wheelOpts
        );
        vs.element.addEventListener(
          "touchmove",
          vs.onTouchMove as EventListener,
          wheelOpts
        );
        vs.element.addEventListener(
          "touchend",
          vs.onTouchEnd as EventListener,
          wheelOpts
        );
      }
      body.style.overflow = prev.bodyOverflow;
      body.style.position = prev.bodyPosition;
      body.style.top = prev.bodyTop;
      body.style.width = prev.bodyWidth;
      html.style.overflow = prev.htmlOverflow;
      window.scrollTo(0, scrollY);
      pageLenis?.start();
    };
  }, [shown]);

  useEffect(() => {
    if (!open) return;
    const scroller = scrollRef.current;
    if (scroller) scroller.scrollTop = 0;
  }, [open, category]);

  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, requestClose]);

  const onSheetAnimEnd = (event: AnimationEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (closing) {
      finishClose();
      return;
    }
    setIdle(true);
  };

  const {
    teachers: teacherOptions,
    rooms: roomOptions,
    groups: groupOptions,
    subjects: subjectOptions,
  } = useMemo(() => formOptionsFromUploadState(state), [state]);
  const activityRoomChoices = useMemo(
    () => [
      ...form.activityOnlyRooms.filter((r) => !roomOptions.includes(r)),
      ...roomOptions,
    ],
    [form.activityOnlyRooms, roomOptions]
  );

  const previewText = useMemo(() => buildRequirementsText(form), [form]);
  const count = countFormConstraints(form);
  const categoryCounts = useMemo(() => countByCategory(form), [form]);
  const roomConflicts = useMemo(
    () => findSubjectRoomLockConflicts(form),
    [form]
  );
  const hasRoomConflict = roomConflicts.length > 0;

  const categories: Array<{ id: RequirementsCategory; label: string }> = [
    { id: "teacher", label: t("reqForm.cat.teacher") },
    { id: "room", label: t("reqForm.cat.room") },
    { id: "group", label: t("reqForm.cat.group") },
    { id: "activity", label: t("reqForm.cat.activity") },
    { id: "subject", label: t("reqForm.cat.subject") },
    { id: "defaultRoom", label: t("reqForm.cat.defaultRoom") },
    { id: "notes", label: t("reqForm.cat.notes") },
  ];

  if (!shown || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[70] flex items-end justify-center overscroll-none md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="req-form-title"
    >
      <button
        ref={backdropRef}
        type="button"
        className={`req-form-backdrop absolute inset-0${closing ? " is-closing" : ""}`}
        aria-label={t("reqForm.close")}
        onClick={requestClose}
        disabled={closing}
      />
      <aside
        onAnimationEnd={onSheetAnimEnd}
        className={`req-form-panel relative flex max-h-[92dvh] min-h-0 w-full flex-col overflow-hidden rounded-t-2xl border border-zinc-200 bg-white pb-safe shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 md:max-h-[min(90vh,880px)] md:max-w-2xl md:rounded-2xl md:pb-0${closing ? " is-closing" : idle ? " req-form-panel--idle" : ""}`}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-zinc-200 md:hidden dark:bg-zinc-700" />
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand">
              {t("reqForm.badge")}
            </p>
            <h2
              id="req-form-title"
              className="font-display mt-0.5 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg"
            >
              {t("reqForm.title")}
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {t("reqForm.subtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={closing}
            className="ui-btn inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-transparent text-zinc-500 hover:bg-zinc-50 disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div
          className="flex shrink-0 gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain border-b border-zinc-200/80 px-3 py-2 scrollbar-thin"
        >
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={
                category === c.id
                  ? "shrink-0 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-semibold text-white"
                  : "shrink-0 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              }
            >
              {c.label}
              {categoryCounts[c.id] > 0 ? (
                <span
                  className={
                    category === c.id
                      ? "ml-1.5 inline-block rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] leading-none tabular-nums"
                      : "ml-1.5 inline-block rounded-full bg-emerald-600/10 px-1.5 py-0.5 text-[10px] leading-none tabular-nums text-emerald-700 dark:text-emerald-300"
                  }
                >
                  {categoryCounts[c.id]}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        {importInfo ? (
          <div
            className="border-b border-sky-500/20 bg-sky-500/5 px-4 py-2.5 text-xs leading-relaxed text-sky-900 dark:text-sky-100"
            role="status"
          >
            <p className="font-semibold">
              {t("reqForm.imported", { n: importInfo.mapped })}
            </p>
            {importInfo.unmapped > 0 ? (
              <p className="mt-0.5">
                {t("reqForm.importedNotes", { n: importInfo.unmapped })}
              </p>
            ) : null}
            <p className="mt-0.5 text-sky-800/80 dark:text-sky-200/80">
              {t("reqForm.importedHint")}
            </p>
          </div>
        ) : null}

        <div
          ref={scrollRef}
          data-lenis-prevent=""
          data-lenis-prevent-wheel=""
          data-lenis-prevent-touch=""
          className="req-form-scroll min-h-0 flex-1"
        >
        <div key={category} className="space-y-3 p-4">
          {category === "teacher" ? (
            <>
              <p className="text-sm text-zinc-600">{t("reqForm.help.teacher")}</p>
              <TimedRowsEditor
                rows={form.teacherOff}
                targetLabel={t("reqForm.teacher")}
                targetOptions={teacherOptions}
                targetPlaceholder={t("reqForm.teacherPick")}
                onChange={(teacherOff) => setForm((f) => ({ ...f, teacherOff }))}
              />
            </>
          ) : null}

          {category === "room" ? (
            <>
              <p className="text-sm text-zinc-600">{t("reqForm.help.room")}</p>
              <TimedRowsEditor
                rows={form.roomOff}
                targetLabel={t("reqForm.room")}
                targetOptions={roomOptions}
                targetPlaceholder={t("reqForm.roomPick")}
                onChange={(roomOff) => setForm((f) => ({ ...f, roomOff }))}
              />
            </>
          ) : null}

          {category === "group" ? (
            <>
              <p className="text-sm text-zinc-600">{t("reqForm.help.group")}</p>
              <TimedRowsEditor
                rows={form.groupOff}
                targetLabel={t("reqForm.group")}
                targetOptions={groupOptions}
                targetPlaceholder={t("reqForm.groupPick")}
                onChange={(groupOff) => setForm((f) => ({ ...f, groupOff }))}
              />
            </>
          ) : null}

          {category === "activity" ? (
            <>
              <p className="text-sm text-zinc-600">{t("reqForm.help.activity")}</p>
              <div className="space-y-2">
                {activityRoomChoices.map((room) => {
                  const checked = form.activityOnlyRooms.includes(room);
                  return (
                    <label
                      key={room}
                      className="flex min-h-[44px] items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-sm text-zinc-800"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setForm((f) => ({
                            ...f,
                            activityOnlyRooms: e.target.checked
                              ? [...f.activityOnlyRooms, room]
                              : f.activityOnlyRooms.filter((r) => r !== room),
                          }));
                        }}
                        className="h-4 w-4 rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500/30"
                      />
                      <span className="font-medium">{room}</span>
                      <span className="text-xs text-zinc-500">
                        {t("reqForm.activityOnlyHint")}
                      </span>
                    </label>
                  );
                })}
                {activityRoomChoices.length === 0 ? (
                  <p className="text-sm text-zinc-500">{t("reqForm.noRooms")}</p>
                ) : null}
              </div>
            </>
          ) : null}

          {category === "subject" ? (
            <>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {t("reqForm.help.subject")}
              </p>
              <TimedRowsEditor
                rows={form.subjectLocks}
                targetLabel={t("reqForm.subject")}
                targetOptions={subjectOptions}
                targetPlaceholder={t("reqForm.subjectPick")}
                roomOptions={roomOptions}
                onChange={(subjectLocks) =>
                  setForm((f) => ({ ...f, subjectLocks }))
                }
              />
            </>
          ) : null}

          {category === "defaultRoom" ? (
            <>
              <p className="text-sm text-zinc-600">
                {t("reqForm.help.defaultRoom")}
              </p>
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t("reqForm.defaultRoom")}
                </span>
                <select
                  value={form.defaultRoom}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, defaultRoom: e.target.value }))
                  }
                  className={fieldClass}
                >
                  <option value="">{t("reqForm.roomPick")}</option>
                  {withCurrent(roomOptions, form.defaultRoom).map((room) => (
                    <option key={room} value={room}>
                      {room}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : null}

          {category === "notes" ? (
            <>
              <p className="text-sm text-zinc-600">{t("reqForm.help.notes")}</p>
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t("reqForm.notes")}
                </span>
                <textarea
                  value={form.extraNotes}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, extraNotes: e.target.value }))
                  }
                  rows={5}
                  placeholder={t("reqForm.notesPlaceholder")}
                  className={`${fieldClass} resize-y`}
                />
              </label>
            </>
          ) : null}

          {hasRoomConflict ? (
            <div
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2"
              role="alert"
            >
              <p className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                {t("reqForm.roomConflictBlock", { n: roomConflicts.length })}
              </p>
              <ul className="mt-1 space-y-0.5 text-xs leading-relaxed text-rose-900/90 dark:text-rose-200/90">
                {roomConflicts.map((c, i) => (
                  <li key={`${c.room}-${c.day}-${i}`}>
                    {t("reqForm.roomConflict", {
                      room: c.room,
                      day: DAY_TH[c.day],
                      a: c.subjectA,
                      b: c.subjectB,
                    })}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {previewText ? (
            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2">
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {t("reqForm.preview", { n: count })}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-emerald-950/80 dark:text-emerald-100/85">
                {previewText}
              </p>
            </div>
          ) : null}
        </div>
        </div>

        <div className="flex shrink-0 flex-col gap-2 border-t border-zinc-200/80 p-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={requestClose}
            disabled={closing}
            className="ui-btn min-h-[44px] rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            {t("reqForm.cancel")}
          </button>
          <button
            type="button"
            disabled={hasRoomConflict}
            onClick={() => {
              if (hasRoomConflict) return;
              onApply(previewText, form);
              requestClose();
            }}
            className="ui-btn min-h-[44px] rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t("reqForm.apply", { n: count })}
          </button>
        </div>
      </aside>
    </div>,
    document.body
  );
}
