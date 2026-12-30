import React, { useRef, useState } from 'react';
import { ClipboardCopy, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import {
  parseCell,
  parseTsv,
  toTsv,
  type EditableCellOption,
  type EditableCellType,
  type EditableCellValue,
} from '@/utils/tabularText';

export type EditableValues = Record<string, EditableCellValue>;

export interface EditableColumn<Row> {
  id: string;
  header: string;
  type: EditableCellType;
  value: (row: Row) => EditableCellValue;
  options?: EditableCellOption[];
  /** Omit for a column that is always editable. */
  editable?: (row: Row) => boolean;
  /** Marks a value the user set in place of the calculated one. */
  overridden?: (row: Row) => boolean;
  /** A new row is saved once every required column has a value. */
  required?: boolean;
  /** Whether a saved cell may be emptied. Defaults to every column that is not required. */
  clearable?: (row: Row) => boolean;
  /** False for columns a new row cannot set, such as calculated amounts. */
  inNewRow?: boolean;
  min?: number;
  max?: number;
  className?: string;
}

export interface EditableRowEdit<Row> {
  row: Row;
  values: EditableValues;
}

interface EditableTableProps<Row> {
  label: string;
  columns: EditableColumn<Row>[];
  rows: Row[];
  getRowId: (row: Row) => string;
  /** Receives only changed cells. Edits are delivered one batch at a time, in order. */
  onEdit: (edits: EditableRowEdit<Row>[]) => Promise<void>;
  /** Reject when the rows were not saved, so they stay in the table as new rows. */
  onAdd?: (rows: EditableValues[]) => Promise<void>;
  addLabel?: string;
  canDelete?: (row: Row) => boolean;
  onDelete?: (row: Row) => Promise<void>;
  renderRowAction?: (row: Row) => React.ReactNode;
}

type DraftRow = { id: string; values: EditableValues };

const CELL_CLASSNAME =
  'h-8 w-full min-w-0 border-0 bg-transparent px-2 text-xs outline-none focus:bg-background focus:ring-2 focus:ring-inset focus:ring-ring';

function cellText(value: EditableCellValue): string {
  return value == null ? '' : String(value);
}

function EditableCell({
  type,
  value,
  options,
  min,
  max,
  label,
  invalid,
  clearable,
  onCommit,
}: {
  type: EditableCellType;
  value: EditableCellValue;
  options?: EditableCellOption[];
  min?: number;
  max?: number;
  label: string;
  invalid: boolean;
  clearable: boolean;
  onCommit: (value: EditableCellValue) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  if (type === 'checkbox') {
    return (
      <input
        type="checkbox"
        data-cell
        aria-label={label}
        checked={value === true}
        onChange={(event) => void onCommit(event.target.checked)}
        className="mx-2 h-4 w-4 align-middle accent-primary"
      />
    );
  }

  if (type === 'select') {
    return (
      <select
        data-cell
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={cellText(value)}
        onChange={(event) => void onCommit(event.target.value === '' ? null : event.target.value)}
        className={cn(CELL_CLASSNAME, 'pr-1', invalid && 'ring-1 ring-inset ring-destructive')}
      >
        {clearable || value == null ? <option value="" /> : null}
        {options?.map((option) => (
          <option key={option.value} value={option.value} className="bg-background text-foreground">
            {option.label}
          </option>
        ))}
      </select>
    );
  }

  const parsed = draft == null ? null : parseCell(draft, { type, options, min, max });
  const accepted = parsed?.ok === true && (clearable || parsed.value != null);
  const showInvalid = invalid || (parsed != null && !accepted);

  return (
    <input
      data-cell
      type={type === 'date' || type === 'time' ? type : 'text'}
      inputMode={type === 'number' ? 'decimal' : undefined}
      aria-label={label}
      aria-invalid={showInvalid || undefined}
      value={draft ?? cellText(value)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (!parsed?.ok || !accepted) return;
        if (parsed.value === value) {
          setDraft(null);
          return;
        }
        const sent = draft;
        void onCommit(parsed.value).finally(() =>
          setDraft((current) => (current === sent ? null : current)),
        );
      }}
      className={cn(
        CELL_CLASSNAME,
        type === 'number' && 'text-right tabular-nums',
        showInvalid && 'ring-1 ring-inset ring-destructive',
      )}
    />
  );
}

export function EditableTable<Row>({
  label,
  columns,
  rows,
  getRowId,
  onEdit,
  onAdd,
  addLabel = 'Add row',
  canDelete,
  onDelete,
  renderRowAction,
}: EditableTableProps<Row>) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  /** Bumped by a grid paste so no cell keeps half-typed text over the pasted value. */
  const [pasteCount, setPasteCount] = useState(0);
  const draftsRef = useRef<DraftRow[]>([]);
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const onEditRef = useRef(onEdit);
  const onAddRef = useRef(onAdd);
  onEditRef.current = onEdit;
  onAddRef.current = onAdd;

  const updateDrafts = (next: DraftRow[]) => {
    draftsRef.current = next;
    setDrafts(next);
  };

  // One write at a time: each save reads what the previous one stored.
  const enqueue = (work: () => Promise<void>): Promise<void> => {
    const result = queueRef.current.then(work);
    queueRef.current = result.catch(() => undefined);
    return result;
  };

  const isComplete = (values: EditableValues) =>
    columns.every((column) => !column.required || values[column.id] != null);

  const submitCompleteDrafts = (ids: string[]) => {
    const ready = draftsRef.current.filter((draft) => ids.includes(draft.id) && isComplete(draft.values));
    if (ready.length === 0) return;
    updateDrafts(draftsRef.current.filter((draft) => !ready.includes(draft)));
    void enqueue(async () => {
      try {
        await onAddRef.current?.(ready.map((draft) => draft.values));
      } catch {
        updateDrafts([...draftsRef.current, ...ready]);
      }
    });
  };

  const isClearable = (column: EditableColumn<Row>, row: Row) =>
    column.clearable ? column.clearable(row) : column.required !== true;

  const focusCell = (rowIndex: number, columnIndex: number) => {
    const cell = bodyRef.current?.querySelector<HTMLElement>(
      `[data-row="${rowIndex}"][data-column="${columnIndex}"] [data-cell]`,
    );
    cell?.focus();
    if (cell instanceof HTMLInputElement && cell.type === 'text') cell.select();
    return Boolean(cell);
  };

  const handleKeyDown = (event: React.KeyboardEvent, rowIndex: number, columnIndex: number) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const step = event.shiftKey ? -1 : 1;
    const total = rows.length + drafts.length;
    for (let next = rowIndex + step; next >= 0 && next < total; next += step) {
      if (focusCell(next, columnIndex)) return;
    }
    (event.target as HTMLElement).blur();
  };

  const handlePaste = (event: React.ClipboardEvent, rowIndex: number, columnIndex: number) => {
    const text = event.clipboardData.getData('text/plain');
    const isTypedCell = event.target instanceof HTMLInputElement && event.target.type === 'text';
    const grid = parseTsv(text);
    if (grid.length === 0) return;
    if (isTypedCell && grid.length === 1 && grid[0].length === 1) return;
    event.preventDefault();

    const edits: EditableRowEdit<Row>[] = [];
    const nextDrafts = draftsRef.current.map((draft) => ({ ...draft, values: { ...draft.values } }));
    const touchedDrafts: string[] = [];
    let skipped = 0;

    grid.forEach((cells, rowOffset) => {
      const targetRow = rowIndex + rowOffset;
      const row = rows[targetRow];
      let draft: DraftRow | undefined;
      if (!row) {
        draft = nextDrafts[targetRow - rows.length];
        if (!draft) {
          if (!onAdd) {
            skipped += cells.length;
            return;
          }
          draft = { id: crypto.randomUUID(), values: {} };
          nextDrafts.push(draft);
        }
        touchedDrafts.push(draft.id);
      }

      const values: EditableValues = {};
      cells.forEach((cell, columnOffset) => {
        const column = columns[columnIndex + columnOffset];
        if (!column) {
          skipped += 1;
          return;
        }
        const locked = row ? column.editable?.(row) === false : column.inNewRow === false;
        const parsed = parseCell(cell, column);
        if (locked || !parsed.ok || (row && parsed.value == null && !isClearable(column, row))) {
          if (cell.trim() !== '') skipped += 1;
          return;
        }
        if (draft) draft.values[column.id] = parsed.value;
        else if (parsed.value !== column.value(row)) values[column.id] = parsed.value;
      });
      if (row && Object.keys(values).length > 0) edits.push({ row, values });
    });

    updateDrafts(nextDrafts);
    setPasteCount((count) => count + 1);
    requestAnimationFrame(() => focusCell(rowIndex, columnIndex));
    if (edits.length > 0) void enqueue(() => onEditRef.current(edits));
    submitCompleteDrafts(touchedDrafts);
    if (skipped > 0) {
      toast.warning(`${skipped} pasted ${skipped === 1 ? 'value was' : 'values were'} skipped`, {
        description: 'The column is locked for that row, or the value does not fit it.',
      });
    }
  };

  const copySelected = async () => {
    const lines = rows
      .filter((row) => selected.has(getRowId(row)))
      .map((row) =>
        columns.map((column) => {
          const value = column.value(row);
          if (column.type !== 'select') return cellText(value);
          return column.options?.find((option) => option.value === value)?.label ?? cellText(value);
        }),
      );
    try {
      await navigator.clipboard.writeText(toTsv([columns.map((column) => column.header), ...lines]));
      toast.success(`${lines.length} ${lines.length === 1 ? 'row' : 'rows'} copied`);
    } catch {
      toast.error('The browser blocked clipboard access.');
    }
  };

  const selectedCount = rows.filter((row) => selected.has(getRowId(row))).length;
  const hasActions = Boolean(onDelete || onAdd || renderRowAction);

  return (
    <div className="space-y-2">
      <div className="max-h-[60vh] overflow-auto rounded-md border">
        <table aria-label={label} className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr className="text-left text-muted-foreground">
              <th className="w-8 px-2 py-2">
                <Checkbox
                  aria-label="Select all rows"
                  checked={rows.length > 0 && selectedCount === rows.length}
                  onCheckedChange={(checked) =>
                    setSelected(checked === true ? new Set(rows.map(getRowId)) : new Set())
                  }
                />
              </th>
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  className={cn(
                    'whitespace-nowrap px-2 py-2 font-medium',
                    column.type === 'number' && 'text-right',
                    column.className,
                  )}
                >
                  {column.header}
                </th>
              ))}
              {hasActions ? <th className="w-10" aria-label="Row actions" /> : null}
            </tr>
          </thead>
          <tbody ref={bodyRef}>
            {rows.map((row, rowIndex) => {
              const rowId = getRowId(row);
              return (
                <tr key={rowId} className="border-t hover:bg-muted/30">
                  <td className="px-2">
                    <Checkbox
                      aria-label={`Select row ${rowIndex + 1}`}
                      checked={selected.has(rowId)}
                      onCheckedChange={(checked) =>
                        setSelected((current) => {
                          const next = new Set(current);
                          if (checked === true) next.add(rowId);
                          else next.delete(rowId);
                          return next;
                        })
                      }
                    />
                  </td>
                  {columns.map((column, columnIndex) => {
                    const value = column.value(row);
                    const overridden = column.overridden?.(row) === true;
                    return (
                      <td
                        key={column.id}
                        data-row={rowIndex}
                        data-column={columnIndex}
                        title={overridden ? 'Set by you' : undefined}
                        className={cn('border-l p-0', overridden && 'bg-primary/10 font-medium', column.className)}
                        onKeyDown={(event) => handleKeyDown(event, rowIndex, columnIndex)}
                        onPaste={(event) => handlePaste(event, rowIndex, columnIndex)}
                      >
                        {column.editable?.(row) === false ? (
                          <span
                            className={cn(
                              'block px-2 py-1.5 text-muted-foreground',
                              column.type === 'number' && 'text-right tabular-nums',
                            )}
                          >
                            {column.type === 'checkbox'
                              ? value === true
                                ? 'Yes'
                                : 'No'
                              : column.options?.find((option) => option.value === value)?.label ?? cellText(value)}
                          </span>
                        ) : (
                          <EditableCell
                            key={pasteCount}
                            type={column.type}
                            value={value}
                            clearable={isClearable(column, row)}
                            options={column.options}
                            min={column.min}
                            max={column.max}
                            label={`${column.header}, row ${rowIndex + 1}`}
                            invalid={false}
                            onCommit={(next) =>
                              enqueue(() => onEditRef.current([{ row, values: { [column.id]: next } }]))
                            }
                          />
                        )}
                      </td>
                    );
                  })}
                  {hasActions ? (
                    <td className="whitespace-nowrap px-1 text-right">
                      {renderRowAction?.(row)}
                      {onDelete && canDelete?.(row) ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          aria-label={`Delete row ${rowIndex + 1}`}
                          onClick={() => void enqueue(() => onDelete(row))}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              );
            })}
            {drafts.map((draft, draftIndex) => {
              const rowIndex = rows.length + draftIndex;
              return (
                <tr
                  key={draft.id}
                  className="border-t bg-muted/20"
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) submitCompleteDrafts([draft.id]);
                  }}
                >
                  <td className="px-2 text-center text-muted-foreground">+</td>
                  {columns.map((column, columnIndex) => (
                    <td
                      key={column.id}
                      data-row={rowIndex}
                      data-column={columnIndex}
                      className={cn('border-l p-0', column.className)}
                      onKeyDown={(event) => handleKeyDown(event, rowIndex, columnIndex)}
                      onPaste={(event) => handlePaste(event, rowIndex, columnIndex)}
                    >
                      {column.inNewRow === false ? null : (
                        <EditableCell
                          key={pasteCount}
                          type={column.type}
                          value={draft.values[column.id] ?? null}
                          clearable
                          options={column.options}
                          min={column.min}
                          max={column.max}
                          label={`${column.header}, new row ${draftIndex + 1}`}
                          invalid={
                            column.required === true &&
                            draft.values[column.id] == null &&
                            Object.values(draft.values).some((value) => value != null)
                          }
                          onCommit={async (next) => {
                            updateDrafts(
                              draftsRef.current.map((item) =>
                                item.id === draft.id
                                  ? { ...item, values: { ...item.values, [column.id]: next } }
                                  : item,
                              ),
                            );
                          }}
                        />
                      )}
                    </td>
                  ))}
                  <td className="px-1 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      aria-label={`Discard new row ${draftIndex + 1}`}
                      onClick={() => updateDrafts(draftsRef.current.filter((item) => item.id !== draft.id))}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {onAdd ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => {
              updateDrafts([...draftsRef.current, { id: crypto.randomUUID(), values: {} }]);
              const rowIndex = rows.length + draftsRef.current.length - 1;
              requestAnimationFrame(() => {
                const first = columns.findIndex((column) => column.inNewRow !== false);
                focusCell(rowIndex, first);
              });
            }}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            {addLabel}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          disabled={selectedCount === 0}
          onClick={() => void copySelected()}
        >
          <ClipboardCopy className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          {selectedCount > 0 ? `Copy ${selectedCount}` : 'Copy'}
        </Button>
      </div>
    </div>
  );
}
