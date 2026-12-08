import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { db } from './lib/db'
import Login from './components/Login'
import Sidebar from './components/Sidebar'
import Board from './components/Board'
import FilterBar, { DEFAULT_FILTERS } from './components/FilterBar'
import ProjectModal from './components/ProjectModal'
import FolderModal from './components/FolderModal'
import ItemModal from './components/ItemModal'
import UploadModal from './components/UploadModal'
import VersionDiffModal from './components/VersionDiffModal'
import ItemCard from './components/ItemCard'
import Lightbox from './components/Lightbox'
import OneDriveExportModal from './components/OneDriveExportModal'
import BulkActionBar from './components/BulkActionBar'
import StatsModal from './components/StatsModal'
import ThumbnailBackfillModal from './components/ThumbnailBackfillModal'
import SubjectIndexModal from './components/SubjectIndexModal'
import TimelineView from './components/TimelineView'
import ShareModal from './components/ShareModal'
import ImageEditor from './components/ImageEditor'
import BiographiesView from './components/BiographiesView'
import BiographyModal from './components/BiographyModal'
import LocationsView from './components/LocationsView'
import LocationModal from './components/LocationModal'
import { fetchLocations } from './lib/locations'
import { fetchBiographies, safeSearchTerm, lifeSpanShort } from './lib/biographies'
import DocumentLibraryView from './components/DocumentLibraryView'
import DocumentUploadModal from './components/DocumentUploadModal'
import DocumentModal from './components/DocumentModal'
import { searchTerms, metadataText } from './lib/documents'
import { printHandlist } from './lib/printExport'
import { exportFigureList } from './lib/docxExport'
import { cacheGet, cacheSet } from './lib/offlineCache'
import ImportModal from './components/ImportModal'
import SyncStatus from './components/SyncStatus'
import { subscribe as subscribeStore, refreshIfChanged } from './lib/store'

const LAST_PROJECT_KEY = 'research-archive:last-project'

export default function App() {
  const [session, setSession] = useState(undefined) // undefined = loading
  const [loadError, setLoadError] = useState('')
  const [showImport, setShowImport] = useState(false)
  // Phone layout: the sidebar becomes a slide-out menu, and filters fold away.
  const [menuOpen, setMenuOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [projects, setProjects] = useState([])
  const [activeProjectId, setActiveProjectId] = useState(null)
  useEffect(() => {
    if (activeProjectId) { try { localStorage.setItem(LAST_PROJECT_KEY, activeProjectId) } catch { /* ignore */ } }
  }, [activeProjectId])
  const [folders, setFolders] = useState([])
  const [activeFolderId, setActiveFolderId] = useState(null)
  const [items, setItems] = useState([])
  const [itemCounts, setItemCounts] = useState({})

  const [showProjectModal, setShowProjectModal] = useState(false)
  const [editingProject, setEditingProject] = useState(null)
  const [showFolderModal, setShowFolderModal] = useState(false)
  const [editingFolder, setEditingFolder] = useState(null)
  const [editingItem, setEditingItem] = useState(null)
  const [showUpload, setShowUpload] = useState(false)
  const [compareItems, setCompareItems] = useState(null) // [itemA, itemB]
  const [lightboxItem, setLightboxItem] = useState(null)
  const [lightboxUrl, setLightboxUrl] = useState(null)
  const [editingImageItem, setEditingImageItem] = useState(null)
  const [showOneDriveExport, setShowOneDriveExport] = useState(false)

  const [isOffline, setIsOffline] = useState(!navigator.onLine)
  const [usingCachedData, setUsingCachedData] = useState(false)

  const [searchValue, setSearchValue] = useState('')
  const [searchResults, setSearchResults] = useState(null) // null = not searching
  const [projectNames, setProjectNames] = useState({})

  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [savedViews, setSavedViews] = useState([])
  const [activeViewId, setActiveViewId] = useState(null)

  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [showStats, setShowStats] = useState(false)
  const [showThumbnailBackfill, setShowThumbnailBackfill] = useState(false)
  const [showSubjectIndex, setShowSubjectIndex] = useState(false)
  const [shareTarget, setShareTarget] = useState(null) // array of items to share, or null
  const [viewMode, setViewMode] = useState('grid') // 'grid' | 'timeline'

  // ---- biographies ----
  const [showBiographies, setShowBiographies] = useState(false)
  const [biographies, setBiographies] = useState([])
  const [bioLoading, setBioLoading] = useState(false)
  const [bioError, setBioError] = useState('')
  const [showBioModal, setShowBioModal] = useState(false)
  const [editingBiography, setEditingBiography] = useState(null) // null = new
  const [peopleResults, setPeopleResults] = useState([])

  // ---- locations ----
  const [showLocations, setShowLocations] = useState(false)
  const [locations, setLocations] = useState([])
  const [locLoading, setLocLoading] = useState(false)
  const [locError, setLocError] = useState('')
  const [showLocModal, setShowLocModal] = useState(false)
  const [editingLocation, setEditingLocation] = useState(null) // null = new

  // ---- document library ----
  const [showLibrary, setShowLibrary] = useState(false)
  const [documents, setDocuments] = useState([])
  const [libraryFocusProject, setLibraryFocusProject] = useState(null)
  const [showDocUpload, setShowDocUpload] = useState(false)
  const [editingDocument, setEditingDocument] = useState(null)
  const [docResults, setDocResults] = useState([])

  // ---- auth ----
  useEffect(() => {
    db.auth.getSession()
      .then(({ data }) => setSession(data.session))
      .catch(e => { setLoadError(e.message || String(e)); setSession(null) })
    const { data: sub } = db.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  // ---- online/offline tracking ----
  useEffect(() => {
    function goOnline() { setIsOffline(false) }
    function goOffline() { setIsOffline(true) }
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  // ---- initial data ----
  const loadProjects = useCallback(async (ownerIdForCache) => {
    const { data, error } = await db.from('projects').select('*').order('sort_order').order('created_at')
    if (error || !data) {
      const cached = ownerIdForCache ? cacheGet(`projects:${ownerIdForCache}`) : null
      if (cached) { setProjects(cached); setUsingCachedData(true) }
      return
    }
    setUsingCachedData(false)
    setProjects(data)
    if (ownerIdForCache) cacheSet(`projects:${ownerIdForCache}`, data)
    if (data.length && !activeProjectId) {
      // Reopen on the project you were last looking at (remembered on this device).
      let last = null
      try { last = localStorage.getItem(LAST_PROJECT_KEY) } catch { /* storage unavailable */ }
      setActiveProjectId(data.some(p => p.id === last) ? last : data[0].id)
    }
  }, [activeProjectId])

  const loadCounts = useCallback(async () => {
    // Supabase returns at most 1,000 rows per request, so page through
    // in blocks of 1,000 until everything has been counted.
    const counts = {}
    const pageSize = 1000
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await db
        .from('items').select('id, project_id')
        .order('id')
        .range(from, from + pageSize - 1)
      if (error || !data) { if (from === 0) return; break }
      for (const row of data) {
        counts[row.project_id] = (counts[row.project_id] || 0) + 1
      }
      if (data.length < pageSize) break
    }
    setItemCounts(counts)
  }, [])

  const loadBiographies = useCallback(async () => {
    setBioLoading(true)
    try {
      setBiographies(await fetchBiographies())
      setBioError('')
    } catch (e) {
      // Most likely cause: the v8 database update hasn't been run yet.
      setBioError(`Couldn't load biographies (${e.message}).`)
    }
    setBioLoading(false)
  }, [])

  const loadLocations = useCallback(async () => {
    setLocLoading(true)
    try {
      setLocations(await fetchLocations())
      setLocError('')
    } catch (e) {
      setLocError(`Couldn't load locations (${e.message}).`)
    }
    setLocLoading(false)
  }, [])

  const loadDocuments = useCallback(async () => {
    const { data } = await db.from('documents').select('*').order('created_at', { ascending: false })
    setDocuments(data || [])
  }, [])

  useEffect(() => {
    if (session) { loadProjects(session.user.id); loadCounts(); loadBiographies(); loadLocations(); loadDocuments() }
  }, [session])

  // Pick up changes made on the other device: check OneDrive whenever the
  // app comes back into view (e.g. switching back to the tab on the iPad),
  // and redraw if the archive was reloaded or merged.
  const reloadRef = useRef(() => {})
  reloadRef.current = () => {
    if (!session) return
    loadProjects(session.user.id); loadCounts(); loadBiographies(); loadLocations(); loadDocuments()
    if (activeProjectId) { loadFolders(activeProjectId); loadItems(activeProjectId); loadSavedViews(activeProjectId) }
  }
  useEffect(() => {
    if (!session) return
    const unsubscribe = subscribeStore((kind) => { if (kind === 'remote') reloadRef.current() })
    function onVisible() { if (document.visibilityState === 'visible') refreshIfChanged() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      unsubscribe()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [session])

  useEffect(() => {
    setProjectNames(Object.fromEntries(projects.map(p => [p.id, p.name])))
  }, [projects])

  async function runSearch(value) {
    const q = value === undefined ? searchValue : value
    if (!q || !q.trim()) { setSearchResults(null); setPeopleResults([]); setDocResults([]); return }
    // Documents are matched on their details here; searching inside their
    // text is done from the Document Library itself.
    const docTerms = searchTerms(q)
    setDocResults(documents.filter(d => {
      const meta = metadataText(d, projectNames)
      return docTerms.every(t => meta.includes(t))
    }).slice(0, 30))
    const term = safeSearchTerm(q)
    const [itemRes, peopleRes] = await Promise.all([
      db
        .from('items')
        .select('*')
        .textSearch('search_vector', q.trim(), { type: 'websearch' })
        .limit(100),
      term
        ? db
            .from('biographies')
            .select('*')
            .or(`name.ilike.%${term}%,also_known_as.ilike.%${term}%,place_of_birth.ilike.%${term}%,place_of_death.ilike.%${term}%,notes.ilike.%${term}%`)
            .limit(30)
        : Promise.resolve({ data: [] }),
    ])
    setPeopleResults(peopleRes.error ? [] : (peopleRes.data || []))
    setSearchResults(itemRes.error ? [] : (itemRes.data || []))
  }

  // ---- project-scoped data ----
  const loadFolders = useCallback(async (projectId) => {
    if (!projectId) { setFolders([]); return }
    const { data, error } = await db.from('folders').select('*').eq('project_id', projectId).order('sort_order').order('created_at')
    if (error || !data) {
      const cached = cacheGet(`folders:${projectId}`)
      if (cached) setFolders(cached)
      return
    }
    setFolders(data)
    cacheSet(`folders:${projectId}`, data)
  }, [])

  const loadItems = useCallback(async (projectId) => {
    if (!projectId) { setItems([]); return }
    const { data, error } = await db
      .from('items').select('*').eq('project_id', projectId)
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
    if (error || !data) {
      const cached = cacheGet(`items:${projectId}`)
      if (cached) setItems(cached)
      return
    }
    setItems(data)
    cacheSet(`items:${projectId}`, data)
  }, [])

  useEffect(() => {
    setActiveFolderId(null)
    setFilters(DEFAULT_FILTERS)
    setActiveViewId(null)
    setSelectMode(false)
    setSelectedIds(new Set())
    if (activeProjectId) { loadFolders(activeProjectId); loadItems(activeProjectId); loadSavedViews(activeProjectId) }
  }, [activeProjectId])

  const loadSavedViews = useCallback(async (projectId) => {
    if (!projectId) { setSavedViews([]); return }
    const { data } = await db.from('saved_views').select('*').eq('project_id', projectId).order('created_at')
    setSavedViews(data || [])
  }, [])

  async function saveCurrentView(name) {
    const { data } = await db
      .from('saved_views')
      .insert({ owner_id: ownerId, project_id: activeProjectId, name, filters: { ...filters, folderId: activeFolderId } })
      .select()
      .single()
    if (data) {
      setSavedViews(prev => [...prev, data])
      setActiveViewId(data.id)
    }
  }

  function applyView(viewId) {
    setActiveViewId(viewId)
    if (!viewId) { setFilters(DEFAULT_FILTERS); return }
    const view = savedViews.find(v => v.id === viewId)
    if (!view) return
    const { folderId, ...rest } = view.filters || {}
    setFilters({ ...DEFAULT_FILTERS, ...rest })
    setActiveFolderId(folderId || null)
  }

  async function deleteSavedView(viewId) {
    await db.from('saved_views').delete().eq('id', viewId)
    setSavedViews(prev => prev.filter(v => v.id !== viewId))
    if (activeViewId === viewId) { setActiveViewId(null); setFilters(DEFAULT_FILTERS) }
  }

  const tagOptions = useMemo(() => {
    const set = new Set()
    for (const item of items) for (const tag of (item.tags || [])) set.add(tag)
    return Array.from(set).sort()
  }, [items])

  const folderScopedItems = useMemo(
    () => (activeFolderId ? items.filter(i => i.folder_id === activeFolderId) : items),
    [items, activeFolderId]
  )

  const displayedItems = useMemo(() => {
    let list = folderScopedItems.filter(item => {
      if (filters.versionType && item.version_type !== filters.versionType) return false
      if (filters.fileType && item.file_type !== filters.fileType) return false
      if (filters.tag && !(item.tags || []).some(t => t.toLowerCase().includes(filters.tag.toLowerCase()))) return false
      if (filters.dateFrom) {
        const d = item.date_precise || (item.date_estimated_year ? `${item.date_estimated_year}-01-01` : null)
        if (!d || d < filters.dateFrom) return false
      }
      if (filters.dateTo) {
        const d = item.date_precise || (item.date_estimated_year ? `${item.date_estimated_year}-12-31` : null)
        if (!d || d > filters.dateTo) return false
      }
      if (filters.hasLink === 'yes' && !item.parent_item_id) return false
      if (filters.hasLink === 'no' && item.parent_item_id) return false
      return true
    })

    if (filters.sortField !== 'manual') {
      list = [...list].sort((a, b) => {
        let av, bv
        switch (filters.sortField) {
          case 'title': av = (a.title || '').toLowerCase(); bv = (b.title || '').toLowerCase(); break
          case 'subject': av = (a.subject || '').toLowerCase(); bv = (b.subject || '').toLowerCase(); break
          case 'date':
            av = a.date_precise || (a.date_estimated_year ? String(a.date_estimated_year) : '')
            bv = b.date_precise || (b.date_estimated_year ? String(b.date_estimated_year) : '')
            break
          default: av = a.created_at; bv = b.created_at
        }
        if (av < bv) return filters.sortDir === 'asc' ? -1 : 1
        if (av > bv) return filters.sortDir === 'asc' ? 1 : -1
        return 0
      })
    }
    return list
  }, [folderScopedItems, filters])

  if (session === undefined) {
    return (
      <div className="login-screen">
        <div className="login-box" style={{ textAlign: 'center' }}>
          <h1 className="serif">Research Archive</h1>
          <p className="mono" style={{ fontSize: 12.5 }}>Opening your archive from OneDrive…</p>
        </div>
      </div>
    )
  }
  if (!session) return <Login error={loadError} />

  const ownerId = session.user.id
  const activeProject = projects.find(p => p.id === activeProjectId)

  // ---- project actions ----
  async function saveProject(fields) {
    if (editingProject) {
      await db.from('projects').update(fields).eq('id', editingProject.id)
    } else {
      await db.from('projects').insert({ ...fields, owner_id: ownerId, sort_order: projects.length })
    }
    setShowProjectModal(false)
    setEditingProject(null)
    loadProjects(ownerId)
  }

  async function deleteProject(id) {
    await db.from('projects').delete().eq('id', id)
    setShowProjectModal(false)
    setEditingProject(null)
    if (activeProjectId === id) setActiveProjectId(null)
    loadProjects(ownerId); loadCounts()
  }

  // ---- folder actions ----
  async function saveFolder(fields) {
    if (editingFolder) {
      await db.from('folders').update(fields).eq('id', editingFolder.id)
    } else {
      await db.from('folders').insert({ ...fields, owner_id: ownerId, project_id: activeProjectId, sort_order: folders.length })
    }
    setShowFolderModal(false)
    setEditingFolder(null)
    loadFolders(activeProjectId)
  }

  async function deleteFolder(id) {
    await db.from('folders').delete().eq('id', id)
    setShowFolderModal(false)
    setEditingFolder(null)
    if (activeFolderId === id) setActiveFolderId(null)
    loadFolders(activeProjectId); loadItems(activeProjectId)
  }

  // ---- item actions ----
  async function moveItem(itemId, folderId) {
    setItems(prev => prev.map(i => i.id === itemId ? { ...i, folder_id: folderId } : i))
    await db.from('items').update({ folder_id: folderId }).eq('id', itemId)
  }

  // Persists the on-screen order after a drag-to-reposition. orderedIds is
  // the full visible list (folder view or "All items") in its new order.
  async function reorderItems(orderedIds) {
    const positionById = new Map(orderedIds.map((id, index) => [id, index]))
    setItems(prev => {
      const updated = prev.map(i => positionById.has(i.id) ? { ...i, sort_order: positionById.get(i.id) } : i)
      return [...updated].sort((a, b) => {
        const posA = positionById.has(a.id) ? positionById.get(a.id) : Infinity
        const posB = positionById.has(b.id) ? positionById.get(b.id) : Infinity
        if (posA !== posB) return posA - posB
        return 0
      })
    })
    await Promise.all(
      orderedIds.map((id, index) => db.from('items').update({ sort_order: index }).eq('id', id))
    )
  }

  async function saveItem(itemId, fields) {
    await db.from('items').update(fields).eq('id', itemId)
    setEditingItem(null)
    loadItems(activeProjectId)
  }

  async function deleteItem(itemId) {
    await db.from('items').delete().eq('id', itemId)
    setEditingItem(null)
    loadItems(activeProjectId); loadCounts()
  }

  // ---- bulk selection actions ----
  function toggleSelect(id) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  function exitSelectMode() {
    setSelectMode(false)
    setSelectedIds(new Set())
  }

  async function bulkSetVersionType(versionType) {
    const ids = Array.from(selectedIds)
    await db.from('items').update({ version_type: versionType }).in('id', ids)
    exitSelectMode()
    loadItems(activeProjectId)
  }

  async function bulkAddTag(tag) {
    const ids = Array.from(selectedIds)
    const targets = items.filter(i => ids.includes(i.id))
    await Promise.all(targets.map(item => {
      const nextTags = Array.from(new Set([...(item.tags || []), tag]))
      return db.from('items').update({ tags: nextTags }).eq('id', item.id)
    }))
    exitSelectMode()
    loadItems(activeProjectId)
  }

  async function bulkMoveToFolder(folderId) {
    const ids = Array.from(selectedIds)
    await db.from('items').update({ folder_id: folderId }).in('id', ids)
    exitSelectMode()
    loadItems(activeProjectId)
  }

  async function bulkMoveToProject(projectId) {
    const ids = Array.from(selectedIds)
    await db.from('items').update({ project_id: projectId, folder_id: null }).in('id', ids)
    exitSelectMode()
    loadItems(activeProjectId); loadCounts()
  }

  async function bulkDelete() {
    const ids = Array.from(selectedIds)
    await db.from('items').delete().in('id', ids)
    exitSelectMode()
    loadItems(activeProjectId); loadCounts()
  }

  function handlePrint() {
    const folderNameById = Object.fromEntries(folders.map(f => [f.id, f.name]))
    printHandlist({
      title: `${activeProject?.name || 'Research Archive'}${activeFolderId ? ' — ' + (folderNameById[activeFolderId] || '') : ''}`,
      items: displayedItems,
      folderNameById,
    })
  }

  async function handleExportFigureList() {
    const folderNameById = Object.fromEntries(folders.map(f => [f.id, f.name]))
    const selected = items.filter(i => selectedIds.has(i.id))
    await exportFigureList({
      title: `${activeProject?.name || 'Research Archive'} — figure list`,
      items: selected,
      folderNameById,
    })
  }

  // Opens an item's metadata window from anywhere (search, a biography),
  // switching to its project first so folders and version links are loaded.
  async function openItemAnywhere(it) {
    if (it.project_id && it.project_id !== activeProjectId) {
      setActiveProjectId(it.project_id)
      await Promise.all([loadFolders(it.project_id), loadItems(it.project_id)])
    }
    setEditingItem(it)
  }

  function openBiography(bio) {
    setEditingBiography(bio)
    setShowBioModal(true)
  }

  function openLocation(loc) {
    setEditingLocation(loc)
    setShowLocModal(true)
  }

  function clearSearch() {
    if (searchResults !== null) { setSearchValue(''); setSearchResults(null); setPeopleResults([]); setDocResults([]) }
  }

  function handleSelectProject(id) {
    setShowBiographies(false)
    setShowLocations(false)
    setShowLibrary(false)
    clearSearch()
    setActiveProjectId(id)
  }

  function handleOpenBiographies() {
    setShowBiographies(true)
    setShowLocations(false)
    setShowLibrary(false)
    clearSearch()
    loadBiographies()
  }

  function handleOpenLocations() {
    setShowLocations(true)
    setShowBiographies(false)
    setShowLibrary(false)
    clearSearch()
    loadLocations()
  }

  // projectId: open the library filtered to that project (from a project's "Documents" button).
  function handleOpenLibrary(projectId = null) {
    setShowLibrary(true)
    setShowBiographies(false)
    setShowLocations(false)
    setLibraryFocusProject(projectId)
    clearSearch()
    loadDocuments()
  }

  const projectDocCount = activeProjectId ? documents.filter(d => (d.project_ids || []).includes(activeProjectId)).length : 0

  function handleSelectSubject(subject) {
    setShowSubjectIndex(false)
    setSearchValue(subject)
    runSearch(subject)
  }

  return (
    <div className="app-shell">
      <div className="mobile-bar">
        <button className="mobile-menu-btn" onClick={() => setMenuOpen(true)} aria-label="Open menu">☰</button>
        <span className="mobile-bar-title serif">
          {searchResults !== null ? 'Search' : showLibrary ? 'Document library' : showBiographies ? 'Biographies' : showLocations ? 'Locations' : (activeProject?.name || 'Archive')}
        </span>
      </div>
      {menuOpen && <div className="drawer-backdrop" onClick={() => setMenuOpen(false)} />}
      <div
        className={`sidebar-wrap ${menuOpen ? 'open' : ''}`}
        onClickCapture={(e) => {
          // On a phone, choosing anything in the menu closes it (typing in search doesn't).
          if (e.target.closest('button, li')) setTimeout(() => setMenuOpen(false), 0)
        }}
        onSubmitCapture={() => setTimeout(() => setMenuOpen(false), 0)}
      >
      <Sidebar
        projects={projects}
        activeProjectId={activeProjectId}
        onSelectProject={handleSelectProject}
        onNewProject={() => { setEditingProject(null); setShowProjectModal(true) }}
        onSignOut={() => db.auth.signOut()}
        itemCounts={itemCounts}
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        onSearchSubmit={runSearch}
        onOpenOneDriveExport={() => setShowOneDriveExport(true)}
        onOpenImport={() => setShowImport(true)}
        accountName={session.user.email}
        onOpenStats={() => setShowStats(true)}
        onOpenSubjectIndex={() => setShowSubjectIndex(true)}
        onOpenThumbnailBackfill={() => setShowThumbnailBackfill(true)}
        showingBiographies={showBiographies && !showLibrary && searchResults === null}
        onOpenBiographies={handleOpenBiographies}
        biographyCount={biographies.length}
        showingLocations={showLocations && !showLibrary && searchResults === null}
        onOpenLocations={handleOpenLocations}
        locationCount={locations.length}
        showingLibrary={showLibrary && searchResults === null}
        onOpenLibrary={() => handleOpenLibrary(null)}
        documentCount={documents.length}
      />
      </div>

      <main className="main">
        <SyncStatus />
        {projects.length === 0 && biographies.length === 0 && (
          <div className="bio-panel" style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '14px 16px', marginBottom: 18, background: 'var(--paper-raised)' }}>
            <strong>Your archive is empty.</strong>{' '}
            <span style={{ fontSize: 13, color: 'var(--slate)' }}>
              Moving over from the old Supabase version? Use the one-off import to copy everything across.
            </span>{' '}
            <button className="btn" style={{ marginLeft: 8 }} onClick={() => setShowImport(true)}>Import from Supabase</button>
          </div>
        )}
        {isOffline && (
          <div style={{
            background: '#F7EFE7', border: '1px solid #B08D3E', borderRadius: 6,
            padding: '8px 14px', fontSize: 12.5, marginBottom: 16, color: '#52544B',
          }}>
            You're offline — showing the last-loaded data and previously viewed photos. New uploads and edits will need a connection.
          </div>
        )}
        {searchResults !== null ? (
          <>
            <div className="board-header">
              <div>
                <h2 className="serif">Search results</h2>
                <p>
                  {searchResults.length} item(s){peopleResults.length > 0 ? `, ${peopleResults.length} person/people` : ''}{docResults.length > 0 ? `, ${docResults.length} document(s)` : ''} matching “{searchValue}”
                </p>
              </div>
            </div>
            {docResults.length > 0 && (
              <div style={{ marginBottom: 22 }}>
                <div className="sidebar-section-label">Documents</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {docResults.map(d => (
                    <button key={d.id} className="folder-chip" onClick={() => setEditingDocument(d)}>
                      {d.file_type === 'pdf' ? 'PDF' : 'W'} · {d.subject || d.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {peopleResults.length > 0 && (
              <div style={{ marginBottom: 22 }}>
                <div className="sidebar-section-label">People</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {peopleResults.map(b => (
                    <button key={b.id} className="folder-chip" onClick={() => openBiography(b)}>
                      {b.name}{lifeSpanShort(b) ? ` (${lifeSpanShort(b)})` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {searchResults.length === 0 ? (
              <div className="empty-state">No items matched that search.</div>
            ) : (
              <div className="board">
                {searchResults.map(item => (
                  <div key={item.id} style={{ position: 'relative' }}>
                    <ItemCard
                      item={item}
                      onClick={openItemAnywhere}
                      onImageClick={(it) => { setLightboxItem(it); setLightboxUrl(null) }}
                    />
                    <span style={{ position: 'absolute', top: 6, right: 6, fontSize: 10, background: '#23241F', color: '#F2EEE4', padding: '2px 6px', borderRadius: 3 }}>
                      {projectNames[item.project_id] || 'project'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : showLibrary ? (
          <DocumentLibraryView
            documents={documents}
            projects={projects}
            projectNames={projectNames}
            focusProjectId={libraryFocusProject}
            onOpen={setEditingDocument}
            onAdd={() => setShowDocUpload(true)}
          />
        ) : showBiographies ? (
          <BiographiesView
            biographies={biographies}
            projects={projects}
            loading={bioLoading && biographies.length === 0}
            error={bioError}
            onOpen={openBiography}
            onNew={() => openBiography(null)}
          />
        ) : showLocations ? (
          <LocationsView
            locations={locations}
            projects={projects}
            loading={locLoading && locations.length === 0}
            error={locError}
            onOpen={openLocation}
            onNew={() => openLocation(null)}
          />
        ) : activeProject ? (
          <>
            <div className="board-header">
              <div>
                <h2 className="serif" onClick={() => { setEditingProject(activeProject); setShowProjectModal(true) }} style={{ cursor: 'pointer' }}>
                  {activeProject.name}
                </h2>
                {activeProject.description && <p>{activeProject.description}</p>}
              </div>
              <div className="header-actions">
                <button className="btn btn-outline" onClick={() => { setEditingProject(activeProject); setShowProjectModal(true) }}>Edit project</button>
                <button className="btn btn-outline" onClick={() => handleOpenLibrary(activeProjectId)}
                  title="Documents in the library linked to this project">
                  Documents{projectDocCount ? ` (${projectDocCount})` : ''}
                </button>
                <button
                  className="btn btn-outline"
                  onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
                >
                  {selectMode ? 'Exit select' : 'Select items'}
                </button>
                <button className="btn" onClick={() => setShowUpload(true)}>+ Add items</button>
              </div>
            </div>

            {selectMode && (
              <BulkActionBar
                count={selectedIds.size}
                projects={projects}
                currentProjectId={activeProjectId}
                folders={folders}
                onSetVersionType={bulkSetVersionType}
                onMoveToProject={bulkMoveToProject}
                onMoveToFolder={bulkMoveToFolder}
                onAddTag={bulkAddTag}
                onDelete={bulkDelete}
                onCancel={exitSelectMode}
                onExportFigureList={handleExportFigureList}
                onShare={() => setShareTarget(items.filter(i => selectedIds.has(i.id)))}
              />
            )}

            <button className="btn btn-outline mobile-only filters-toggle" onClick={() => setFiltersOpen(o => !o)}>
              {filtersOpen ? 'Hide filters' : 'Filters & sorting'}
            </button>
            <div className={`filter-wrap ${filtersOpen ? 'open' : ''}`}>
            <FilterBar
              filters={filters}
              onChange={setFilters}
              tagOptions={tagOptions}
              savedViews={savedViews}
              activeViewId={activeViewId}
              onApplyView={applyView}
              onSaveView={saveCurrentView}
              onDeleteView={deleteSavedView}
              shownCount={displayedItems.length}
              totalCount={folderScopedItems.length}
              onPrint={handlePrint}
            />
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
              <button
                className={`folder-chip ${viewMode === 'grid' ? 'active' : ''}`}
                onClick={() => setViewMode('grid')}
              >
                Grid
              </button>
              <button
                className={`folder-chip ${viewMode === 'timeline' ? 'active' : ''}`}
                onClick={() => setViewMode('timeline')}
              >
                Timeline
              </button>
            </div>

            {viewMode === 'timeline' ? (
              <TimelineView items={displayedItems} onItemClick={setEditingItem} />
            ) : (
              <Board
                folders={folders}
                activeFolderId={activeFolderId}
                onSelectFolder={setActiveFolderId}
                onEditFolder={(f) => { setEditingFolder(f); setShowFolderModal(true) }}
                onNewFolder={() => { setEditingFolder(null); setShowFolderModal(true) }}
                items={displayedItems}
                onItemClick={setEditingItem}
                onImageClick={(it) => { setLightboxItem(it); setLightboxUrl(null) }}
                onMoveItem={moveItem}
                onReorder={reorderItems}
                allowReorder={filters.sortField === 'manual'}
                selectMode={selectMode}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
              />
            )}
          </>
        ) : (
          <div className="empty-state" style={{ marginTop: 60 }}>
            {projects.length === 0
              ? 'Create your first project to begin organising your archive.'
              : 'Select a project from the left.'}
          </div>
        )}
      </main>

      {showProjectModal && (
        <ProjectModal
          project={editingProject}
          onSave={saveProject}
          onDelete={deleteProject}
          onClose={() => { setShowProjectModal(false); setEditingProject(null) }}
        />
      )}

      {showFolderModal && (
        <FolderModal
          folder={editingFolder}
          onSave={saveFolder}
          onDelete={deleteFolder}
          onClose={() => { setShowFolderModal(false); setEditingFolder(null) }}
        />
      )}

      {editingItem && (
        <ItemModal
          item={editingItem}
          candidateItems={items}
          folders={folders}
          tagOptions={tagOptions}
          projectName={activeProject?.name || projectNames[editingItem.project_id]}
          onSave={saveItem}
          onDelete={deleteItem}
          onClose={() => setEditingItem(null)}
          onCompare={(a, b) => setCompareItems([a, b])}
          onShare={(it) => setShareTarget([it])}
          onItemsChanged={() => { loadItems(activeProjectId); loadCounts() }}
          biographies={biographies}
          onOpenBiography={(b) => { setEditingItem(null); openBiography(b) }}
          onBiographiesChanged={loadBiographies}
        />
      )}

      {showDocUpload && (
        <DocumentUploadModal
          ownerId={ownerId}
          projects={projects}
          defaultProjectId={libraryFocusProject}
          onClose={() => setShowDocUpload(false)}
          onDone={loadDocuments}
        />
      )}

      {editingDocument && (
        <DocumentModal
          key={editingDocument.id}
          document={editingDocument}
          projects={projects}
          onClose={() => setEditingDocument(null)}
          onChanged={loadDocuments}
        />
      )}

      {showBioModal && (
        <BiographyModal
          key={editingBiography?.id || 'new'}
          biography={editingBiography}
          ownerId={ownerId}
          projects={projects}
          projectNames={projectNames}
          onClose={() => { setShowBioModal(false); setEditingBiography(null) }}
          onChanged={loadBiographies}
          onOpenItem={(it) => { setShowBioModal(false); setEditingBiography(null); openItemAnywhere(it) }}
        />
      )}

      {showLocModal && (
        <LocationModal
          key={editingLocation?.id || 'new'}
          location={editingLocation}
          areas={[...new Set(locations.map(l => l.area).filter(Boolean))]}
          ownerId={ownerId}
          projects={projects}
          projectNames={projectNames}
          onClose={() => { setShowLocModal(false); setEditingLocation(null) }}
          onChanged={loadLocations}
          onOpenItem={(it) => { setShowLocModal(false); setEditingLocation(null); openItemAnywhere(it) }}
        />
      )}

      {shareTarget && (
        <ShareModal
          ownerId={ownerId}
          items={shareTarget}
          defaultTitle={shareTarget.length === 1 ? (shareTarget[0].title || 'Shared item') : `${activeProject?.name || 'Research Archive'} — ${shareTarget.length} items`}
          onClose={() => setShareTarget(null)}
        />
      )}

      {showSubjectIndex && (
        <SubjectIndexModal
          onClose={() => setShowSubjectIndex(false)}
          onSelectSubject={handleSelectSubject}
        />
      )}

      {compareItems && (
        <VersionDiffModal
          itemA={compareItems[0]}
          itemB={compareItems[1]}
          onClose={() => setCompareItems(null)}
        />
      )}

      {lightboxItem && (
        <Lightbox
          item={lightboxItem}
          preloadedUrl={lightboxUrl}
          onClose={() => { setLightboxItem(null); setLightboxUrl(null) }}
          onEditMetadata={(it) => { setLightboxItem(null); setLightboxUrl(null); setEditingItem(it) }}
          onEditImage={(it) => { setLightboxItem(null); setLightboxUrl(null); setEditingImageItem(it) }}
          onSaved={() => { loadItems(activeProjectId); loadCounts() }}
        />
      )}

      {editingImageItem && (
        <ImageEditor
          item={editingImageItem}
          onClose={() => setEditingImageItem(null)}
          onSaved={() => { setEditingImageItem(null); loadItems(activeProjectId); loadCounts() }}
        />
      )}

      {showImport && (
        <ImportModal
          onClose={() => setShowImport(false)}
          onDone={() => { loadProjects(ownerId); loadCounts(); loadBiographies() }}
        />
      )}

      {showOneDriveExport && (
        <OneDriveExportModal
          projects={projects}
          onClose={() => setShowOneDriveExport(false)}
        />
      )}

      {showStats && (
        <StatsModal projects={projects} onClose={() => setShowStats(false)} />
      )}

      {showThumbnailBackfill && (
        <ThumbnailBackfillModal
          ownerId={ownerId}
          onClose={() => { setShowThumbnailBackfill(false); loadItems(activeProjectId); loadCounts() }}
        />
      )}

      {showUpload && (
        <UploadModal
          ownerId={ownerId}
          projectId={activeProjectId}
          folderId={activeFolderId}
          onDone={() => { setShowUpload(false); loadItems(activeProjectId); loadCounts() }}
          onClose={() => setShowUpload(false)}
        />
      )}
    </div>
  )
}
