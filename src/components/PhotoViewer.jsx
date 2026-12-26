import { createPortal } from 'react-dom'
import Lightbox from './Lightbox'

/** The photo viewer for pictures attached to a person or location, opened over their window. */
export default function PhotoViewer({ file, ownerName, onAsk, onClose }) {
  const item = {
    file_path: file.file_path,
    file_type: file.file_type,
    original_filename: file.original_filename,
    subject: ownerName,
    title: file.caption || '',
  }
  return createPortal(
    <div onClick={e => e.stopPropagation()}>
      <Lightbox item={item} onAsk={onAsk} onClose={onClose} />
    </div>,
    document.body,
  )
}
