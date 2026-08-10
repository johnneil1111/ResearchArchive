import { DndContext, DragOverlay, useDroppable, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, rectSortingStrategy, arrayMove } from '@dnd-kit/sortable'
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
  items, onItemClick, onImageClick, onMoveItem, onReorder, allowReorder,
  selectMode, selectedIds, onToggleSelect,
}) {
  const [activeDragItem, setActiveDragItem] = useState(null)

  // Dragging now starts only from each card's dedicated handle (not the
  // whole card), so a small movement threshold on mouse and a brief
  // press-and-hold on touch are enough to avoid accidental drags —
  // ordinary taps/scrolls elsewhere on a card are never affected.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } })
  )

  const allChip = useDroppable({ id: 'folder-all' })

  // Filtering (folder, version type, tags, dates, etc.) is done by the
  // caller — `items` here is already exactly what should be displayed.
  const visibleItems = items

  function handleDragStart(event) {
    const item = items.find(i => i.id === event.active.id)
    setActiveDragItem(item || null)
  }

  function handleDragEnd(event) {
    setActiveDragItem(null)
    const { active, over } = event
    if (!over) return
    const targetId = String(over.id)

    if (targetId === 'folder-all') return

    if (targetId.startsWith('folder-')) {
      onMoveItem(active.id, targetId.replace('folder-', ''))
      return
    }

    if (!allowReorder) return

    // Otherwise it was dropped on (or near) another card — reorder within
    // the currently visible set.
    if (targetId === String(active.id)) return
    const oldIndex = visibleItems.findIndex(i => i.id === active.id)
    const newIndex = visibleItems.findIndex(i => i.id === over.id)
    if (oldIndex === -1 || newIndex === -1) return
    const reordered = arrayMove(visibleItems, oldIndex, newIndex)
    onReorder(reordered.map(i => i.id))
  }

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
          No items match here. Try clearing filters, or use “Add items” to upload, or drag cards in from another folder.
        </div>
      ) : (
        <SortableContext items={visibleItems.map(i => i.id)} strategy={rectSortingStrategy}>
          <div className="board">
            {visibleItems.map(item => (
              <ItemCard
                key={item.id}
                item={item}
                onClick={onItemClick}
                onImageClick={onImageClick}
                selectMode={selectMode}
                selected={selectedIds?.has(item.id)}
                onToggleSelect={onToggleSelect}
              />
            ))}
          </div>
        </SortableContext>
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
