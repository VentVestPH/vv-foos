import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useListLink } from '../../../lib/listReturn';
import { searchWords } from '../../../lib/quickSearch';
import { useListUrlState } from '../../../lib/listUrlState';
import { candidateSearchHints } from '../../../lib/searchHints';
import { EMPTY_CELL } from '../../../lib/format';
import { useRole, useSession } from '../../../auth/SessionProvider';
import { Button } from '../../../components/ui/Button';
import { ListPage } from '../../../components/ui/ListPage';
import { Table, CappedCell, type TableColumn } from '../../../components/ui/Table';
import { Pager } from '../../../components/ui/Pager';
import { usePageSizePref, type PageSizeChoice } from '../../../hooks/usePageSizePref';
import { useRecordSearch } from '../../../hooks/useRecordSearch';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ColumnSettingsDialog } from '../../../components/ui/ColumnSettingsDialog';
import { SettingsButton } from '../../../components/ui/SettingsButton';
import { FileText as ResumeIcon, Flag as FlagIcon, Plus, User as PersonIcon } from 'lucide-react';
import { Dialog } from '../components/Dialog';
import { LetterGradeSelect } from '../../../components/ui/LetterGrade';
import { realtimeChannel } from '../../../lib/realtimeChannel';
import { supabase } from '../../../lib/supabase';
import { useCoalescedReload } from '../../../lib/useCoalescedReload';
import { useLatestOnly } from '../../../lib/useLatestOnly';
import {
  type Application,
  type Requisition,
  errMsg,
  fmtDate,
} from '../lib';
import {
  ALL_COLUMN_KEYS,
  DEFAULT_COLUMN_KEYS,
  COLUMN_DEFS,
  EMPTY_FILTERS,
  buildCandidateRows,
  SORT_COLUMNS,
  type CandFilters,
  type CandRow,
  type CandidateListRow,
} from './candidateRows';
import { useIsMobile, useLookups } from '../hooks';
import { useMinimumVisible } from '../../../hooks/useMinimumVisible';
import {
  SavedViewsControl,
  useSavedViews,
  type ViewState,
} from '../../../components/ui/SavedViews';
import { CandidateBulkActions } from './CandidateBulkActions';
import { CandidateFilterRail } from './CandidateFilterRail';

const CANDIDATE_FILTER_PARAMS: { [K in keyof CandFilters]: string } = {
  firstName: 'first_name',
  lastName: 'last_name',
  statusId: 'status',
  sourcerGrade: 'sourcer_grade',
  managerGrade: 'manager_grade',
  sourceId: 'source_id',
  sourcerId: 'sourcer_id',
  dateFrom: 'date_from',
  dateTo: 'date_to',
};
const DEFAULT_PAGE_CHOICE: PageSizeChoice = '100';
const EXPORT_PAGE_SIZE = 1000;
const EXPORT_ROW_CAP = 10000;
const APP_LOOKUP_CHUNK = 200;

const CANDIDATE_VIEW_COLUMNS =
  'person_id, first_name, middle_name, last_name, full_name, emails, city, state, country, person_updated_at, status_id, sourcer_grade, manager_grade, grade_comment, current_title, current_employer, initial_date, source_id, sourcer_id, do_not_contact, status_label, source_name, sourcer_name, has_resume';

function candidateBaseQuery() {
  return supabase.from('candidate_list').select(CANDIDATE_VIEW_COLUMNS);
}

function candidateCountQuery() {
  return supabase
    .from('candidate_list')
    .select(CANDIDATE_VIEW_COLUMNS, { count: 'exact', head: true })
    .range(0, 0);
}

type CandidateQuery = ReturnType<typeof candidateBaseQuery>;

function likeLiteral(value: string): string {
  return value.replace(/([\\%_])/g, '\\$1');
}

function orValue(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function CandidateListPage() {
  const openRecord = useListLink();
  const navigate = useNavigate();
  const role = useRole();
  const { staff } = useSession();
  const mobile = useIsMobile();
  const canAdd = !mobile && (role === 'admin' || role === 'recruiter');
  const canImport = !mobile && (canAdd || role === 'sourcer');
  const lookups = useLookups();
  const savedViews = useSavedViews('candidate', true);
  const {
    input: searchInput,
    setInput: setSearchInput,
    term: search,
    submit,
    filters,
    setFilters: setUrlFilters,
    sort,
    setSort,
    page,
    setPage,
    params,
    hasCriteria,
    criteria,
    searchHref,
  } = useListUrlState(EMPTY_FILTERS, CANDIDATE_FILTER_PARAMS);
  const [searched, setSearched] = useState(false);
  const submitSearch = useCallback(
    (next: string) => {
      setSearched(true);
      submit(next);
    },
    [submit],
  );
  const setFilters = useCallback(
    (next: CandFilters) => {
      setSearched(true);
      setUrlFilters(next);
    },
    [setUrlFilters],
  );
  const pageSize = usePageSizePref('candidates', DEFAULT_PAGE_CHOICE);
  const pageRows = pageSize.rows;
  const [columnOrder, setColumnOrder] = useState<string[]>(ALL_COLUMN_KEYS);
  const [hiddenCols, setHiddenCols] = useState<string[]>(
    ALL_COLUMN_KEYS.filter((k) => !DEFAULT_COLUMN_KEYS.includes(k)),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const visibleCols = useMemo(
    () => columnOrder.filter((k) => !hiddenCols.includes(k)),
    [columnOrder, hiddenCols],
  );

  const [profiles, setProfiles] = useState<CandidateListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [apps, setApps] = useState<Application[]>([]);
  const [reqs, setReqs] = useState<Requisition[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [commentEdit, setCommentEdit] = useState<CandidateListRow | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const applyWhere = useCallback(
    (q: CandidateQuery): CandidateQuery => {
      let out = q;
      if (filters.firstName.trim()) out = out.ilike('first_name', `%${likeLiteral(filters.firstName.trim())}%`);
      if (filters.lastName.trim()) out = out.ilike('last_name', `%${likeLiteral(filters.lastName.trim())}%`);
      if (filters.statusId) out = out.eq('status_id', filters.statusId);
      if (filters.sourcerGrade) out = out.eq('sourcer_grade', filters.sourcerGrade);
      if (filters.managerGrade) out = out.eq('manager_grade', filters.managerGrade);
      if (filters.sourceId) out = out.eq('source_id', filters.sourceId);
      if (filters.sourcerId) out = out.eq('sourcer_id', filters.sourcerId);
      if (filters.dateFrom) out = out.gte('initial_date', filters.dateFrom);
      if (filters.dateTo) out = out.lte('initial_date', filters.dateTo);
      const words = searchWords(search);
      if (words.length > 0) {
        const everyWord = words
          .map((word) => `search_text.ilike.${orValue(`%${likeLiteral(word)}%`)}`)
          .join(',');
        const phrase = `%${likeLiteral(words.join(' '))}%`;
        out = out.or(`and(${everyWord}),requisition_search.ilike.${orValue(phrase)}`);
      }
      return out;
    },
    [filters, search],
  );

  const applyOrder = useCallback(
    (q: CandidateQuery): CandidateQuery => {
      const sortColumn = sort ? SORT_COLUMNS[sort.key] : undefined;
      let out = q;
      if (sortColumn) {
        out = out.order(sortColumn, { ascending: sort?.dir === 'asc', nullsFirst: false });
      } else {
        out = out.order('last_name', { ascending: true }).order('first_name', { ascending: true });
      }
      return out.order('person_id', { ascending: true });
    },
    [sort],
  );

  const applyFilters = useCallback(
    (q: CandidateQuery): CandidateQuery => applyOrder(applyWhere(q)),
    [applyOrder, applyWhere],
  );

  const beginLoad = useLatestOnly();

  const load = useCallback(async () => {
    const isCurrent = beginLoad();
    try {
      const start = page * pageRows;
      const { data, error: listErr } = await applyFilters(candidateBaseQuery()).range(
        start,
        start + pageRows - 1,
      );
      if (listErr) throw new Error(listErr.message);

      if (!isCurrent()) return;
      const listRows = data ?? [];
      setProfiles(listRows);

      const personIds = listRows.map((r) => r.person_id);
      if (personIds.length === 0) {
        setApps([]);
        setReqs([]);
        setError(null);
        return;
      }

      const appRows: Application[] = [];
      for (let i = 0; i < personIds.length; i += APP_LOOKUP_CHUNK) {
        const { data: chunk, error: appErr } = await supabase
          .from('applications')
          .select('*')
          .in('person_id', personIds.slice(i, i + APP_LOOKUP_CHUNK));
        if (appErr) throw new Error(appErr.message);
        appRows.push(...(chunk ?? []));
      }
      if (!isCurrent()) return;
      setApps(appRows);

      const reqIds = [...new Set(appRows.map((a) => a.requisition_id))];
      if (reqIds.length === 0) {
        setReqs([]);
        setError(null);
        return;
      }
      const reqRows: Requisition[] = [];
      for (let i = 0; i < reqIds.length; i += APP_LOOKUP_CHUNK) {
        const { data: chunk, error: reqErr } = await supabase
          .from('requisitions')
          .select('*')
          .in('id', reqIds.slice(i, i + APP_LOOKUP_CHUNK));
        if (reqErr) throw new Error(reqErr.message);
        reqRows.push(...(chunk ?? []));
      }
      if (!isCurrent()) return;
      setReqs(reqRows);
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [applyFilters, page, pageRows, beginLoad]);

  const beginCount = useLatestOnly();

  const refreshCount = useCallback(
    async (blank: boolean) => {
      const isCurrent = beginCount();
      if (blank) setTotal(null);
      const { count, error: countErr } = await applyWhere(candidateCountQuery());
      if (!isCurrent()) return;
      if (countErr) {
        setError(countErr.message);
        return;
      }
      setTotal(count ?? 0);
    },
    [applyWhere, beginCount],
  );

  useEffect(() => {
    void refreshCount(true);
  }, [refreshCount]);

  useEffect(() => {
    if (pageSize.ready) void load();
  }, [load, pageSize.ready]);

  const reloadAll = useCallback(async () => {
    await load();
    await refreshCount(false);
  }, [load, refreshCount]);

  const reloadSoon = useCoalescedReload(reloadAll);

  useEffect(() => {
    const channel = realtimeChannel('recruit-candidate-list')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'candidate_profiles' },
        reloadSoon,
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [reloadSoon]);

  const reqName = useMemo(
    () => new Map(reqs.map((r) => [r.id, r.title])),
    [reqs],
  );

  const canBulkEdit = !mobile && (role === 'admin' || role === 'recruiter');
  const showSkeleton = useMinimumVisible(loading);

  const canGrade = useCallback(
    (profile: CandidateListRow) =>
      !mobile &&
      (role === 'admin' ||
        role === 'recruiter' ||
        (role === 'sourcer' && staff != null && profile.sourcer_id === staff.id)),
    [role, staff, mobile],
  );

  const exportFilteredRows = useCallback(async () => {
    const { count, error: countErr } = await applyWhere(candidateCountQuery());
    if (countErr) {
      setError(countErr.message);
      return [];
    }
    const matched = count ?? 0;
    if (matched > EXPORT_ROW_CAP) {
      setError(
        `That filter matches ${matched.toLocaleString()} candidates, more than the ${EXPORT_ROW_CAP.toLocaleString()} an in-browser export can build. Narrow the filter and try again.`,
      );
      return [];
    }

    const collected: CandidateListRow[] = [];
    for (let start = 0; start < EXPORT_ROW_CAP; start += EXPORT_PAGE_SIZE) {
      const { data, error: pageErr } = await applyFilters(candidateBaseQuery()).range(
        start,
        start + EXPORT_PAGE_SIZE - 1,
      );
      if (pageErr) {
        setError(pageErr.message);
        return [];
      }
      const batch = data ?? [];
      collected.push(...batch);
      if (batch.length < EXPORT_PAGE_SIZE) break;
    }

    const ids = collected.map((r) => r.person_id);
    const exportApps: Application[] = [];
    for (let i = 0; i < ids.length; i += APP_LOOKUP_CHUNK) {
      const { data, error: appErr } = await supabase
        .from('applications')
        .select('*')
        .in('person_id', ids.slice(i, i + APP_LOOKUP_CHUNK));
      if (appErr) {
        setError(appErr.message);
        return [];
      }
      exportApps.push(...(data ?? []));
    }

    const exportReqName = new Map<string, string>();
    const reqIds = [...new Set(exportApps.map((a) => a.requisition_id))];
    for (let i = 0; i < reqIds.length; i += APP_LOOKUP_CHUNK) {
      const { data, error: reqErr } = await supabase
        .from('requisitions')
        .select('id, title')
        .in('id', reqIds.slice(i, i + APP_LOOKUP_CHUNK));
      if (reqErr) {
        setError(reqErr.message);
        return [];
      }
      for (const r of data ?? []) exportReqName.set(r.id, r.title);
    }

    setError(null);
    return buildCandidateRows({ rows: collected, apps: exportApps, reqName: exportReqName });
  }, [applyFilters, applyWhere]);

  const rows = useMemo<CandRow[]>(
    () => buildCandidateRows({ rows: profiles, apps, reqName }),
    [profiles, apps, reqName],
  );

  const pageIds = useMemo(() => rows.map((r) => r.id), [rows]);

  const updateGrade = useCallback(
    async (
      personId: string,
      patch: { sourcer_grade?: string | null; manager_grade?: string | null; grade_comment?: string | null },
    ) => {
      const { error: err } = await supabase
        .from('candidate_profiles')
        .update(patch)
        .eq('person_id', personId);
      if (err) setError(err.message);
      else await load();
    },
    [load],
  );

  const columns = useMemo<TableColumn<CandRow>[]>(() => {
    const defs: TableColumn<CandRow>[] = [
      {
        key: 'flags',
        header: (
          <span className="cand-flag-col" role="img" aria-label="Flags" title="Flags">
            <FlagIcon size={20} />
          </span>
        ),
        sortValue: (r) => (r.flags ? 1 : 0),
        width: '32px',
        render: (r) =>
          r.flags ? (
            <span className="cand-flag-set" role="img" aria-label={r.flags} title={r.flags}>
              <FlagIcon size={20} />
            </span>
          ) : null,
      },
      {
        key: 'name',
        header: 'Name',
        nowrap: true,
        render: (r) => (
          <button
            type="button"
            className="link-btn"
            onClick={(e) => {
              e.stopPropagation();
              openRecord(`/recruit/candidates/${r.id}`, pageIds);
            }}
          >
            {r.name}
          </button>
        ),
      },
      {
        key: 'updated_at',
        header: 'Last updated',
        render: (r) => fmtDate(r.updated_at),
      },
      {
        key: 'has_resume',
        header: 'Resume',
        align: 'center',
        sortValue: (r) => (r.has_resume ? 1 : 0),
        render: (r) => (
          <span
            className={r.has_resume ? 'cand-resume-icon' : 'cand-resume-icon cand-resume-none'}
            role="img"
            aria-label={
              r.has_resume ? `Resume on file for ${r.name}` : `No resume on file for ${r.name}`
            }
            title={r.has_resume ? 'Resume on file' : 'No resume on file'}
          >
            <ResumeIcon size={20} />
          </span>
        ),
      },
      { key: 'location', header: 'Location', minWidth: '200px' },
      { key: 'source', header: 'Source' },
      {
        key: 'initial_date',
        header: 'Initial date',
        render: (r) => fmtDate(r.initial_date),
      },
      {
        key: 'sourcer_grade',
        header: 'Sourcer grade',
        nowrap: true,
        render: (r) => {
          const prof = profiles.find((p) => p.person_id === r.id);
          return (
            <span onClick={(e) => e.stopPropagation()}>
              {prof && canGrade(prof) ? (
                <LetterGradeSelect
                  className="grade-select"
                  label={`Sourcer grade for ${r.name}`}
                  value={r.sourcer_grade}
                  onChange={(v) => void updateGrade(r.id, { sourcer_grade: v || null })}
                />
              ) : (
                r.sourcer_grade || EMPTY_CELL
              )}
            </span>
          );
        },
      },
      {
        key: 'sourcer_initials',
        header: 'Sourcer initials',
        nowrap: true,
        render: (r) =>
          r.sourcer_initials ? (
            <span title={r.sourcer}>{r.sourcer_initials}</span>
          ) : (
            EMPTY_CELL
          ),
      },
      {
        key: 'manager_grade',
        header: 'Manager grade',
        nowrap: true,
        render: (r) => (
          <span onClick={(e) => e.stopPropagation()}>
            {canBulkEdit ? (
              <LetterGradeSelect
                className="grade-select"
                label={`Manager grade for ${r.name}`}
                value={r.manager_grade}
                onChange={(v) => void updateGrade(r.id, { manager_grade: v || null })}
              />
            ) : (
              r.manager_grade || EMPTY_CELL
            )}
          </span>
        ),
      },
      {
        key: 'grade_comment',
        header: 'Grade comment',
        render: (r) => {
          const prof = profiles.find((p) => p.person_id === r.id);
          return (
            <span className="grade-comment-cell" onClick={(e) => e.stopPropagation()}>
              <span className="grade-comment-text">
                {r.grade_comment ? <CappedCell text={r.grade_comment} /> : EMPTY_CELL}
              </span>
              {prof && canGrade(prof) && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Edit grade comment for ${r.name}`}
                  onClick={() => {
                    setCommentDraft(prof.grade_comment ?? '');
                    setCommentEdit(prof);
                  }}
                >
                  Edit
                </Button>
              )}
            </span>
          );
        },
      },
      { key: 'status', header: 'Main status' },
      {
        key: 'requisitions',
        header: 'Requisitions',
        render: (r) => (
          <span className="chip-row">
            {r.requisition_names.map((name, i) => (
              <span key={`${name}-${i}`} className="chip chip-truncate" title={name}>
                {name}
              </span>
            ))}
          </span>
        ),
      },
      { key: 'current_title', header: 'Current title' },
      { key: 'current_employer', header: 'Current employer' },
      { key: 'sourcer', header: 'Sourcer', nowrap: true },
    ];
    const byKey = new Map(defs.map((c) => [c.key, c]));
    return visibleCols
      .map((key) => byKey.get(key))
      .filter((c): c is TableColumn<CandRow> => c !== undefined);
  }, [visibleCols, profiles, canGrade, canBulkEdit, updateGrade, openRecord, pageIds]);

  const pageCount =
    total === null
      ? page + (profiles.length === pageRows ? 2 : 1)
      : Math.max(1, Math.ceil(total / pageRows));
  const pager = {
    page,
    setPage,
    pageCount,
    total,
    totalPending: total === null,
    from: profiles.length === 0 ? 0 : page * pageRows + 1,
    to:
      total === null
        ? page * pageRows + profiles.length
        : Math.min(total, (page + 1) * pageRows),
    pageRows: rows,
  };

  const currentState = useCallback(
    (): ViewState => ({
      filters: { ...filters } as unknown as Record<string, string>,
      columns: visibleCols,
      sort,
    }),
    [filters, visibleCols, sort],
  );

  const applyColumns = useCallback((state: ViewState) => {
    if (state.columns.length > 0) {
      const saved = state.columns.filter((k) => ALL_COLUMN_KEYS.includes(k));
      setColumnOrder([...saved, ...ALL_COLUMN_KEYS.filter((k) => !saved.includes(k))]);
      setHiddenCols(ALL_COLUMN_KEYS.filter((k) => !saved.includes(k)));
    }
  }, []);

  const applyViewState = useCallback(
    (state: ViewState) => {
      setUrlFilters({ ...EMPTY_FILTERS, ...(state.filters as Partial<CandFilters>) });
      applyColumns(state);
      setSort(state.sort);
    },
    [setUrlFilters, applyColumns, setSort],
  );

  const applyView = useCallback(
    (state: ViewState) => {
      setSearched(true);
      applyViewState(state);
    },
    [applyViewState],
  );

  const initialViewApplied = useRef(false);
  const { initialView } = savedViews;
  useEffect(() => {
    if (initialViewApplied.current || initialView === undefined) return;
    initialViewApplied.current = true;
    if (initialView === null) return;
    if (params.toString() !== '') applyColumns(initialView.state);
    else applyViewState(initialView.state);
  }, [initialView, params, applyColumns, applyViewState]);

  const changePageSize = useCallback(
    (choice: PageSizeChoice) => {
      pageSize.save(choice);
      setPage(0);
    },
    [pageSize, setPage],
  );

  const searchLabel = useMemo(() => {
    const parts: string[] = [];
    if (search.trim()) parts.push(`"${search.trim()}"`);
    if (filters.firstName) parts.push(`First name: ${filters.firstName}`);
    if (filters.lastName) parts.push(`Last name: ${filters.lastName}`);
    if (filters.statusId) {
      parts.push(`Status: ${lookups.statuses.find((x) => x.id === filters.statusId)?.label ?? filters.statusId}`);
    }
    if (filters.sourcerGrade) parts.push(`Sourcer grade: ${filters.sourcerGrade}`);
    if (filters.managerGrade) parts.push(`Manager grade: ${filters.managerGrade}`);
    if (filters.sourceId) {
      parts.push(`Source: ${lookups.sources.find((x) => x.id === filters.sourceId)?.name ?? filters.sourceId}`);
    }
    if (filters.sourcerId) {
      parts.push(`Sourcer: ${lookups.staff.find((x) => x.id === filters.sourcerId)?.full_name ?? filters.sourcerId}`);
    }
    if (filters.dateFrom) parts.push(`From ${filters.dateFrom}`);
    if (filters.dateTo) parts.push(`To ${filters.dateTo}`);
    return `Candidates: ${parts.join(' · ')}`;
  }, [search, filters, lookups.statuses, lookups.sources, lookups.staff]);

  useRecordSearch({
    type: 'candidate_search',
    active: searched && hasCriteria && !lookups.loading,
    criteria,
    href: searchHref,
    label: searchLabel,
  });

  const columnHeader = useMemo(
    () => new Map(COLUMN_DEFS.map((c) => [c.key, c.header])),
    [],
  );
  const exportColumns = visibleCols.map((key) => ({
    key,
    header: columnHeader.get(key) ?? key,
  }));

  return (
    <ListPage
      breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Candidates' }]}
      flush
      title="Candidates"
      icon={<PersonIcon size={32} />}
      description="Candidates are all of the people you want to track in Front Office OS who are either applicants, employee referrals, sourced prospects, agency submissions, etc."
      search={searchInput}
      onSearchChange={setSearchInput}
      onSearchSubmit={submitSearch}
      searchPlaceholder="Search name, email, title, employer…"
      searchHints={candidateSearchHints}
      actions={
        <>
          {canAdd && (
            <Button variant="primary" onClick={() => navigate('/recruit/candidates/new')}>
              <Plus size={20} aria-hidden="true" />
              Add Candidate
            </Button>
          )}
          {canImport && (
            <Button onClick={() => navigate('/intake/sheet')}>
              <Plus size={20} aria-hidden="true" />
              Import from Sheets
            </Button>
          )}
          <SettingsButton
            label="Column settings"
            title="Choose the column order and which columns show"
            onClick={() => setSettingsOpen(true)}
          />
        </>
      }
      savedViewsSlot={
        <SavedViewsControl
          views={savedViews.views}
          currentState={currentState}
          onApply={applyView}
          onSave={savedViews.save}
          onDelete={savedViews.remove}
          ownStaffId={staff?.id}
          selectedId={savedViews.selectedId}
          onSelect={savedViews.choose}
        />
      }
      exportRows={exportFilteredRows}
      exportCount={total ?? profiles.length}
      exportColumns={exportColumns}
      exportFilename="candidates.csv"
      bulkBarOpen={selected.size > 0}
      bulkBar={
        <div className="record-action-bar fo-list-action-bar">
          <CandidateBulkActions
            selected={selected}
            profiles={profiles}
            statuses={lookups.statuses.filter((status) => status.is_active)}
            canEdit={canBulkEdit}
            onDone={load}
            onClear={() => setSelected(new Set())}
          />
        </div>
      }
      filterRail={
        <CandidateFilterRail
          lookups={lookups}
          filters={filters}
          setFilters={setFilters}
          setSort={setSort}
          hiddenCols={hiddenCols}
          setHiddenCols={setHiddenCols}
          setColumnOrder={setColumnOrder}
        />
      }
    >
      {(error || savedViews.error) && (
        <p className="form-error" role="alert">{error ?? savedViews.error}</p>
      )}

      <Pager
        from={pager.from}
        to={pager.to}
        total={pager.total}
        totalPending={pager.totalPending}
        page={pager.page}
        pageCount={pager.pageCount}
        onPage={pager.setPage}
        sizeChoice={pageSize.choice}
        onSizeChange={changePageSize}
      />

      {showSkeleton ? (
        <div className="fo-skeleton-card">
          <Skeleton rows={8} label="Loading candidates" />
        </div>
      ) : (
      <Table
        columns={columns}
        rows={pager.pageRows}
        rowKey={(r) => r.id}
        rowName={(r) => r.name}
        busy={loading}
        sortKey={sort?.key ?? null}
        sortDir={sort?.dir ?? 'asc'}
        onSortChange={(key, dir) => setSort({ key, dir })}
        selectable
        selected={selected}
        onSelectionChange={setSelected}
        onRowClick={(r) => openRecord(`/recruit/candidates/${r.id}`, pageIds)}
        emptyText="No candidates match."
        emptyIcon={<PersonIcon size={32} />}
      />
      )}

      <Pager
        from={pager.from}
        to={pager.to}
        total={pager.total}
        totalPending={pager.totalPending}
        page={pager.page}
        pageCount={pager.pageCount}
        onPage={pager.setPage}
        sizeChoice={pageSize.choice}
        onSizeChange={changePageSize}
      />

      {settingsOpen && (
        <ColumnSettingsDialog
          title="Column settings"
          hint="Drag a column to change where it sits, or untick it to hide it. Save a view to keep this arrangement."
          columns={COLUMN_DEFS.map((c) => ({ key: c.key, header: c.header }))}
          order={columnOrder}
          hidden={hiddenCols}
          onOrderChange={setColumnOrder}
          onToggle={(key) =>
            setHiddenCols(
              hiddenCols.includes(key)
                ? hiddenCols.filter((k) => k !== key)
                : [...hiddenCols, key],
            )
          }
          onReset={() => {
            setColumnOrder(ALL_COLUMN_KEYS);
            setHiddenCols(ALL_COLUMN_KEYS.filter((k) => !DEFAULT_COLUMN_KEYS.includes(k)));
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {commentEdit && (
        <Dialog
          title="Grade comment"
          onClose={() => setCommentEdit(null)}
          footer={(dismiss) => (
            <>
              <Button onClick={dismiss}>Cancel</Button>
              <Button
                variant="primary"
                onClick={() => {
                  void updateGrade(commentEdit.person_id, {
                    grade_comment: commentDraft.trim() || null,
                  });
                  setCommentEdit(null);
                }}
              >
                Save
              </Button>
            </>
          )}
        >
          <textarea
            rows={4}
            value={commentDraft}
            onChange={(e) => setCommentDraft(e.target.value)}
            aria-label="Grade comment"
            autoFocus
          />
        </Dialog>
      )}
    </ListPage>
  );
}
