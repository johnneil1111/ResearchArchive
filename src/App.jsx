import { useEffect, useState, useCallback } from 'react'
import { supabase } from './lib/supabase'
import Login from './components/Login'
import Sidebar from './components/Sidebar'
import Board from './components/Board'
import ProjectModal from './components/ProjectModal'
import FolderModal from './components/FolderModal'
import ItemModal from './components/ItemModal'
import UploadModal from './components/UploadModal'
import VersionDiffModal from './components/VersionDiffModal'
import ItemCard from './components/ItemCard'

export default function App() {
  const [session, setSession] = useState(undefined) // undefined = loading
  const [projects, setProjects] = useState([])
  const [activeProjectId, setActiveProjectId] = useState(null)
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

  const [searchValue, setSearchValue] = useState('')
  const [searchResults, setSearchResults] = useState(null) // null = not searching
  const [projectNames, setProjectNames] = useState({})

  // ---- auth ----
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  // ---- initial data ----
  const loadProjects = useCallback(async () => {
    const { data } = await supabase.from('projects').select('*').order('sort_order').order('created_at')
    setProjects(data || [])
    if (data && data.length && !activeProjectId) setActiveProjectId(data[0].id)
  }, [activeProjectId])

  const loadCounts = useCallback(async () => {
    const { data } = await supabase.from('items').select('id, project_id')
    const counts = {}
    for (const row of data || []) {
      counts[row.project_id] = (counts[row.project_id] || 0) + 1
    }
    setItemCounts(counts)
  }, [])

  useEffect(() => {
    if (session) { loadProjects(); loadCounts() }
  }, [session])

  useEffect(() => {
    setProjectNames(Object.fromEntries(projects.map(p => [p.id, p.name])))
  }, [projects])

  async function runSearch(value) {
    const q = value === undefined ? searchValue : value
    if (!q || !q.trim()) { setSearchResults(null); return }
    const { data, error } = await supabase
      .from('items')
      .select('*')
      .textSearch('search_vector', q.trim(), { type: 'websearch' })
      .limit(100)
    if (error) { setSearchResults([]); return }
    setSearchResults(data || [])
  }

  // ---- project-scoped data ----
  const loadFolders = useCallback(async (projectId) => {
    if (!projectId) { setFolders([]); return }
    const { data } = await supabase.from('folders').select('*').eq('project_id', projectId).order('sort_order').order('created_at')
    setFolders(data || [])
  }, [])

  const loadItems = useCallback(async (projectId) => {
    if (!projectId) { setItems([]); return }
    const { data } = await supabase.from('items').select('*').eq('project_id', projectId).order('created_at', { ascending: false })
    setItems(data || [])
  }, [])

  useEffect(() => {
    setActiveFolderId(null)
    if (activeProjectId) { loadFolders(activeProjectId); loadItems(activeProjectId) }
  }, [activeProjectId])

  if (session === undefined) return null
  if (!session) return <Login />

  const ownerId = session.user.id
  const activeProject = projects.find(p => p.id === activeProjectId)

  // ---- project actions ----
  async function saveProject(fields) {
    if (editingProject) {
      await supabase.from('projects').update(fields).eq('id', editingProject.id)
    } else {
      await supabase.from('projects').insert({ ...fields, owner_id: ownerId, sort_order: projects.length })
    }
    setShowProjectModal(false)
    setEditingProject(null)
    loadProjects()
  }

  async function deleteProject(id) {
    await supabase.from('projects').delete().eq('id', id)
    setShowProjectModal(false)
    setEditingProject(null)
    if (activeProjectId === id) setActiveProjectId(null)
    loadProjects(); loadCounts()
  }

  // ---- folder actions ----
  async function saveFolder(fields) {
    if (editingFolder) {
      await supabase.from('folders').update(fields).eq('id', editingFolder.id)
    } else {
      await supabase.from('folders').insert({ ...fields, owner_id: ownerId, project_id: activeProjectId, sort_order: folders.length })
    }
    setShowFolderModal(false)
    setEditingFolder(null)
    loadFolders(activeProjectId)
  }

  async function deleteFolder(id) {
    await supabase.from('folders').delete().eq('id', id)
    setShowFolderModal(false)
    setEditingFolder(null)
    if (activeFolderId === id) setActiveFolderId(null)
    loadFolders(activeProjectId); loadItems(activeProjectId)
  }

  // ---- item actions ----
  async function moveItem(itemId, folderId) {
    setItems(prev => prev.map(i => i.id === itemId ? { ...i, folder_id: folderId } : i))
    await supabase.from('items').update({ folder_id: folderId }).eq('id', itemId)
  }

  async function saveItem(itemId, fields) {
    await supabase.from('items').update(fields).eq('id', itemId)
    setEditingItem(null)
    loadItems(activeProjectId)
  }

  async function deleteItem(itemId) {
    await supabase.from('items').delete().eq('id', itemId)
    setEditingItem(null)
    loadItems(activeProjectId); loadCounts()
  }

  return (
    <div className="app-shell">
      <Sidebar
        projects={projects}
        activeProjectId={activeProjectId}
        onSelectProject={setActiveProjectId}
        onNewProject={() => { setEditingProject(null); setShowProjectModal(true) }}
        onSignOut={() => supabase.auth.signOut()}
        itemCounts={itemCounts}
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        onSearchSubmit={runSearch}
      />

      <main className="main">
        {searchResults !== null ? (
          <>
            <div className="board-header">
              <div>
                <h2 className="serif">Search results</h2>
                <p>{searchResults.length} item(s) matching “{searchValue}”</p>
              </div>
            </div>
            {searchResults.length === 0 ? (
              <div className="empty-state">No items matched that search.</div>
            ) : (
              <div className="board">
                {searchResults.map(item => (
                  <div key={item.id} style={{ position: 'relative' }}>
                    <ItemCard
                      item={item}
                      onClick={async (it) => {
                        if (it.project_id !== activeProjectId) {
                          setActiveProjectId(it.project_id)
                          await Promise.all([loadFolders(it.project_id), loadItems(it.project_id)])
                        }
                        setEditingItem(it)
                      }}
                    />
                    <span style={{ position: 'absolute', top: 6, right: 6, fontSize: 10, background: '#23241F', color: '#F2EEE4', padding: '2px 6px', borderRadius: 3 }}>
                      {projectNames[item.project_id] || 'project'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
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
                <button className="btn" onClick={() => setShowUpload(true)}>+ Add items</button>
              </div>
            </div>

            <Board
              folders={folders}
              activeFolderId={activeFolderId}
              onSelectFolder={setActiveFolderId}
              onEditFolder={(f) => { setEditingFolder(f); setShowFolderModal(true) }}
              onNewFolder={() => { setEditingFolder(null); setShowFolderModal(true) }}
              items={items}
              onItemClick={setEditingItem}
              onMoveItem={moveItem}
            />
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
          onSave={saveItem}
          onDelete={deleteItem}
          onClose={() => setEditingItem(null)}
          onCompare={(a, b) => setCompareItems([a, b])}
        />
      )}

      {compareItems && (
        <VersionDiffModal
          itemA={compareItems[0]}
          itemB={compareItems[1]}
          onClose={() => setCompareItems(null)}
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
