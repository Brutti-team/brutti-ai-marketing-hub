import { useCallback, useEffect, useRef, useState } from 'react'
import { filesFromDataTransfer, isLeavingDropTarget, uniqueAcceptedFiles } from './lib/imagePickerFiles.js'
import { shrinkImageToWebp } from './lib/imageUpload.js'
import { CardEditButton } from './CardEditButton.jsx'
import {
  ROOT_FOLDER_ID,
  createHubFolder,
  deleteHubFile,
  deleteHubFolder,
  getHubFolderPath,
  listHubEntries,
  listHubFolders,
  listHubMeta,
  moveHubFile,
  renameHubFolder,
  saveHubFile,
} from './lib/hubFilesStore.js'
import { FILES_SYNC_EVENT, filesSync } from './lib/filesSync.js'
import { exportFilesHubFolderJpg, exportFilesHubJpg } from './lib/exportFilesHubJpg.js'
import './files-hub.css'

function FilesIconButton({ label, onClick, children }) {
  return (
    <button type="button" className="button secondary card-edit-btn" aria-label={label} onClick={onClick}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {children}
      </svg>
    </button>
  )
}

function FolderMark() {
  return (
    <svg className="files-hub-folder-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-10Z" />
    </svg>
  )
}

const SLIDE_MS = 3200
const ROOT_UPLOAD_NOTICE = 'Open a folder or create a new folder before uploading images.'
const ROOT_DROP_NOTICE = 'Open a folder or drop images onto a folder first.'

function FolderCoverSlideshow({ urls }) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const slideKey = urls.join('|')
  const count = urls.length

  useEffect(() => { setIndex(0) }, [slideKey])

  useEffect(() => {
    if (count < 2 || paused) return undefined
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    const id = window.setInterval(() => setIndex((current) => (current + 1) % count), SLIDE_MS)
    return () => window.clearInterval(id)
  }, [slideKey, count, paused])

  if (!urls.length) return <FolderMark />
  return (
    <span
      className="files-hub-slides"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {urls.map((url, slide) => (
        <img key={url} src={url} alt="" className={slide === index ? 'is-active' : ''} />
      ))}
      {urls.length > 1 ? <span className="files-hub-slide-count">{index + 1}/{urls.length}</span> : null}
    </span>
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
  const [viewing, setViewing] = useState(null)
  const [renamingId, setRenamingId] = useState('')
  const [dropFolderId, setDropFolderId] = useState('')
  const [allFolders, setAllFolders] = useState([])
  const [movingId, setMovingId] = useState('')
  const [renameValue, setRenameValue] = useState('')
  const renameRef = useRef(null)
  const touchStartX = useRef(null)

  const viewingIndex = viewing ? items.findIndex((item) => item.id === viewing.id) : -1
  const viewingItem = viewingIndex >= 0 ? items[viewingIndex] : viewing
  const goToPhoto = useCallback((nextIndex) => {
    if (!items.length) return
    const wrapped = ((nextIndex % items.length) + items.length) % items.length
    setViewing(items[wrapped])
  }, [items])

  folderIdRef.current = folderId

  const showEntries = (nextFolders, files) => {
    urlsRef.current.forEach((url) => URL.revokeObjectURL(url))
    const next = new Map()
    setFolders(nextFolders.map((folder) => {
      const blobs = Array.isArray(folder.coverBlobs) && folder.coverBlobs.length
        ? folder.coverBlobs
        : (folder.coverBlob ? [folder.coverBlob] : [])
      const previewUrls = blobs.map((blob, slide) => {
        const previewUrl = blob ? URL.createObjectURL(blob) : ''
        if (previewUrl) next.set(`folder:${folder.id}:${slide}`, previewUrl)
        return previewUrl
      }).filter(Boolean)
      return { id: folder.id, name: folder.name, previewUrls }
    }))
    setItems(files.map((row) => {
      const url = row.blob ? URL.createObjectURL(row.blob) : ''
      if (url) next.set(row.id, url)
      return { id: row.id, name: row.name, mimeType: row.mimeType, bytes: row.bytes, createdAt: row.createdAt, url }
    }))
    urlsRef.current = next
  }

  const refresh = async (id = folderIdRef.current) => {
    const [{ folders: nextFolders, files }, nextPath] = await Promise.all([
      listHubEntries(id),
      getHubFolderPath(id),
    ])
    setPath(nextPath)
    showEntries(nextFolders, files)
    try { setAllFolders(await listHubFolders()) } catch { /* keep the last folder list */ }
  }

  const markShared = async () => {
    try { filesSync().noteLocalChange(await listHubMeta()) } catch { /* sync retries on its own */ }
  }
  const refreshRef = useRef(refresh)
  refreshRef.current = refresh

  useEffect(() => {
    let cancelled = false
    Promise.all([listHubEntries(ROOT_FOLDER_ID), getHubFolderPath(ROOT_FOLDER_ID)])
      .then(([{ folders: nextFolders, files }]) => {
        if (cancelled) return
        setPath([])
        showEntries(nextFolders, files)
        listHubFolders().then((list) => { if (!cancelled) setAllFolders(list) }).catch(() => {})
      })
      .catch((err) => { if (!cancelled) setError(err.message || 'Could not read files.') })
    listHubMeta().then((items) => { if (!cancelled) return filesSync().noteLocalChange(items) }).catch(() => {})
    return () => {
      cancelled = true
      urlsRef.current.forEach((url) => URL.revokeObjectURL(url))
      urlsRef.current = new Map()
    }
  }, [])

  useEffect(() => {
    const onSync = () => { refreshRef.current().catch(() => {}) }
    window.addEventListener(FILES_SYNC_EVENT, onSync)
    return () => window.removeEventListener(FILES_SYNC_EVENT, onSync)
  }, [])

  useEffect(() => {
    if (!viewing) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setViewing(null)
      else if (event.key === 'ArrowLeft' && items.length > 1) goToPhoto(viewingIndex - 1)
      else if (event.key === 'ArrowRight' && items.length > 1) goToPhoto(viewingIndex + 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [viewing, viewingIndex, items, goToPhoto])

  const openFolder = async (id) => {
    setError('')
    setNaming(false)
    setMovingId('')
    setFolderId(id)
    folderIdRef.current = id
    try {
      await refresh(id)
    } catch (err) {
      setError(err.message || 'Could not open folder.')
    }
  }

  const addFiles = async (picked, explicitFolderId = folderIdRef.current, targetFolderName = '') => {
    const { files } = uniqueAcceptedFiles(picked, 'image/*')
    if (!files.length) {
      setError('Use a PNG, JPG, WEBP or GIF image.')
      return
    }
    // Lock the destination once, before any image conversion, so the batch cannot drift to another folder.
    const targetFolderId = explicitFolderId === undefined || explicitFolderId === null
      ? folderIdRef.current
      : String(explicitFolderId)
    // Photos must always live inside a folder: never save a loose photo at the Files root.
    if (!targetFolderId) {
      setError(ROOT_UPLOAD_NOTICE)
      return
    }
    setBusy(true)
    setError('')
    let saved = 0
    try {
      for (const file of files) {
        const prepared = await shrinkImageToWebp(file)
        await saveHubFile({ ...prepared, parentId: targetFolderId })
        saved += 1
      }
      await markShared()
      await refresh()
      if (targetFolderName) toast?.(saved === 1 ? `Saved to “${targetFolderName}”.` : `${saved} images saved to “${targetFolderName}”.`)
      else toast?.(saved === 1 ? 'Image saved.' : `${saved} images saved.`)
    } catch (err) {
      setError(err.message || 'Could not save image.')
    } finally {
      setBusy(false)
    }
  }

  const onPick = (event) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (files.length) addFiles(files, folderIdRef.current)
  }

  const onDrop = (event) => {
    event.preventDefault()
    setDragging(false)
    setDropFolderId('')
    if (!folderIdRef.current) {
      setError(ROOT_DROP_NOTICE)
      return
    }
    const files = filesFromDataTransfer(event.dataTransfer, 'image/*')
    if (files.length) addFiles(files, folderIdRef.current)
  }

  const folderDropHandlers = (folder) => ({
    onDragEnter: (event) => {
      event.preventDefault()
      event.stopPropagation()
      setDropFolderId(folder.id)
    },
    onDragOver: (event) => {
      event.preventDefault()
      event.stopPropagation()
      event.dataTransfer.dropEffect = 'copy'
      if (dropFolderId !== folder.id) setDropFolderId(folder.id)
    },
    onDragLeave: (event) => {
      event.stopPropagation()
      if (isLeavingDropTarget(event)) setDropFolderId((current) => (current === folder.id ? '' : current))
    },
    onDrop: (event) => {
      event.preventDefault()
      event.stopPropagation()
      setDropFolderId('')
      setDragging(false)
      if (busy) return
      const files = filesFromDataTransfer(event.dataTransfer, 'image/*')
      if (files.length) addFiles(files, folder.id, folder.name)
    },
  })

  const moveDestinations = () => allFolders.filter((folder) => folder.id !== folderId)

  const moveFile = async (item, destination) => {
    setMovingId('')
    try {
      await moveHubFile(item.id, destination.id)
      await markShared()
      await refresh()
      toast?.(`Moved to “${destination.name}”.`)
    } catch (err) {
      setError(err.message || 'Could not move image.')
    }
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
      const created = await createHubFolder({ name: folderName, parentId: folderIdRef.current })
      setNaming(false)
      setFolderName('')
      await markShared()
      if (created?.id) {
        setFolderId(created.id)
        folderIdRef.current = created.id
        await refresh(created.id)
      } else {
        await refresh()
      }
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
    if (!window.confirm('Delete this image?')) return
    try {
      await deleteHubFile(item.id)
      await markShared()
      await refresh()
      toast?.('File deleted.')
    } catch (err) {
      setError(err.message || 'Could not delete file.')
    }
  }

  const startRename = (folder) => {
    setRenamingId(folder.id)
    setRenameValue(folder.name)
    setError('')
    window.setTimeout(() => renameRef.current?.focus(), 0)
  }

  const saveRename = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await renameHubFolder({ id: renamingId, name: renameValue })
      setRenamingId('')
      setRenameValue('')
      await markShared()
      await refresh()
      toast?.('Folder renamed.')
    } catch (err) {
      setError(err.message || 'Could not rename folder.')
    } finally {
      setBusy(false)
    }
  }

  const exportAll = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await exportFilesHubJpg()
      toast?.(result.message)
    } catch (err) {
      const message = err.message || 'Could not export files.'
      setError(message)
      toast?.(message)
    } finally {
      setBusy(false)
    }
  }

  const saveFolderArchive = async (folder) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await exportFilesHubFolderJpg(folder.id, folder.name)
      toast?.(result.message)
    } catch (err) {
      const message = err.message || 'Could not save this folder.'
      setError(message)
      toast?.(message)
    } finally {
      setBusy(false)
    }
  }

  const removeFolder = async (folder) => {
    if (!window.confirm(`Delete folder “${folder.name}” and everything inside?`)) return
    try {
      await deleteHubFolder(folder.id)
      await markShared()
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
        </div>
        <div className="page-actions">
          <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={onPick} />
          <button type="button" className="button primary" disabled={busy} onClick={startFolder}>New folder</button>
          <button type="button" className="button secondary" disabled={busy} onClick={exportAll}>Export files</button>
        </div>
      </div>

      {path.length ? (
        <>
          <nav className="files-hub-crumb" aria-label="Folder">
            <button type="button" onClick={() => openFolder(ROOT_FOLDER_ID)}>Files</button>
            {path.map((folder) => (
              <span key={folder.id}>
                <span aria-hidden="true">/</span>
                <button type="button" onClick={() => openFolder(folder.id)}>{folder.name}</button>
              </span>
            ))}
          </nav>
          <p className="files-hub-target-hint">Uploads here go into “{path[path.length - 1].name}”.</p>
        </>
      ) : (
        <p className="files-hub-target-hint">Photos must be saved inside a folder. Open a folder, or drop images onto a folder.</p>
      )}

      <section
        className={`files-hub-drop${folderId ? ' is-inside-folder' : ' is-root'}${dragging ? ' is-dragging' : ''}`}
        onClick={(event) => {
          if (busy) return
          if (event.target.closest('.files-hub-card, .files-hub-new-folder, button, input, a, label')) return
          if (!folderIdRef.current) {
            setError(ROOT_UPLOAD_NOTICE)
            return
          }
          inputRef.current?.click()
        }}
        onDragEnter={(event) => { event.preventDefault(); if (folderIdRef.current) setDragging(true) }}
        onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = folderIdRef.current ? 'copy' : 'none' }}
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
            <p>{folderId ? `Drop images here, or tap this box, to save them in “${path[path.length - 1]?.name || 'this folder'}”.` : 'Create a folder with “New folder”, then upload images inside it.'}</p>
          </div>
        ) : (
          <div className="files-hub-grid">
            {folders.map((folder) => (
              <article key={folder.id} className={`files-hub-card is-folder${dropFolderId === folder.id ? ' is-drop-target' : ''}`} {...folderDropHandlers(folder)}>
                <button type="button" className={`files-hub-thumb${folder.previewUrls.length ? ' has-cover' : ''}`} onClick={() => openFolder(folder.id)} aria-label={`Open ${folder.name}`}>
                  <FolderCoverSlideshow urls={folder.previewUrls} />
                </button>
                <div className="files-hub-meta">
                  {renamingId === folder.id ? (
                    <form className="files-hub-rename" onSubmit={saveRename}>
                      <input
                        ref={renameRef}
                        value={renameValue}
                        onChange={(event) => setRenameValue(event.target.value)}
                        maxLength={80}
                        required
                        aria-label="Folder name"
                      />
                      <button type="submit" className="button primary small" disabled={busy}>Save</button>
                      <button type="button" className="button secondary small" onClick={() => { setRenamingId(''); setRenameValue('') }}>Cancel</button>
                    </form>
                  ) : (
                    <strong title={folder.name}>{folder.name}</strong>
                  )}
                  <div className="files-hub-actions">
                    <button type="button" className="button secondary small" disabled={busy} onClick={() => saveFolderArchive(folder)}>Save</button>
                    <button type="button" className="button secondary small" onClick={() => removeFolder(folder)}>Delete</button>
                    <CardEditButton label={`Rename ${folder.name}`} onClick={() => startRename(folder)} />
                  </div>
                </div>
              </article>
            ))}
            {items.map((item) => (
              <article key={item.id} className="files-hub-card is-image">
                <button type="button" className="files-hub-thumb" onClick={() => setViewing(item)} aria-label="Full view">
                  {item.url ? <img src={item.url} alt="" /> : <span>WebP</span>}
                </button>
                <div className="files-hub-actions">
                  <FilesIconButton label="Download" onClick={() => download(item)}>
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <path d="m7 10 5 5 5-5" />
                    <path d="M12 15V3" />
                  </FilesIconButton>
                  <FilesIconButton label="Delete" onClick={() => removeFile(item)}>
                    <path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6" />
                  </FilesIconButton>
                  <FilesIconButton label="Full view" onClick={() => setViewing(item)}>
                    <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                    <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
                    <path d="M3 16v3a2 2 0 0 0 2 2h3" />
                    <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
                  </FilesIconButton>
                  {moveDestinations().length ? (
                    <FilesIconButton label="Move to folder" onClick={() => setMovingId((current) => (current === item.id ? '' : item.id))}>
                      <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-10Z" />
                      <path d="M9 13.5h6m-2.5-2.5 2.5 2.5-2.5 2.5" />
                    </FilesIconButton>
                  ) : null}
                </div>
                {movingId === item.id && moveDestinations().length ? (
                  <div className="files-hub-move" role="group" aria-label="Move to folder">
                    <span>Move to</span>
                    {moveDestinations().map((folder) => (
                      <button key={folder.id} type="button" className="button secondary small" disabled={busy} onClick={() => moveFile(item, folder)}>{folder.name}</button>
                    ))}
                    <button type="button" className="files-hub-move-cancel" onClick={() => setMovingId('')}>Cancel</button>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      {viewingItem?.url ? (
        <div className="files-hub-lightbox" role="dialog" aria-modal="true" aria-label="Full view" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewing(null) }}>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => setViewing(null)}>✕</button>
          <div
            className="files-hub-lightbox-stage"
            onTouchStart={(event) => { touchStartX.current = event.changedTouches[0]?.clientX ?? null }}
            onTouchEnd={(event) => {
              if (touchStartX.current == null || items.length < 2) return
              const distance = event.changedTouches[0].clientX - touchStartX.current
              touchStartX.current = null
              if (distance > 45) goToPhoto(viewingIndex - 1)
              else if (distance < -45) goToPhoto(viewingIndex + 1)
            }}
          >
            {items.length > 1 ? (
              <button type="button" className="files-hub-lightbox-arrow is-prev" aria-label="Previous photo" onClick={() => goToPhoto(viewingIndex - 1)}>‹</button>
            ) : null}
            <img src={viewingItem.url} alt={viewingItem.name || ''} draggable="false" />
            {items.length > 1 ? (
              <button type="button" className="files-hub-lightbox-arrow is-next" aria-label="Next photo" onClick={() => goToPhoto(viewingIndex + 1)}>›</button>
            ) : null}
          </div>
          {items.length > 1 ? (
            <div className="files-hub-lightbox-footer">
              <span>{viewingIndex + 1} / {items.length}</span>
              <div className="files-hub-lightbox-dots" aria-label="Choose photo">
                {items.map((item, index) => (
                  <button key={item.id} type="button" className={index === viewingIndex ? 'is-active' : ''} aria-label={`Photo ${index + 1}`} aria-current={index === viewingIndex ? 'true' : undefined} onClick={() => goToPhoto(index)} />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
