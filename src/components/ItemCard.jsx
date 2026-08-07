import { useDraggable } from '@dnd-kit/core'
import { useEffect, useState } from 'react'
import { getSignedUrl } from '../lib/supabase'

export default function ItemCard({ item, onClick }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: item.id,
  })
  const [thumbUrl, setThumbUrl] = useState(null)

  useEffect(() => {
    let active = true
    const path = item.thumbnail_path || (item.file_type === 'image' ? item.file_path : null)
    if (path) {
      getSignedUrl(path).then(url => { if (active) setThumbUrl(url) })
    }
    return () => { active = false }
  }, [item.thumbnail_path, item.file_path, item.file_type])

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined

  const dateLabel = item.date_precise
    ? item.date_precise
    : item.date_estimated_year
      ? `c. ${item.date_estimated_year}`
      : null

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={`item-card ${isDragging ? 'dragging' : ''}`}
      onClick={() => onClick(item)}
    >
      {thumbUrl ? (
        <img className="item-thumb" src={thumbUrl} alt={item.title || 'item'} />
      ) : (
        <div className="item-thumb-placeholder">{item.file_type || 'file'}</div>
      )}
      <div className="item-body">
        <p className="item-title">{item.title || 'Untitled item'}</p>
{item.subject && <p style={{ fontSize: 12, color: '#52544B', margin: '0 0 4px' }}>{item.subject}</p>}
        <div className="item-meta-row">
          <span className={`version-badge ${item.version_type}`}>{item.version_type}</span>
          {dateLabel && <span className="mono">{dateLabel}</span>}
        </div>
        {item.location && <div className="item-meta-row">{item.location}</div>}
        {item.parent_item_id && <div className="link-indicator">↳ linked to source</div>}
      </div>
    </div>
  )
}
