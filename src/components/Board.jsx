import { DndContext, DragOverlay, useDroppable, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { useState } from 'react'
import ItemCard from './ItemCard'

function FolderDropChip({ folder, active, onClick }) {
  const { setNodeRef, isOver } = useDroppable({ id: `folder-${folder.id}` })
  return (
    <button
      ref={setNodeRef}
      className={`folder-chip ${active ? 'active' : ''} ${isOver ? 'drag-over' : ''}`}
      onClick={onClick}
    >
      {folder.name}
    </button>
  )
}

export default function Board({
  folders, activeFolderId, onSelectFolder, onEditFolder, onNewFolder,
  items, onItemClick, onMoveItem,
}) {
  const [activeDragItem, setActiveDragItem] = useState(null)

  // Require a small amount of pointer movement before a drag starts,
  // so a plain click on a card still fires onClick instead of always
  // being swallowed as the start of a drag.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  )

  const allChip = useDroppable({ id: 'folder-all' })

  function handleDragStart(event) {
    const item = items.find(i => i.id === event.active.id)
    setActiveDragItem(item || null)
  }

  function handleDragEnd(event) {
    setActiveDragItem(null)
    const { active, over } = event
    if (!over) return
    const targetId = over.id
    if (targetId === 'folder-all') return
    const folderId = targetId.replace('folder-', '')
    onMoveItem(active.id, folderId)
  }

  const visibleItems = activeFolderId
    ? items.filter(i => i.folder_id === activeFolderId)
    : items

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="folder-rail">
        <button
          ref={allChip.setNodeRef}
          className={`folder-chip ${!activeFolderId ? 'active' : ''} ${allChip.isOver ? 'drag-over' : ''}`}
          onClick={() => onSelectFolder(null)}
        >
          All items
        </button>
        {folders.map(f => (
          <FolderDropChip
            key={f.id}
            folder={f}
            active={activeFolderId === f.id}
            onClick={() => onSelectFolder(f.id)}
          />
        ))}
        <button className="folder-chip" style={{ borderStyle: 'dashed' }} onClick={onNewFolder}>
          + Folder
        </button>
        {activeFolderId && (
          <button
            className="folder-chip"
            onClick={() => onEditFolder(folders.find(f => f.id === activeFolderId))}
          >
            Edit folder
          </button>
        )}
      </div>

      {visibleItems.length === 0 ? (
        <div className="empty-state">
          No items here yet. Use “Add items” to upload, or drag cards here from another folder.
        </div>
      ) : (
        <div className="board">
          {visibleItems.map(item => (
            <ItemCard key={item.id} item={item} onClick={onItemClick} />
          ))}
        </div>
      )}

      <DragOverlay>
        {activeDragItem ? (
          <div className="item-card" style={{ width: 200 }}>
            <div className="item-body">
              <p className="item-title">{activeDragItem.title || 'Untitled item'}</p>
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
