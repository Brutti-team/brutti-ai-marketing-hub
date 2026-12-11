import { useEffect, useRef, useState } from 'react'
import { formatDisplayDateTime } from './lib/formatDate'
import { filesFromDataTransfer, isLeavingDropTarget, uniqueAcceptedFiles } from './lib/imagePickerFiles.js'
import { shrinkImageToWebp } from './lib/imageUpload.js'
import {
  ROOT_FOLDER_ID,
  createHubFolder,
  deleteHubFile,
  deleteHubFolder,
  getHubFolderPath,
  listHubEntries,
  saveHubFile,
} from './lib/hubFilesStore.js'
import './files-hub.css'

function fmtSize(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

function FolderMark() {
  return (
    <svg className="files-hub-folder-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-10Z" />
    </svg>
  )
}

export default function FilesHub({ toast }) {
  const inputRef = useRef(null)
  const nameRef = useRef(null)
  const urlsRef = useRef(new Map())
  const folderIdRef = useRef(ROOT_FOLDER_ID)
  const [folderId, setFolderId] = useState(ROOT_FOLDER_ID)
  const [path, setPath] = useState([])
  const [folders, setFolders] = useState([])
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [naming, setNaming] = useState(false)
  const [folderName, setFolderName] = useState('')

  folderIdRef.current = folderId

  const showFiles = (rows) => {
    urlsRef.current.forEach((url) => URL.revokeObjectURL(url))
    const next = new Map()
    const mapped = rows.map((row) => {
      const url = row.blob ? URL.createObjectURL(row.blob) : ''
      if (url) next.set(row.id, url)
      return { id: row.id, name: row.name, mimeType: row.mimeType, bytes: row.bytes, createdAt: row.createdAt, url }
    })
    urlsRef.current = next
    setItems(mapped)
  }

  const refresh = async (id = folderIdRef.current) => {
    const [{ folders: nextFolders, files }, nextPath] = await Promise.all([
      listHubEntries(id),
      getHubFolderPath(id),
    ])
    setFolders(nextFolders)
    setPath(nextPath)
    showFiles(files)
  }

  useEffect(() => {
    let cancelled = false
    Promise.all([listHubEntries(ROOT_FOLDER_ID), getHubFolderPath(ROOT_FOLDER_ID)])
      .then(([{ folders: nextFolders, files }]) => {
        if (cancelled) return
        setFolders(nextFolders)
        setPath([])
        showFiles(files)
      })
      .catch((err) => { if (!cancelled) setError(err.message || 'Could not read files.') })
    return () => {
      cancelled = true
      urlsRef.current.forEach((url) => URL.revokeObjectURL(url))
      urlsRef.current = new Map()
    }
  }, [])

  const openFolder = async (id) => {
    setError('')
    setNaming(false)
    setFolderId(id)
    folderIdRef.current = id
    try {
      await refresh(id)
    } catch (err) {
      setError(err.message || 'Could not open folder.')
    }
  }

  const addFiles = async (picked) => {
    const { files } = uniqueAcceptedFiles(picked, 'image/*')
    if (!files.length) {
      setError('Use a PNG, JPG, WEBP or GIF image.')
      return
    }
    setBusy(true)
    setError('')
    let saved = 0
    try {
      for (const file of files) {
        const prepared = await shrinkImageToWebp(file)
        await saveHubFile({ ...prepared, parentId: folderIdRef.current })
        saved += 1
      }
      await refresh()
      toast?.(saved === 1 ? 'Image saved as WebP.' : `${saved} images saved as WebP.`)
    } catch (err) {
      setError(err.message || 'Could not save image.')
    } finally {
      setBusy(false)
    }
  }

  const onPick = (event) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (files.length) addFiles(files)
  }

  const onDrop = (event) => {
    event.preventDefault()
    setDragging(false)
    const files = filesFromDataTransfer(event.dataTransfer, 'image/*')
    if (files.length) addFiles(files)
  }

  const startFolder = () => {
    setNaming(true)
    setFolderName('')
    setError('')
    window.setTimeout(() => nameRef.current?.focus(), 0)
  }

  const saveFolder = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await createHubFolder({ name: folderName, parentId: folderIdRef.current })
      setNaming(false)
      setFolderName('')
      await refresh()
      toast?.('Folder created.')
    } catch (err) {
      setError(err.message || 'Could not create folder.')
    } finally {
      setBusy(false)
    }
  }

  const download = (item) => {
    if (!item.url) return
    const link = document.createElement('a')
    link.href = item.url
    link.download = item.name || 'image.webp'
    link.rel = 'noreferrer'
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const removeFile = async (item) => {
    if (!window.confirm(`Delete “${item.name}”?`)) return
    try {
      await deleteHubFile(item.id)
      await refresh()
      toast?.('File deleted.')
    } catch (err) {
      setError(err.message || 'Could not delete file.')
    }
  }

  const removeFolder = async (folder) => {
    if (!window.confirm(`Delete folder “${folder.name}” and everything inside?`)) return
    try {
      await deleteHubFolder(folder.id)
      await refresh()
      toast?.('Folder deleted.')
    } catch (err) {
      setError(err.message || 'Could not delete folder.')
    }
  }

  const empty = !folders.length && !items.length && !naming

  return (
    <div className="page files-hub-page">
      <div className="page-header">
        <div>
          <h1>Files</h1>
          <p>Save any image here as WebP. It stays on this device for next time.</p>
        </div>
        <div className="page-actions">
          <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={onPick} />
          <button type="button" className="button secondary" disabled={busy} onClick={startFolder}>New folder</button>
          <button type="button" className="button primary" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? 'Saving…' : 'Add images'}
          </button>
        </div>
      </div>

      {path.length ? (
        <nav className="files-hub-crumb" aria-label="Folder">
          <button type="button" onClick={() => openFolder(ROOT_FOLDER_ID)}>Files</button>
          {path.map((folder) => (
            <span key={folder.id}>
              <span aria-hidden="true">/</span>
              <button type="button" onClick={() => openFolder(folder.id)}>{folder.name}</button>
            </span>
          ))}
        </nav>
      ) : null}

      <section
        className={`files-hub-drop${dragging ? ' is-dragging' : ''}`}
        onDragEnter={(event) => { event.preventDefault(); setDragging(true) }}
        onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }}
        onDragLeave={(event) => { if (isLeavingDropTarget(event)) setDragging(false) }}
        onDrop={onDrop}
      >
        {error ? <p className="files-hub-error" role="alert">{error}</p> : null}
        {naming ? (
          <form className="files-hub-new-folder" onSubmit={saveFolder}>
            <label>
              <span>Folder name</span>
              <input
                ref={nameRef}
                value={folderName}
                onChange={(event) => setFolderName(event.target.value)}
                placeholder="e.g. Kiosk photos"
                maxLength={80}
                required
              />
            </label>
            <div>
              <button type="button" className="button secondary" onClick={() => { setNaming(false); setFolderName('') }}>Cancel</button>
              <button type="submit" className="button primary" disabled={busy}>Create folder</button>
            </div>
          </form>
        ) : null}
        {empty ? (
          <div className="files-hub-empty">
            <strong>{folderId ? 'This folder is empty.' : 'No files yet.'}</strong>
            <p>{folderId ? 'Add images or another folder here.' : 'Make a folder, or add images. Each image is stored as WebP.'}</p>
          </div>
        ) : (
          <div className="files-hub-grid">
            {folders.map((folder) => (
              <article key={folder.id} className="files-hub-card is-folder">
                <button type="button" className="files-hub-thumb" onClick={() => openFolder(folder.id)} aria-label={`Open ${folder.name}`}>
                  <FolderMark />
                </button>
                <div className="files-hub-meta">
                  <strong title={folder.name}>{folder.name}</strong>
                  <small>Folder</small>
                  <div className="files-hub-actions">
                    <button type="button" className="button secondary small" onClick={() => openFolder(folder.id)}>Open folder</button>
                    <button type="button" className="button secondary small" onClick={() => removeFolder(folder)}>Delete</button>
                  </div>
                </div>
              </article>
            ))}
            {items.map((item) => (
              <article key={item.id} className="files-hub-card">
                <button type="button" className="files-hub-thumb" onClick={() => download(item)} aria-label={`Download ${item.name}`}>
                  {item.url ? <img src={item.url} alt="" /> : <span>WebP</span>}
                </button>
                <div className="files-hub-meta">
                  <strong title={item.name}>{item.name}</strong>
                  <small>WebP · {fmtSize(item.bytes)} · {item.createdAt ? formatDisplayDateTime(item.createdAt) : '—'}</small>
                  <div className="files-hub-actions">
                    <button type="button" className="button secondary small" onClick={() => download(item)}>Download</button>
                    <button type="button" className="button secondary small" onClick={() => removeFile(item)}>Delete</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
