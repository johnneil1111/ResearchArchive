import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useEffect, useRef, useState } from 'react'
import { getThumbUrl } from '../lib/db'

export default function ItemCard({ item, onClick, onImageClick, selectMode, selected, onToggleSelect }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: selectMode,
  })
  const [thumbUrl, setThumbUrl] = useState(null)
  const [inView, setInView] = useState(false)
  const cardRef = useRef(null)

  // Only fetch a signed URL (a network round trip) once the card has
  // actually scrolled into view, instead of every card doing this at once.
  useEffect(() => {
    if (!cardRef.current) return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) { setInView(true); observer.disconnect() } },
      { rootMargin: '400px' } // start loading a bit before it's actually visible
    )
    observer.observe(cardRef.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let active = true
    if (!inView) return
    const path = item.thumbnail_path || (item.file_type === 'image' ? item.file_path : null)
    if (path) {
      getThumbUrl(path).then(url => { if (active) setThumbUrl(url) })
    } else {
      setThumbUrl(null) // e.g. a document's cover photo was removed
    }
    return () => { active = false }
  }, [inView, item.thumbnail_path, item.file_path, item.file_type])

  // A document's picture is only its cover, so clicking it opens the details, not the photo viewer.
  const isPicture = item.file_type === 'image' || item.file_type === 'video'

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const dateLabel = item.date_precise
    ? item.date_precise
    : item.date_estimated_year
      ? `c. ${item.date_estimated_year}`
      : null

  // Press and hold a card (about half a second) to select it without opening it.
  const pressTimer = useRef(null)
  const pressStart = useRef(null)
  const longPressed = useRef(false)
  function onPointerDown(e) {
    if (!onToggleSelect || e.button > 0) return
    if (e.target.closest('.drag-handle, .select-tick')) return
    longPressed.current = false
    pressStart.current = { x: e.clientX, y: e.clientY }
    clearTimeout(pressTimer.current)
    pressTimer.current = setTimeout(() => {
      longPressed.current = true
      onToggleSelect(item.id)
      if (navigator.vibrate) navigator.vibrate(15)
    }, 500)
  }
  function onPointerMove(e) {
    const s = pressStart.current
    if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) clearTimeout(pressTimer.current)
  }
  function cancelPress() { clearTimeout(pressTimer.current); pressStart.current = null }
  useEffect(() => () => clearTimeout(pressTimer.current), [])

  function cardClick() {
    if (longPressed.current) { longPressed.current = false; return }
    if (selectMode) onToggleSelect(item.id)
    else onClick(item)
  }

  return (
    <div
      ref={(node) => { setNodeRef(node); cardRef.current = node }}
      style={style}
      className={`item-card ${isDragging ? 'dragging' : ''} ${selected ? 'card-selected' : ''} ${onToggleSelect ? 'selectable' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={onToggleSelect ? (e) => e.preventDefault() : undefined}
    >
      {onToggleSelect && (
        // Tick circle: tap it to select the item without opening it.
        <button
          type="button"
          className={`select-tick ${selected ? 'on' : ''}`}
          aria-label={selected ? 'Unselect item' : 'Select item'}
          aria-pressed={!!selected}
          onClick={(e) => { e.stopPropagation(); onToggleSelect(item.id) }}
        >
          {selected ? '✓' : ''}
        </button>
      )}
      {!selectMode && (
        // Dedicated drag handle — dragging is initiated here only, so the rest
        // of the card scrolls and taps normally (important for touch/iPad).
        <div className="drag-handle" {...listeners} {...attributes} aria-label="Drag to reposition">⠿</div>
      )}

      {!isPicture && thumbUrl && <div className="video-badge" aria-hidden="true">{item.file_type === 'pdf' ? 'PDF' : item.file_type === 'document' ? 'Document' : 'File'}</div>}
      {item.file_type === 'video' && (thumbUrl || inView) && <div className="video-badge" aria-hidden="true">▶ Video</div>}
      {thumbUrl ? (
        <img
          className="item-thumb"
          src={thumbUrl}
          alt={item.title || 'item'}
          loading="lazy"
          onClick={(e) => { e.stopPropagation(); if (longPressed.current) { longPressed.current = false; return } (selectMode || !isPicture) ? cardClick() : onImageClick(item, null) }}
        />
      ) : item.file_type === 'document' ? (
        <div
          className="item-thumb-placeholder"
          onClick={(e) => { e.stopPropagation(); cardClick() }}
          style={{ display: 'block', textAlign: 'left', padding: '12px 14px', background: 'var(--paper)', color: 'var(--slate)' }}
        >
          <div style={{ fontSize: 10, letterSpacing: '0.06em', marginBottom: 6, color: 'var(--rust)' }}>DOCUMENT</div>
          <div style={{ fontSize: 11.5, lineHeight: 1.4, textTransform: 'none', overflow: 'hidden', maxHeight: '4.2em' }}>
            {(item.body_text || 'No text extracted').slice(0, 220)}
          </div>
        </div>
      ) : (
        <div className="item-thumb-placeholder" onClick={(e) => { e.stopPropagation(); if (item.file_type === 'video' && !selectMode && !longPressed.current) onImageClick(item, null); else cardClick() }}>
          {inView ? (item.file_type || 'file') : ''}
        </div>
      )}
      <div className="item-body" onClick={cardClick}>
        {item.subject ? (
          <>
            <p className="item-title">{item.subject}</p>
            {item.title && <p style={{ fontSize: 13.5, color: '#52544B', margin: '0 0 5px' }}>{item.title}</p>}
          </>
        ) : (
          <p className="item-title">{item.title || 'Untitled item'}</p>
        )}
        <div className="item-meta-row">
          <span className={`version-badge ${item.version_type}`}>{item.version_type}</span>
          {item.image_quality && <span className={`quality-badge quality-${item.image_quality}`}>{item.image_quality}</span>}
          {dateLabel && <span className="mono">{dateLabel}</span>}
        </div>
        {item.location && <div className="item-meta-row">{item.location}</div>}
        {item.parent_item_id && <div className="link-indicator">↳ linked to source</div>}
      </div>
    </div>
  )
}
